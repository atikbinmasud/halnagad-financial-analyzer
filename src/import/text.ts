import { RawRow, repairUnquotedThousands, splitTextLine } from './rows';

export function decodeText(buf: Uint8Array): string {
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf.subarray(2));
  if (buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder('utf-16be').decode(buf.subarray(2));
  // UTF-16 without BOM (Tally / old Windows exports): many zero bytes at odd positions
  let zeros = 0;
  for (let i = 1; i < Math.min(buf.length, 2000); i += 2) if (buf[i] === 0) zeros++;
  if (zeros > 300 || (buf.length < 2000 && zeros > buf.length / 4)) return new TextDecoder('utf-16le').decode(buf);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(buf);
  }
}

/** RFC-4180-ish CSV parser with a given delimiter. */
export function parseDelimited(text: string, delim: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else q = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell.trim() === '') { q = true; cell = ''; continue; }
    if (ch === delim) { row.push(cell); cell = ''; continue; }
    if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
      continue;
    }
    cell += ch;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export function sniffDelimiter(text: string): string | null {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 60);
  if (lines.length < 2) return null;
  let best: string | null = null;
  let bestScore = 0;
  for (const d of ['\t', ';', '|', ',']) {
    const counts = lines.map((l) => l.split(d).length - 1);
    const withD = counts.filter((c) => c > 0).length;
    if (withD < lines.length * 0.6) continue;
    const score = withD + (d === ',' ? -lines.length * 0.2 : 0);
    if (score > bestScore) { best = d; bestScore = score; }
  }
  if (best === ',') {
    // free text full of "1,234" numbers is not CSV unless it has quotes or most lines have the same comma count
    const freq = new Map<number, number>();
    for (const l of lines) { const c = l.split(',').length; freq.set(c, (freq.get(c) || 0) + 1); }
    const same = Math.max(...freq.values());
    if (!text.includes('"') && same < lines.length * 0.5) return null;
  }
  return best;
}

export function readText(text: string, kind: 'csv' | 'txt' = 'txt'): { rows: RawRow[]; text: string } {
  const delim = sniffDelimiter(text);
  if (delim && delim !== ',') {
    return { rows: parseDelimited(text, delim).map((cells) => ({ cells })), text };
  }
  if (delim === ',' && (kind === 'csv' || /"\s*,|,\s*"/.test(text))) {
    return { rows: parseDelimited(text, ',').map((cells) => ({ cells: repairUnquotedThousands(cells) })), text };
  }
  return { rows: text.split(/\r?\n/).map((l) => ({ cells: splitTextLine(l) })), text };
}
