import { Dataset, val } from './fields';
import { derive, unitMult } from './derive';

export interface DcfInputs {
  baseCashFlow: number; // FCFE proxy: operating cash flow − capex (dataset units)
  growth: number; // years 1-5
  terminalGrowth: number;
  costOfEquity: number;
  years: number;
  shares: number;
  price: number;
}

export interface DcfResult {
  flows: { year: number; cf: number; pv: number }[];
  terminalValue: number;
  pvTerminal: number;
  equityValue: number; // dataset units
  perShare: number | null; // currency per share
  upside: number | null;
  terminalShare: number;
  error?: string;
}

export function defaultDcf(ds: Dataset): DcfInputs {
  const c = derive(ds.current, ds.entity), p = derive(ds.prior, ds.entity);
  const g = p.revenue ? (c.revenue - p.revenue) / Math.abs(p.revenue) : 0.06;
  const fcf = val(ds.current, 'ocf') - val(ds.current, 'capex');
  const avg = (fcf + (val(ds.prior, 'ocf') - val(ds.prior, 'capex'))) / 2;
  return {
    baseCashFlow: Math.round((fcf > 0 ? fcf : Math.max(avg, 0)) * (12 / (ds.periodMonths || 12))),
    growth: Math.min(0.15, Math.max(0.02, Math.round(g * 100) / 100)),
    terminalGrowth: 0.04,
    costOfEquity: 0.14,
    years: 5,
    shares: val(ds.current, 'sharesOutstanding'),
    price: val(ds.current, 'sharePrice'),
  };
}

export function dcf(ds: Dataset, i: DcfInputs): DcfResult {
  const flows: DcfResult['flows'] = [];
  const empty = { flows, terminalValue: 0, pvTerminal: 0, equityValue: 0, perShare: null, upside: null, terminalShare: 0 };
  if (i.costOfEquity <= i.terminalGrowth) return { ...empty, error: 'Discount rate must be higher than terminal growth.' };
  if (i.baseCashFlow <= 0) return { ...empty, error: 'Base cash flow must be positive for a DCF. Enter a normalised figure.' };
  let cf = i.baseCashFlow, pvSum = 0;
  for (let y = 1; y <= i.years; y++) {
    cf *= 1 + i.growth;
    const pv = cf / Math.pow(1 + i.costOfEquity, y);
    flows.push({ year: y, cf, pv });
    pvSum += pv;
  }
  const tv = (cf * (1 + i.terminalGrowth)) / (i.costOfEquity - i.terminalGrowth);
  const pvT = tv / Math.pow(1 + i.costOfEquity, i.years);
  const eq = pvSum + pvT;
  const perShare = i.shares > 0 ? (eq * unitMult(ds)) / i.shares : null;
  return { flows, terminalValue: tv, pvTerminal: pvT, equityValue: eq, perShare, upside: perShare && i.price ? perShare / i.price - 1 : null, terminalShare: pvT / eq };
}

/** Justified P/B (Gordon growth): (ROE − g) / (r − g). Standard for banks & financial institutions. */
export function justifiedPB(roe: number, costOfEquity: number, g: number): number | null {
  if (costOfEquity <= g) return null;
  return (roe - g) / (costOfEquity - g);
}

export function pbValue(ds: Dataset, costOfEquity: number, g: number, roeOverride?: number) {
  const c = derive(ds.current, ds.entity);
  const roe = roeOverride ?? (c.equity ? (c.netProfit * (12 / (ds.periodMonths || 12))) / c.equity : 0);
  const sh = val(ds.current, 'sharesOutstanding');
  const navps = sh ? (c.equity * unitMult(ds)) / sh : null;
  const pb = justifiedPB(roe, costOfEquity, g);
  const perShare = pb !== null && navps !== null ? pb * navps : null;
  const price = val(ds.current, 'sharePrice');
  return { roe, navps, pb, perShare, upside: perShare && price ? perShare / price - 1 : null, price };
}

export function sensitivity(rows: number[], cols: number[], f: (r: number, c: number) => number | null) {
  return rows.map((r) => cols.map((c) => f(r, c)));
}
