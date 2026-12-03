import JSZip from 'jszip';
import * as CFB from 'cfb';
import { Parser } from 'htmlparser2';
import type { RawRow } from './rows';
import { splitTextLine } from './rows';

/* ---------------- DOCX (Word 2007+) ---------------- */
export async function readDocx(buf: ArrayBuffer): Promise<{ rows: RawRow[]; text: string }> {
  const zip = await JSZip.loadAsync(buf);
  const xml = await zip.file('word/document.xml')?.async('string');
  if (!xml) throw new Error('Not a Word document (word/document.xml missing)');
  const rows: RawRow[] = [];
  let tblDepth = 0;
  let row: string[] | null = null;
  let cell: string | null = null;
  let para = '';
  let inT = false;
  const p = new Parser(
    {
      onopentag(name) {
        switch (name) {
          case 'w:tbl': tblDepth++; break;
          case 'w:tr': row = []; break;
          case 'w:tc': cell = ''; break;
          case 'w:p': para = ''; break;
          case 'w:t': inT = true; break;
          case 'w:tab': para += '\t'; break;
          case 'w:br': para += ' '; break;
        }
      },
      ontext(t) { if (inT) para += t; },
      onclosetag(name) {
        switch (name) {
          case 'w:t': inT = false; break;
          case 'w:p':
            if (cell !== null) cell += (cell ? ' ' : '') + para.trim();
            else if (para.trim()) rows.push({ cells: splitTextLine(para) });
            para = '';
            break;
          case 'w:tc': if (row) row.push(cell ?? ''); cell = null; break;
          case 'w:tr': if (row && row.some((c) => c.trim())) rows.push({ cells: row }); row = null; break;
          case 'w:tbl': tblDepth--; break;
        }
      },
    },
    { xmlMode: true, decodeEntities: true },
  );
  p.write(xml);
  p.end();
  void tblDepth;
  return { rows, text: rows.map((r) => r.cells.join('  ')).join('\n') };
}

/* ---------------- DOC (Word 97-2003 binary) ---------------- */
export function readDoc(buf: ArrayBuffer): { rows: RawRow[]; text: string } {
  const cfb = CFB.read(new Uint8Array(buf), { type: 'array' });
  const wd = CFB.find(cfb, 'WordDocument');
  if (!wd || !wd.content) throw new Error('Not a Word 97-2003 document');
  const w = toBytes(wd.content);
  const dv = new DataView(w.buffer, w.byteOffset, w.byteLength);
  const flags = dv.getUint16(0x0a, true);
  if (flags & 0x0100) throw new Error('This Word document is password-protected');
  const tableName = flags & 0x0200 ? '1Table' : '0Table';
  const tbl = CFB.find(cfb, tableName);
  if (!tbl || !tbl.content) throw new Error('Word table stream missing');
  const t = toBytes(tbl.content);
  const tdv = new DataView(t.buffer, t.byteOffset, t.byteLength);
  // FibRgFcLcb97: fcClx at 0x01A2 / lcbClx at 0x01A6
  const fcClx = dv.getUint32(0x01a2, true);
  const lcbClx = dv.getUint32(0x01a6, true);
  let pos = fcClx;
  const end = fcClx + lcbClx;
  let text = '';
  while (pos < end) {
    const type = t[pos];
    if (type === 0x01) { const cb = tdv.getUint16(pos + 1, true); pos += 3 + cb; continue; }
    if (type !== 0x02) break;
    const lcb = tdv.getUint32(pos + 1, true);
    const start = pos + 5;
    const n = Math.floor((lcb - 4) / 12);
    for (let i = 0; i < n; i++) {
      const cpStart = tdv.getUint32(start + i * 4, true);
      const cpEnd = tdv.getUint32(start + (i + 1) * 4, true);
      const pcd = start + (n + 1) * 4 + i * 8;
      let fc = tdv.getUint32(pcd + 2, true);
      const compressed = (fc & 0x40000000) !== 0;
      const len = cpEnd - cpStart;
      if (compressed) {
        fc = (fc & ~0x40000000) / 2;
        text += new TextDecoder('windows-1252').decode(w.subarray(fc, fc + len));
      } else {
        text += new TextDecoder('utf-16le').decode(w.subarray(fc, fc + len * 2));
      }
    }
    break;
  }
  // \x07 = cell / row end marks, \r = paragraph
  const norm = text.replace(/\x07\r?\x07/g, '\n').replace(/\x07/g, '\t').replace(/\r/g, '\n').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, ' ');
  const rows = norm.split('\n').map((l) => ({ cells: l.includes('\t') ? l.split('\t') : splitTextLine(l) }));
  return { rows, text: norm };
}

function toBytes(c: unknown): Uint8Array {
  if (c instanceof Uint8Array) return c;
  if (Array.isArray(c)) return Uint8Array.from(c as number[]);
  return new Uint8Array(c as ArrayBuffer);
}

export function oleHas(buf: ArrayBuffer, name: string): boolean {
  try {
    const cfb = CFB.read(new Uint8Array(buf), { type: 'array' });
    return !!CFB.find(cfb, name);
  } catch {
    return false;
  }
}

/* ---------------- HTML tables (incl. "xls" files that are really HTML) ---------------- */
const BLOCK = new Set(['p', 'div', 'br', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'section', 'article', 'header', 'footer', 'title', 'caption']);
export function readHtml(html: string): { rows: RawRow[]; text: string } {
  const rows: RawRow[] = [];
  let skip = 0;
  let tableDepth = 0;
  let row: string[] | null = null;
  let cell: string | null = null;
  let line = '';
  const flushLine = () => { if (line.trim()) rows.push({ cells: splitTextLine(line.replace(/\s+/g, ' ')) }); line = ''; };
  const p = new Parser(
    {
      onopentag(name) {
        const n = name.toLowerCase();
        if (n === 'script' || n === 'style') skip++;
        else if (n === 'table') { if (!tableDepth) flushLine(); tableDepth++; }
        else if (n === 'tr') row = [];
        else if (n === 'td' || n === 'th') cell = '';
        else if (BLOCK.has(n) && !tableDepth) flushLine();
      },
      ontext(t) {
        if (skip) return;
        if (cell !== null) cell += t;
        else if (!tableDepth) line += t;
      },
      onclosetag(name) {
        const n = name.toLowerCase();
        if (n === 'script' || n === 'style') skip = Math.max(0, skip - 1);
        else if ((n === 'td' || n === 'th') && row) { row.push((cell ?? '').replace(/\s+/g, ' ').trim()); cell = null; }
        else if (n === 'tr') { if (row && row.some((c) => c)) rows.push({ cells: row }); row = null; }
        else if (n === 'table') tableDepth = Math.max(0, tableDepth - 1);
        else if (BLOCK.has(n) && !tableDepth) flushLine();
      },
    },
    { decodeEntities: true, lowerCaseTags: true },
  );
  p.write(html);
  p.end();
  flushLine();
  return { rows, text: rows.map((r) => r.cells.join('  ')).join('\n') };
}

/* ---------------- Generic XML (Tally ERP exports and others) ---------------- */
export function readGenericXml(xml: string): { rows: RawRow[]; text: string } {
  const leaves: string[] = [];
  let buf = '';
  let depthHasChild: boolean[] = [];
  const p = new Parser(
    {
      onopentag() { if (depthHasChild.length) depthHasChild[depthHasChild.length - 1] = true; depthHasChild.push(false); buf = ''; },
      ontext(t) { buf += t; },
      onclosetag() {
        const hadChild = depthHasChild.pop();
        if (!hadChild && buf.trim()) leaves.push(buf.trim());
        buf = '';
      },
    },
    { xmlMode: true, decodeEntities: true },
  );
  p.write(xml);
  p.end();
  // Line breaks before each text leaf; numbers attach to the current line.
  const rows: RawRow[] = [];
  let cur: string[] = [];
  const isNum = (s: string) => /^\(?-?[\d,]+(\.\d+)?\)?( ?(dr|cr))?$/i.test(s.trim());
  for (const l of leaves) {
    if (!isNum(l)) { if (cur.length) rows.push({ cells: cur }); cur = [l]; }
    else cur.push(l);
  }
  if (cur.length) rows.push({ cells: cur });
  return { rows, text: leaves.join('\n') };
}

/* ---------------- RTF (old report writers) ---------------- */
export function readRtf(rtf: string): { rows: RawRow[]; text: string } {
  let s = rtf.replace(/\{\\\*[^{}]*\}/g, '').replace(/\{\\(fonttbl|colortbl|stylesheet|info)[\s\S]*?\}\s*\}/g, '');
  s = s.replace(/\\row\b/g, '\n').replace(/\\cell\b/g, '\t').replace(/\\(par|line)\b/g, '\n').replace(/\\tab\b/g, '\t');
  s = s.replace(/\\'([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
  s = s.replace(/\\u(-?\d+)\??/g, (_, n) => String.fromCharCode(Number(n) < 0 ? Number(n) + 65536 : Number(n)));
  s = s.replace(/\\[a-z]+-?\d* ?/gi, '').replace(/[{}]/g, '');
  const rows = s.split(/\n/).map((l) => ({ cells: l.includes('\t') ? l.split('\t') : splitTextLine(l) }));
  return { rows, text: s };
}
