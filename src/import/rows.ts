import { asciiDigits, isNoteRef, normLabel, parseAmount, yearOf } from './numbers';

/** What every reader produces: a row of cells (already split into columns where possible). */
export interface RawRow {
  cells: string[];
  page?: number;
  sheet?: string;
  /** true when the row is a sheet-name / synthetic heading */
  heading?: boolean;
}

export interface ParsedRow {
  idx: number;
  label: string;
  norm: string;
  values: number[];
  /** year per value column when this is a period header row */
  years: number[] | null;
  yearLabels: string[] | null;
  page?: number;
  sheet?: string;
  raw: string;
  heading: boolean;
  narrative: boolean;
  /** percentage values on the row, as fractions (13.25% → 0.1325) */
  pcts?: number[];
}

const MONTHS = /(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/i;

function tokenizeCell(cell: string): string[] {
  let s = asciiDigits(cell).replace(/ /g, ' ');
  s = s.replace(/\(\s+/g, '(').replace(/\s+\)/g, ')');
  // glue currency prefixes to their number so "Tk. 1,234" is one token
  s = s.replace(/\b(tk\.?|bdt|taka)\s+(?=[\d(])/gi, '');
  return s.split(/\s+/).filter(Boolean);
}

/** Split a free-text line into cells: tabs / 2+ spaces first, otherwise trailing numeric tokens. */
export function splitTextLine(line: string): string[] {
  const t = line.replace(/\r/g, '');
  if (t.includes('\t')) return t.split('\t').map((c) => c.trim());
  const parts = t.split(/\s{2,}/).map((c) => c.trim()).filter(Boolean);
  if (parts.length > 1) return parts;
  return [t.trim()];
}

function isPeriodHeaderCell(c: string): boolean {
  const t = asciiDigits(c).trim();
  if (!t) return false;
  if (/^(19[89]\d|20\d{2})$/.test(t)) return true;
  if (/^(19|20)\d{2}\s*[-–/]\s*(\d{2}|(19|20)\d{2})$/.test(t)) return true;
  if (/^fy\s?'?\d{2,4}/i.test(t)) return true;
  if (yearOf(t) !== null && (MONTHS.test(t) || /\d{1,2}[./-]\d{1,2}[./-]\d{2,4}/.test(t) || /(year|period|quarter|q[1-4]|half|restated|audited|unaudited|taka|bdt|amount)/i.test(t))) return true;
  return false;
}

export function parseRow(r: RawRow, idx: number): ParsedRow {
  const cells = r.cells.map((c) => (c === null || c === undefined ? '' : String(c)));
  const raw = cells.filter((c) => c.trim()).join(' | ');
  const nonEmpty = cells.map((c) => c.trim()).filter(Boolean);

  // Period header row? (≥2 cells that are years / dates)
  const yearCells = nonEmpty.filter(isPeriodHeaderCell);
  if (yearCells.length >= 2 && yearCells.length >= nonEmpty.length - 3) {
    const labelCells = nonEmpty.filter((c) => !isPeriodHeaderCell(c));
    return {
      idx, label: labelCells.join(' '), norm: normLabel(labelCells.join(' ')), values: [],
      years: yearCells.map((c) => yearOf(c) ?? 0), yearLabels: yearCells, page: r.page, sheet: r.sheet, raw, heading: true, narrative: false,
    };
  }

  // Walk tokens: label tokens, then amounts.
  const labelParts: string[] = [];
  const amounts: { tok: string; v: number }[] = [];
  const pcts: number[] = [];
  let trailingText = 0;
  const onText = (tok: string) => {
    if (amounts.length && /^(million|mn|crore|cr|lakhs?|lacs?|billion|bn|taka|tk)\.?$/i.test(tok)) { trailingText += 2; return; }
    if (amounts.length === 0) labelParts.push(tok);
    else if (!trailingText && amounts.every((a) => isNoteRef(a.tok) || /^[-–—]+$/.test(a.tok))) {
      // a serial number before the label, or a small number inside it ("Interest on 5 year bond")
      if (labelParts.length) labelParts.push(...amounts.map((a) => a.tok));
      amounts.length = 0;
      labelParts.push(tok);
    } else trailingText++;
  };
  const onAmount = (tok: string, v: number) => {
    if (trailingText) { trailingText++; return; }
    amounts.push({ tok, v });
  };
  for (const cell of cells) {
    const c = cell.trim();
    if (!c) continue;
    const pm = /^\(?(-?\d+(?:\.\d+)?)\s*%\)?$/.exec(asciiDigits(c));
    if (pm && (labelParts.length || amounts.length)) { pcts.push(Number(pm[1]) / 100); continue; }
    const whole = /%$/.test(c) ? null : parseAmount(c);
    if (whole !== null) { onAmount(c, whole); continue; }
    for (const tok of tokenizeCell(c)) {
      const tp = /^\(?(-?\d+(?:\.\d+)?)%\)?$/.exec(tok);
      if (tp && labelParts.length) { pcts.push(Number(tp[1]) / 100); continue; }
      const v = /%$/.test(tok) ? null : parseAmount(tok);
      if (v !== null) onAmount(tok, v);
      else onText(tok);
    }
  }

  // a dash that ended the label ("Lease liabilities -") followed by two real columns
  if (amounts.length >= 3 && /^[-–—]+$/.test(amounts[0].tok) && labelParts.length) amounts.shift();
  // Leading note reference column
  if (amounts.length >= 3 && isNoteRef(amounts[0].tok) && !amounts[0].tok.includes(',')) amounts.shift();
  else if (amounts.length === 2 && labelParts.length && /^note$/i.test(labelParts[labelParts.length - 1])) amounts.shift();
  // trailing note refs written in the label ("Revenue 21")
  while (labelParts.length > 1 && isNoteRef(labelParts[labelParts.length - 1]) && /^\d/.test(labelParts[labelParts.length - 1])) labelParts.pop();

  const label = labelParts.join(' ').replace(/[:\s]+$/, '').trim();
  const norm = normLabel(label);
  const narrative = trailingText >= 2 || label.length > 95 || norm.split(' ').length > 14;
  return {
    idx, label, norm, values: narrative ? [] : amounts.map((a) => a.v), years: null, yearLabels: null,
    page: r.page, sheet: r.sheet, raw, heading: !!r.heading || (amounts.length === 0 && !!label && !pcts.length), narrative,
    pcts: pcts.length ? pcts : undefined,
  };
}

/** For comma-separated rows whose numbers were not quoted: "Revenue,12,500,000,10,800,000". */
export function repairUnquotedThousands(cells: string[]): string[] {
  const firstNum = cells.findIndex((c, i) => i > 0 && /^\(?-?\d{1,3}$/.test(c.trim()));
  if (firstNum < 0) return cells;
  const tail = cells.slice(firstNum).map((c) => c.trim());
  if (!tail.slice(1).some((c) => /^\d{3}(\.\d+)?\)?$/.test(c))) return cells;
  const merged: string[] = [];
  for (const c of tail) {
    if (merged.length && /^\d{3}(\.\d+)?\)?$/.test(c) && /\d$/.test(merged[merged.length - 1]) && !/\./.test(merged[merged.length - 1])) {
      merged[merged.length - 1] += ',' + c;
    } else merged.push(c);
  }
  return [...cells.slice(0, firstNum), ...merged];
}
