import { Dataset } from './fields';
import { Analysis, Ratio, Status } from './ratios';

export interface Bench { kind: 'higher' | 'lower'; healthy: number; watch: number; text: string }
export type BenchmarkSet = Record<string, Bench>;
export type BenchMode = 'general' | 'sector' | 'peers';

/** Which way is "better" for each rated ratio (used for peer medians and comparisons). */
export const DIRECTION: Record<string, 'higher' | 'lower'> = {
  gm: 'higher', om: 'higher', ebitdam: 'higher', nm: 'higher', roa: 'higher', roe: 'higher', cr: 'higher', qr: 'higher', cashr: 'higher',
  ic: 'higher', at: 'higher', it: 'higher', conv: 'higher', capexcov: 'higher', revg: 'higher', npg: 'higher', altman: 'higher', piotroski: 'higher',
  nim: 'higher', liq: 'higher', crar: 'higher', eqa: 'higher', cov: 'higher', oss: 'higher', riskcov: 'higher', fcf: 'higher', nwc: 'higher',
  de: 'lower', da: 'lower', debtebitda: 'lower', dio: 'lower', dso: 'lower', ccc: 'lower', cti: 'lower', npl: 'lower', credit: 'lower',
  par: 'lower', oer: 'lower', dte: 'lower', beneish: 'lower', adr: 'lower',
};

/** DSE sector list. Thresholds are indicative rules of thumb per sector, NOT computed DSE medians. */
type T = [number, number];
interface SectorProfile { name: string; entity: 'corporate' | 'bank' | 'mfi'; t?: Partial<Record<'gm' | 'om' | 'nm' | 'roe' | 'roa' | 'de' | 'dio' | 'dso' | 'at' | 'cr', T>> }
export const SECTORS: SectorProfile[] = [
  { name: 'Pharmaceuticals & Chemicals', entity: 'corporate', t: { gm: [0.4, 0.3], om: [0.18, 0.1], nm: [0.12, 0.06], roe: [0.15, 0.08], dio: [120, 180], dso: [60, 100], at: [0.6, 0.4] } },
  { name: 'Textile', entity: 'corporate', t: { gm: [0.15, 0.1], om: [0.08, 0.04], nm: [0.05, 0.02], roe: [0.1, 0.05], dio: [120, 180], dso: [75, 120], at: [0.8, 0.5], de: [1.2, 2.0] } },
  { name: 'Cement', entity: 'corporate', t: { gm: [0.18, 0.12], om: [0.1, 0.05], nm: [0.06, 0.02], roe: [0.12, 0.06], dio: [75, 120], dso: [60, 100], at: [0.7, 0.45], de: [1.2, 2.0] } },
  { name: 'Engineering', entity: 'corporate', t: { gm: [0.2, 0.12], om: [0.1, 0.05], nm: [0.06, 0.03], roe: [0.12, 0.06], dio: [120, 200], dso: [75, 120], at: [0.6, 0.4], de: [1.2, 2.0] } },
  { name: 'Food & Allied', entity: 'corporate', t: { gm: [0.25, 0.15], om: [0.12, 0.06], nm: [0.08, 0.03], roe: [0.18, 0.1], dio: [60, 120], dso: [30, 60], at: [1.0, 0.6] } },
  { name: 'Fuel & Power', entity: 'corporate', t: { gm: [0.2, 0.12], om: [0.15, 0.08], nm: [0.1, 0.04], roe: [0.12, 0.06], dso: [90, 150], at: [0.4, 0.25], de: [1.5, 2.5] } },
  { name: 'Telecommunication', entity: 'corporate', t: { gm: [0.5, 0.35], om: [0.25, 0.15], nm: [0.15, 0.08], roe: [0.25, 0.12], dso: [30, 60], at: [0.6, 0.4] } },
  { name: 'IT Sector', entity: 'corporate', t: { gm: [0.35, 0.25], om: [0.15, 0.08], nm: [0.1, 0.05], roe: [0.12, 0.06], dso: [60, 120], at: [0.6, 0.35] } },
  { name: 'Ceramics', entity: 'corporate', t: { gm: [0.25, 0.15], om: [0.12, 0.06], nm: [0.06, 0.02], roe: [0.1, 0.05], dio: [150, 220], dso: [60, 100], at: [0.5, 0.3] } },
  { name: 'Tannery', entity: 'corporate', t: { gm: [0.15, 0.1], om: [0.08, 0.04], nm: [0.04, 0.01], roe: [0.08, 0.04], dio: [150, 240], dso: [90, 150], at: [0.6, 0.4] } },
  { name: 'Paper & Printing', entity: 'corporate', t: { gm: [0.18, 0.12], om: [0.1, 0.05], nm: [0.05, 0.02], roe: [0.08, 0.04], dio: [120, 180], at: [0.5, 0.3] } },
  { name: 'Jute', entity: 'corporate', t: { gm: [0.12, 0.08], om: [0.06, 0.03], nm: [0.03, 0.01], roe: [0.06, 0.02], dio: [150, 240], at: [0.6, 0.4] } },
  { name: 'Services & Real Estate', entity: 'corporate', t: { gm: [0.3, 0.2], om: [0.18, 0.1], nm: [0.1, 0.05], roe: [0.1, 0.05], at: [0.3, 0.15] } },
  { name: 'Travel & Leisure', entity: 'corporate', t: { gm: [0.3, 0.2], om: [0.12, 0.06], nm: [0.08, 0.03], roe: [0.1, 0.05], at: [0.4, 0.25] } },
  { name: 'Miscellaneous', entity: 'corporate' },
  { name: 'Bank', entity: 'bank' },
  { name: 'NBFI (Financial institutions)', entity: 'bank' },
  { name: 'Microfinance', entity: 'mfi' },
];

const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;
const fmt = (id: string, x: number) => (['gm', 'om', 'nm', 'roe', 'roa'].includes(id) ? pct(x) : ['dio', 'dso'].includes(id) ? `${x} days` : `${x}x`);

export function sectorBenchmarks(sector: string | undefined): BenchmarkSet {
  const s = SECTORS.find((x) => x.name === sector);
  const out: BenchmarkSet = {};
  if (!s?.t) return out;
  for (const [id, [h, w]] of Object.entries(s.t) as [string, T][]) {
    const kind = DIRECTION[id] ?? 'higher';
    out[id] = { kind, healthy: h, watch: w, text: `${kind === 'higher' ? '≥' : '≤'} ${fmt(id, h)} healthy for ${s.name} (indicative)` };
  }
  return out;
}

function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export interface PeerStats { id: string; median: number; q25: number; q75: number; n: number }

/** Median and quartiles of each ratio across peer analyses (current period). */
export function peerStats(peerAnalyses: Analysis[]): Record<string, PeerStats> {
  const vals: Record<string, number[]> = {};
  for (const a of peerAnalyses) for (const r of a.ratios) if (r.current !== null && isFinite(r.current)) (vals[r.id] ||= []).push(r.current);
  const out: Record<string, PeerStats> = {};
  for (const [id, v] of Object.entries(vals)) {
    if (v.length < 2) continue;
    const s = [...v].sort((a, b) => a - b);
    out[id] = { id, median: quantile(s, 0.5), q25: quantile(s, 0.25), q75: quantile(s, 0.75), n: s.length };
  }
  return out;
}

export function peerBenchmarks(stats: Record<string, PeerStats>, fmtValue: (id: string, v: number) => string): BenchmarkSet {
  const out: BenchmarkSet = {};
  for (const [id, s] of Object.entries(stats)) {
    const kind = DIRECTION[id];
    if (!kind || s.n < 3) continue;
    out[id] = kind === 'higher'
      ? { kind, healthy: s.median, watch: s.q25, text: `Peer median ${fmtValue(id, s.median)} (n=${s.n})` }
      : { kind, healthy: s.median, watch: s.q75, text: `Peer median ${fmtValue(id, s.median)} (n=${s.n})` };
  }
  return out;
}

function rate(v: number | null, b: Bench): Status {
  if (v === null) return 'N/A';
  if (b.kind === 'higher') return v >= b.healthy ? 'Healthy' : v >= b.watch ? 'Watch' : 'Risk';
  return v <= b.healthy ? 'Healthy' : v <= b.watch ? 'Watch' : 'Risk';
}

/** Re-rate ratios against a benchmark set and recompute the health score. */
export function applyBenchmarks(a: Analysis, set: BenchmarkSet): Analysis {
  if (!Object.keys(set).length) return a;
  const ratios: Ratio[] = a.ratios.map((r) => (set[r.id] && r.status !== 'Info' ? { ...r, status: rate(r.current, set[r.id]), benchmark: set[r.id].text } : r));
  const counts = { Healthy: 0, Watch: 0, Risk: 0 };
  let pts = 0, n = 0;
  for (const r of ratios) if (r.status === 'Healthy' || r.status === 'Watch' || r.status === 'Risk') { counts[r.status]++; pts += r.status === 'Healthy' ? 1 : r.status === 'Watch' ? 0.5 : 0; n++; }
  return { ...a, ratios, counts, healthScore: n >= 3 ? Math.round((pts / n) * 100) : null };
}

export function samePeerGroup(a: Dataset, b: Dataset): boolean {
  if (a.entity !== b.entity) return false;
  if (a.sector && b.sector) return a.sector === b.sector;
  return true;
}
