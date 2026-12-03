import { Dataset, Period, allPeriods, val } from './fields';
import { analyze, Analysis } from './ratios';
import { yearOf } from '../import/numbers';

export interface YearPoint { label: string; analysis: Analysis; period: Period }

/** Ratios for every consecutive pair of periods (newest first). */
export function trendSeries(ds: Dataset): YearPoint[] {
  const ps = allPeriods(ds).filter((p) => Object.values(p.v).some((x) => x));
  return ps.map((p, i) => ({
    label: p.label,
    period: p,
    analysis: analyze({ ...ds, current: p, prior: ps[i + 1] ?? { label: '', v: {} }, history: [] }),
  }));
}

export function periodKey(p: Period): string {
  const y = yearOf(p.label);
  return y ? String(y) : p.label.trim().toLowerCase();
}

/**
 * Merge several imported reports of the same company into one multi-year dataset.
 * Newer reports win for overlapping years (comparatives are often restated).
 */
export function mergeDatasets(list: Dataset[]): { ds: Dataset; years: string[] } {
  const sorted = [...list].sort((a, b) => (yearOf(b.current.label) ?? 0) - (yearOf(a.current.label) ?? 0));
  const base = structuredClone(sorted[0]);
  const byKey = new Map<string, Period>();
  for (const d of sorted) for (const p of allPeriods(d)) {
    if (!Object.values(p.v).some((x) => x)) continue;
    const k = periodKey(p);
    if (!byKey.has(k)) byKey.set(k, structuredClone(p));
    else {
      // fill gaps (a field only present in the older report)
      const tgt = byKey.get(k)!;
      for (const [f, v] of Object.entries(p.v)) if (tgt.v[f as keyof typeof tgt.v] === undefined) tgt.v[f as keyof typeof tgt.v] = v;
    }
  }
  const periods = [...byKey.entries()].sort((a, b) => (yearOf(b[1].label) ?? 0) - (yearOf(a[1].label) ?? 0)).map((e) => e[1]);
  base.current = periods[0] ?? base.current;
  base.prior = periods[1] ?? { label: 'Prior year', v: {} };
  base.history = periods.slice(2);
  return { ds: base, years: periods.map((p) => p.label) };
}

export function cagr(first: number, last: number, years: number): number | null {
  if (years <= 0 || first <= 0 || last <= 0) return null;
  return Math.pow(last / first, 1 / years) - 1;
}

export { val };
