import * as XLSX from 'xlsx';
import type { RawRow } from './rows';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function cellText(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return `${v.getUTCDate()} ${MONTHS[v.getUTCMonth()]} ${v.getUTCFullYear()}`;
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Math.round(v * 1e6) / 1e6);
  return String(v);
}

/** Reads .xlsx/.xlsm/.xlsb/.xls (BIFF 2-8)/.ods/.fods/SpreadsheetML 2003/.numbers via SheetJS. */
export function readSpreadsheet(buf: ArrayBuffer): { rows: RawRow[]; text: string; sheets: string[] } {
  const wb = XLSX.read(new Uint8Array(buf), { type: 'array', cellDates: true, cellFormula: false, cellHTML: false, cellStyles: false, WTF: false });
  const rows: RawRow[] = [];
  const textParts: string[] = [];
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    if (!ws || !ws['!ref']) continue;
    rows.push({ cells: [name], heading: true, sheet: name });
    textParts.push(name);
    const data = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: '', blankrows: false });
    for (const r of data.slice(0, 8000)) {
      const cells = (r as unknown[]).map(cellText);
      if (!cells.some((c) => c.trim())) continue;
      rows.push({ cells, sheet: name });
      textParts.push(cells.filter(Boolean).join('  '));
    }
  }
  return { rows, text: textParts.join('\n'), sheets: wb.SheetNames };
}
