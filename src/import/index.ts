import type { EntityType, UnitKey } from '../engine/fields';
import { parseRow, ParsedRow, RawRow } from './rows';
import { mapRows, ImportResult } from './mapper';
import { decodeText, readText } from './text';
import { extractPdfText, PdfJs } from './pdf';
import { readDoc, readDocx, readGenericXml, readHtml, readRtf, oleHas } from './office';
import { looksLikeXbrl, readXbrl, xbrlToDataset } from './xbrl';
import { readSpreadsheet } from './sheet';
import JSZip from 'jszip';

export type { ImportResult, Match, ImportMeta } from './mapper';
export { PdfPasswordError } from './pdf';

export interface ImportDeps {
  pdfjs: PdfJs;
  pdfExtra?: Record<string, unknown>;
  readSheet?: (buf: ArrayBuffer) => Promise<{ rows: RawRow[]; text: string; sheets: string[] }>;
}

export interface ImportRequest {
  name: string;
  data: ArrayBuffer;
  entity?: EntityType;
  unit?: UnitKey;
  password?: string;
  onProgress?: (p: number, msg: string) => void;
}

export interface ImportOutcome {
  result: ImportResult;
  text: string;
  rawRows: RawRow[];
  /** pages with no text layer (scanned) */
  ocrCandidates?: number[];
  pdfDoc?: unknown;
}

const MAX_BYTES = 150 * 1024 * 1024;

export type Format = 'pdf' | 'xlsx' | 'xls' | 'ods' | 'docx' | 'doc' | 'html' | 'xbrl' | 'ixbrl' | 'xml' | 'spreadsheetml' | 'csv' | 'txt' | 'rtf';

export async function sniffFormat(name: string, data: ArrayBuffer): Promise<Format> {
  const b = new Uint8Array(data.slice(0, 8));
  const ext = (name.split('.').pop() || '').toLowerCase();
  const startsWith = (sig: number[]) => sig.every((x, i) => b[i] === x);
  const headBytes = new Uint8Array(data.slice(0, 1024));
  const headAscii = String.fromCharCode(...headBytes);
  if (headAscii.includes('%PDF-')) return 'pdf';
  if (startsWith([0x50, 0x4b, 0x03, 0x04])) {
    try {
      const zip = await JSZip.loadAsync(data);
      if (zip.file('word/document.xml')) return 'docx';
      if (zip.file('xl/workbook.xml') || zip.file('xl/workbook.bin')) return 'xlsx';
      if (zip.file('content.xml')) return 'ods';
    } catch { /* fallthrough */ }
    return 'xlsx';
  }
  if (startsWith([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    if (oleHas(data, 'WordDocument')) return 'doc';
    return 'xls';
  }
  if (b[0] === 0x09 && (b[1] === 0x00 || b[1] === 0x02 || b[1] === 0x04 || b[1] === 0x08)) return 'xls'; // BIFF2-5 raw
  const head = decodeText(new Uint8Array(data.slice(0, 64 * 1024)));
  if (/^\s*\{\\rtf/.test(head)) return 'rtf';
  const x = looksLikeXbrl(head);
  if (x) return x;
  if (/urn:schemas-microsoft-com:office:spreadsheet/i.test(head) && /<Workbook/i.test(head)) return 'spreadsheetml';
  if (/<html|<table|<!doctype html/i.test(head)) return 'html';
  if (/^\s*<\?xml|^\s*<[A-Za-z][\w:.-]*[\s>]/.test(head)) return 'xml';
  if (ext === 'csv' || ext === 'tsv') return 'csv';
  return 'txt';
}

const FORMAT_LABEL: Record<Format, string> = {
  pdf: 'PDF', xlsx: 'Excel workbook (.xlsx)', xls: 'Excel 97-2003 (.xls)', ods: 'OpenDocument spreadsheet', docx: 'Word document (.docx)',
  doc: 'Word 97-2003 (.doc)', html: 'HTML / web page', xbrl: 'XBRL instance', ixbrl: 'Inline XBRL (iXBRL)', xml: 'XML (Tally / ERP export)',
  spreadsheetml: 'Excel 2003 XML', csv: 'CSV / delimited text', txt: 'Plain text', rtf: 'Rich text (RTF)',
};

function finish(raw: RawRow[], text: string, format: string, req: { name?: string; entity?: EntityType; unit?: UnitKey }, pages?: number): ImportResult {
  const parsed: ParsedRow[] = raw.map((r, i) => parseRow(r, i));
  return mapRows(parsed, { format, fileName: req.name, text, entity: req.entity, unit: req.unit, pages });
}

export async function importDocument(req: ImportRequest, deps: ImportDeps): Promise<ImportOutcome> {
  if (req.data.byteLength > MAX_BYTES) throw new Error('File is larger than 150 MB.');
  const fmt = await sniffFormat(req.name, req.data);
  const label = FORMAT_LABEL[fmt];
  req.onProgress?.(0.02, `Reading ${label}…`);

  if (fmt === 'pdf') {
    const pdf = await extractPdfText(deps.pdfjs, req.data, { password: req.password, onProgress: req.onProgress, extra: deps.pdfExtra });
    const result = finish(pdf.rows, pdf.text, label, req, pdf.pages);
    const textPages = pdf.pages - pdf.emptyPages.length;
    if (pdf.emptyPages.length && (pdf.emptyPages.length >= pdf.pages * 0.5 || result.matches.length < 8)) {
      result.warnings.unshift(
        textPages === 0
          ? 'This PDF is a scanned image with no text layer. Run OCR to read it.'
          : `${pdf.emptyPages.length} page(s) have no text layer (scanned). If the statements are on those pages, run OCR on them.`,
      );
    }
    return { result, text: pdf.text, rawRows: pdf.rows, ocrCandidates: pdf.emptyPages, pdfDoc: pdf.doc };
  }

  if (fmt === 'xlsx' || fmt === 'xls' || fmt === 'ods' || fmt === 'spreadsheetml') {
    const out = deps.readSheet ? await deps.readSheet(req.data) : readSpreadsheet(req.data);
    return { result: finish(out.rows, out.text, label, req), text: out.text, rawRows: out.rows };
  }
  if (fmt === 'docx') {
    const out = await readDocx(req.data);
    return { result: finish(out.rows, out.text, label, req), text: out.text, rawRows: out.rows };
  }
  if (fmt === 'doc') {
    const out = readDoc(req.data);
    return { result: finish(out.rows, out.text, label, req), text: out.text, rawRows: out.rows };
  }

  const text = decodeText(new Uint8Array(req.data));
  if (fmt === 'xbrl' || fmt === 'ixbrl') {
    const { facts, contexts } = readXbrl(text, fmt === 'ixbrl');
    const x = xbrlToDataset(facts, contexts, req.entity);
    if (x.mapped >= 5 || fmt === 'xbrl') {
      const html = fmt === 'ixbrl' ? readHtml(text) : { rows: [], text: '' };
      const parsed = html.rows.map((r, i) => parseRow(r, i));
      const result: ImportResult = {
        dataset: x.dataset,
        matches: x.matches,
        unmatched: [],
        warnings: x.mapped < 5 ? ['Few tagged facts matched the IFRS / US-GAAP concepts Halnagad knows. Fill the rest manually.'] : [],
        meta: {
          format: label, fileName: req.name, entity: x.dataset.entity, entityAuto: !req.entity, islamic: false, unit: '1', currency: 'BDT', periodMonths: 12,
          labels: [x.dataset.current.label, x.dataset.prior.label], reversedColumns: false, sectionsFound: [], skippedDuplicates: [], rowCount: facts.length,
        },
        rows: parsed,
      };
      if (fmt === 'ixbrl') {
        const cur = /\b(BDT|USD|EUR|GBP|INR)\b/.exec(text)?.[1];
        if (cur) { result.dataset.currency = cur; result.meta.currency = cur; }
      }
      return { result, text, rawRows: html.rows };
    }
    const html = readHtml(text);
    return { result: finish(html.rows, html.text, label, req), text: html.text, rawRows: html.rows };
  }
  if (fmt === 'html') {
    const out = readHtml(text);
    return { result: finish(out.rows, out.text, label, req), text: out.text, rawRows: out.rows };
  }
  if (fmt === 'xml') {
    const out = readGenericXml(text);
    return { result: finish(out.rows, out.text, label, req), text: out.text, rawRows: out.rows };
  }
  if (fmt === 'rtf') {
    const out = readRtf(text);
    return { result: finish(out.rows, out.text, label, req), text: out.text, rawRows: out.rows };
  }
  const out = readText(text, fmt === 'csv' ? 'csv' : 'txt');
  return { result: finish(out.rows, out.text, label, req), text, rawRows: out.rows };
}

/** Pasted text from a report, a web page or a spreadsheet. */
export function importPastedText(text: string, entity?: EntityType): ImportOutcome {
  const out = readText(text, 'txt');
  return { result: finish(out.rows, text, 'Pasted text', { entity }), text, rawRows: out.rows };
}

/** Re-run the mapping (e.g. after the user changes the entity type or adds OCR rows). */
export function remap(o: ImportOutcome, entity?: EntityType, extraRows?: RawRow[], unit?: UnitKey): ImportOutcome {
  let rawRows = o.rawRows;
  if (extraRows && extraRows.length) {
    // place OCR rows in page order
    rawRows = [...o.rawRows, ...extraRows].map((r, i) => ({ r, i })).sort((a, b) => (a.r.page ?? 0) - (b.r.page ?? 0) || a.i - b.i).map((x) => x.r);
  }
  const text = extraRows ? `${o.text}\n${extraRows.map((r) => r.cells.join('  ')).join('\n')}` : o.text;
  if (o.result.meta.format.includes('XBRL') && !extraRows) {
    return o; // XBRL is mapped by concept, not by label
  }
  const result = finish(rawRows, text, o.result.meta.format, { name: o.result.meta.fileName, entity, unit }, o.result.meta.pages);
  return { ...o, result, rawRows, text };
}
