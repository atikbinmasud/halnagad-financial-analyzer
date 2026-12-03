// Number & label normalisation for financial statements (BD / IFRS conventions).

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

export function asciiDigits(s: string): string {
  let out = '';
  for (const ch of s) {
    const i = BN_DIGITS.indexOf(ch);
    out += i >= 0 ? String(i) : ch;
  }
  return out;
}

const DASH = /^[-–—−‐]+$/;
const NIL = /^(nil|n\/?a)$/i;

/**
 * Parse one cell / token as an accounting number.
 * Handles 1,234.56 · 12,34,567 (lakh grouping) · (1,234) · -1,234 · 1,234- · 1,234 Cr/Dr · Tk./৳/BDT prefixes · "-" as zero.
 */
export function parseAmount(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return isFinite(raw) ? raw : null;
  let s = asciiDigits(String(raw)).trim();
  if (!s) return null;
  if (DASH.test(s) || NIL.test(s)) return 0;
  s = s.replace(/ /g, ' ').replace(/^(?:bdt|tk\.?|taka|৳|usd|\$|rs\.?|inr)\s*/i, '').replace(/\s*(?:bdt|tk\.?|taka)$/i, '').trim();
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1).trim(); }
  if (/\s*(cr)$/i.test(s)) { s = s.replace(/\s*cr$/i, ''); }
  else if (/\s*(dr)$/i.test(s)) { s = s.replace(/\s*dr$/i, ''); }
  if (/^[-−–]/.test(s)) { neg = !neg; s = s.replace(/^[-−–]\s*/, ''); }
  if (/-$/.test(s)) { neg = !neg; s = s.slice(0, -1); }
  if (/^\(.*\)$/.test(s)) { neg = !neg; s = s.slice(1, -1).trim(); }
  if (!/^\d[\d,]*(\.\d+)?$|^\.\d+$/.test(s)) return null;
  // reject things like 1,2,3 that are not grouped numbers
  if (s.includes(',') && !/^\d{1,3}(,\d{2,3})*(\.\d+)?$/.test(s)) return null;
  const n = Number(s.replace(/,/g, ''));
  if (!isFinite(n)) return null;
  return neg ? -n : n;
}

export function isAmountToken(tok: string): boolean {
  return parseAmount(tok) !== null;
}

/** Note references like 21, 5.1, 12(a), 7a, 13.02: only meaningful in the leading numeric position. */
export function isNoteRef(tok: string): boolean {
  const t = asciiDigits(tok.trim());
  return /^\d{1,2}(\.\d{1,2}){0,2}(\s?\([a-z0-9]{1,3}\))?[a-z]?$/i.test(t) || /^note\s*\d+/i.test(t);
}

/** A cell that names a reporting period, e.g. 2025, 2024-25, 30 June 2025, FY25, 30.06.2025 */
export function yearOf(cell: string): number | null {
  const t = asciiDigits(cell);
  const range = /(?<!\d)((?:19|20)\d{2})\s*[-–/]\s*((?:19|20)?\d{2})(?!\d)/.exec(t);
  if (range) {
    const a = Number(range[1]);
    let b = Number(range[2]);
    if (b < 100) b = Math.floor(a / 100) * 100 + b;
    if (b === a + 1) return b;
  }
  const m = t.match(/(?<!\d)(19[89]\d|20\d{2})(?!\d)/g);
  if (m) return Number(m[m.length - 1]);
  const fy = /\bfy\s?'?(\d{4}|\d{2})(?!\d)/i.exec(t);
  if (fy) return fy[1].length === 4 ? Number(fy[1]) : 2000 + Number(fy[1]);
  const d = /\b\d{1,2}[./-]\d{1,2}[./-](\d{2,4})\b/.exec(t);
  if (d) { const y = Number(d[1]); return y < 100 ? 2000 + y : y; }
  return null;
}

/** Lower-case, strip punctuation, unify "&" and apostrophes so rules can be simple. */
export function normLabel(s: string): string {
  let t = asciiDigits(s).toLowerCase();
  t = t.replace(/[’‘`´']/g, '').replace(/&/g, ' and ').replace(/\bnote\s*\d+(\.\d+)?\b/g, ' ');
  t = t.replace(/^\s*(\(?[ivx]{1,4}[).]|\(?[a-h][).]|\d{1,2}[).]|[•·▪◦*-])\s+/i, '');
  t = t.replace(/[^a-z0-9%]+/g, ' ').replace(/\s+/g, ' ').trim();
  return t;
}
