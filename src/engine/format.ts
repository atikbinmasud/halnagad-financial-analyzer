import { Dataset, UNITS } from './fields';
import { Ratio, Unit } from './ratios';

const nf2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf1 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export function currencyTag(ds: Dataset): string {
  const u = UNITS[ds.unit];
  return u && u.short ? `${ds.currency} ${u.short}` : ds.currency;
}

export function money(v: number | null | undefined, ds?: Dataset, decimals = 0): string {
  if (v === null || v === undefined || !isFinite(v)) return '—';
  const s = decimals === 0 ? nf0.format(Math.abs(v)) : nf2.format(Math.abs(v));
  const body = v < 0 ? `(${s})` : s;
  return ds ? `${body}` : body;
}

/** Short form for KPI cards: 12.5 bn, 340.2 mn, 4.1 cr etc. relative to actual amounts. */
export function compact(v: number, ds: Dataset): string {
  if (!isFinite(v)) return '—';
  const actual = v * (UNITS[ds.unit]?.mult ?? 1);
  const a = Math.abs(actual);
  const sign = actual < 0 ? '−' : '';
  if (ds.currency.toUpperCase().startsWith('BDT') || ds.currency.toLowerCase().startsWith('tk')) {
    if (a >= 1e7) return `${sign}${nf2.format(a / 1e7)} cr`;
    if (a >= 1e5) return `${sign}${nf2.format(a / 1e5)} lakh`;
    return `${sign}${nf0.format(a)}`;
  }
  if (a >= 1e9) return `${sign}${nf2.format(a / 1e9)} bn`;
  if (a >= 1e6) return `${sign}${nf2.format(a / 1e6)} mn`;
  if (a >= 1e3) return `${sign}${nf1.format(a / 1e3)} k`;
  return `${sign}${nf0.format(a)}`;
}

export function fmtRatio(v: number | null, unit: Unit, ds: Dataset): string {
  if (v === null || !isFinite(v)) return '—';
  switch (unit) {
    case 'pct': return `${nf2.format(v * 100)}%`;
    case 'x': return `${nf2.format(v)}x`;
    case 'days': return `${nf1.format(v)} d`;
    case 'money': return `${money(v)}`;
    case 'perShare': return `${ds.currency} ${nf2.format(v)}`;
    case 'score': return nf2.format(v).replace(/\.00$/, '');
    default: return nf2.format(v);
  }
}

export function fmtDelta(r: Ratio, ds: Dataset): string {
  if (r.current === null || r.prior === null) return '—';
  const d = r.current - r.prior;
  const sign = d > 0 ? '+' : d < 0 ? '−' : '';
  const a = Math.abs(d);
  switch (r.unit) {
    case 'pct': return `${sign}${nf2.format(a * 100)} pp`;
    case 'x': return `${sign}${nf2.format(a)}x`;
    case 'days': return `${sign}${nf1.format(a)} d`;
    case 'money': return `${sign}${money(a)}`;
    case 'perShare': return `${sign}${nf2.format(a)}`;
    default: return `${sign}${nf2.format(a)}`;
  }
}

/** Is the YoY move good news? */
export function deltaTone(r: Ratio): 'up' | 'down' | 'flat' {
  if (r.current === null || r.prior === null || r.current === r.prior) return 'flat';
  const lowerBetter = /≤|lower is better/i.test(r.benchmark) && !/≥/.test(r.benchmark);
  const better = lowerBetter ? r.current < r.prior : r.current > r.prior;
  return better ? 'up' : 'down';
}

export const nfmt = { nf0, nf1, nf2 };
