// Stress testing: applies adverse shocks to the current period and returns a new dataset; the input is never changed.
// One-period, static model. Every shock keeps the balance sheet balanced: losses reduce equity, cash pays for them,
// and any cash shortfall is met by selling investments (banks/MFIs) and then by short-term borrowing.
import { Dataset, EntityType, FieldKey, val, Values } from './fields';
import { derive } from './derive';

export type ShockKey =
  | 'sales' | 'inputCost' | 'rate' | 'collection' // corporate
  | 'badLoans' | 'provisionRate' | 'fundingCost' | 'withdrawal' | 'yieldCut'; // bank / MFI
export type Shocks = Partial<Record<ShockKey, number>>;

export interface ShockDef {
  key: ShockKey;
  label: string;
  hint: string;
  unit: '%' | 'pp' | 'days';
  max: number;
  step: number;
  /** a setting that shapes other shocks and does nothing alone */
  assumption?: boolean;
}

// Values are what the user sees: 10 means 10%, 10 percentage points or 10 days.
export const SHOCKS: Record<EntityType, ShockDef[]> = {
  corporate: [
    { key: 'sales', label: 'Sales fall by', hint: 'Cost of sales falls with volume; operating expenses stay fixed.', unit: '%', max: 60, step: 1 },
    { key: 'inputCost', label: 'Input costs rise by', hint: 'Raw materials, energy or a weaker taka, not passed on to customers.', unit: '%', max: 60, step: 1 },
    { key: 'rate', label: 'Loan rates rise by', hint: 'Applied to all borrowings for the period.', unit: 'pp', max: 15, step: 0.5 },
    { key: 'collection', label: 'Customers pay later by', hint: 'Extra days of sales tied up in receivables, paid for with cash.', unit: 'days', max: 120, step: 5 },
  ],
  bank: [
    { key: 'badLoans', label: 'Good loans turning bad', hint: 'Share of total loans newly classified. They stop earning interest.', unit: 'pp', max: 30, step: 0.5 },
    { key: 'fundingCost', label: 'Funding cost rises by', hint: 'On all deposits and borrowings, not passed on to borrowers.', unit: 'pp', max: 6, step: 0.25 },
    { key: 'withdrawal', label: 'Deposits withdrawn', hint: 'Paid from cash, then investments, then new borrowing.', unit: '%', max: 40, step: 1 },
    { key: 'provisionRate', label: 'Provision on new bad loans', hint: 'Share of each newly bad loan charged to profit.', unit: '%', max: 100, step: 5, assumption: true },
  ],
  mfi: [
    { key: 'badLoans', label: 'Loans becoming overdue', hint: 'Share of the portfolio newly overdue. They stop earning service charge.', unit: 'pp', max: 40, step: 0.5 },
    { key: 'yieldCut', label: 'Service charge cut by', hint: 'For example, a lower regulatory cap.', unit: 'pp', max: 12, step: 0.5 },
    { key: 'fundingCost', label: 'Funding cost rises by', hint: 'On all savings and borrowings.', unit: 'pp', max: 8, step: 0.25 },
    { key: 'withdrawal', label: 'Savings withdrawn', hint: 'Paid from cash, then investments, then new borrowing.', unit: '%', max: 60, step: 1 },
    { key: 'provisionRate', label: 'Provision on new overdue loans', hint: 'Share of each newly overdue loan charged to surplus.', unit: '%', max: 100, step: 5, assumption: true },
  ],
};

export const DEFAULT_PROVISION = 50;
export type Severity = 'mild' | 'moderate' | 'severe';
/** Illustrative scenarios, not an official supervisory calibration. */
export const SCENARIOS: Record<EntityType, Record<Severity, Shocks>> = {
  corporate: {
    mild: { sales: 5, inputCost: 3, rate: 1, collection: 10 },
    moderate: { sales: 15, inputCost: 7, rate: 3, collection: 25 },
    severe: { sales: 30, inputCost: 15, rate: 5, collection: 45 },
  },
  bank: {
    mild: { badLoans: 1, fundingCost: 0.25, withdrawal: 3 },
    moderate: { badLoans: 3, fundingCost: 0.5, withdrawal: 8 },
    severe: { badLoans: 8, fundingCost: 1, withdrawal: 15 },
  },
  mfi: {
    mild: { badLoans: 2, fundingCost: 0.5, withdrawal: 5 },
    moderate: { badLoans: 6, yieldCut: 1, fundingCost: 1, withdrawal: 15 },
    severe: { badLoans: 15, yieldCut: 3, fundingCost: 2, withdrawal: 30 },
  },
};

export function isShocked(entity: EntityType, s: Shocks): boolean {
  return SHOCKS[entity].some((d) => !d.assumption && (s[d.key] ?? 0) > 0);
}

export function applyStress(ds: Dataset, s: Shocks): Dataset {
  if (!isShocked(ds.entity, s)) return ds;
  const C = ds.current;
  const g = (k: FieldKey) => val(C, k);
  const x = (k: ShockKey) => Math.max(0, s[k] ?? 0);
  const d = derive(C, ds.entity);
  const v: Values = { ...C.v };
  const add = (k: FieldKey, by: number) => { if (by) v[k] = g2(k) + by; };
  const g2 = (k: FieldKey) => v[k] ?? 0;
  /** reported totals override the sums, so they must move too, but only when present */
  const addTotal = (k: FieldKey, by: number) => { if (v[k]) v[k] = (v[k] as number) + by; };
  const months = ds.periodMonths > 0 && ds.periodMonths <= 12 ? ds.periodMonths : 12;
  const yearShare = months / 12;

  let pbtHit = 0; // fall in profit before tax
  let nonCash = 0; // part of the hit that is not paid in cash
  let receivablesUp = 0;
  let outflow = 0; // deposits paid out

  if (ds.entity === 'corporate') {
    const vol = 1 - Math.min(100, x('sales')) / 100;
    const revenue = g('revenue') * vol;
    const cogs = g('cogs') * vol * (1 + x('inputCost') / 100);
    const interest = d.totalDebt * (x('rate') / 100) * yearShare;
    receivablesUp = (revenue / (365 * yearShare)) * x('collection');
    v.revenue = revenue;
    v.cogs = cogs;
    add('interestExpense', interest);
    add('receivables', receivablesUp);
    pbtHit = g('revenue') - revenue - (g('cogs') - cogs) + interest;
  } else {
    const performing = Math.max(0, g('loans') - g('npl'));
    const newBad = Math.min(performing, (g('loans') * x('badLoans')) / 100);
    const provision = newBad * (Math.min(100, s.provisionRate ?? DEFAULT_PROVISION) / 100);
    const yieldP = d.earningAssets ? g('interestIncome') / d.earningAssets : 0;
    const lost = Math.min(g('interestIncome'), newBad * yieldP + (g('loans') - newBad) * (x('yieldCut') / 100) * yearShare);
    outflow = (g('deposits') * Math.min(100, x('withdrawal'))) / 100;
    const funding = (d.fundingLiabilities - outflow) * (x('fundingCost') / 100) * yearShare;
    add('npl', newBad);
    add('loanLossProvision', provision);
    add('loanLossReserve', provision);
    add('otherCurrentLiabilities', provision); // provisions held are shown under other liabilities
    add('interestIncome', -lost);
    add('interestExpense', funding);
    add('deposits', -outflow);
    pbtHit = provision + lost + funding;
    nonCash = provision;
  }

  // Tax falls with profit at the effective rate, never below zero (no tax credit for losses).
  const tax = g('tax');
  const newTax = tax > 0 && d.pbt > 0 ? tax * Math.max(0, Math.min(1, (d.pbt - pbtHit) / d.pbt)) : tax;
  v.tax = newTax;
  const dProfit = -pbtHit + (tax - newTax);
  // Zero means "not reported" in the field model, so keep an exact zero distinguishable.
  v.netProfitReported = d.netProfit + dProfit || 1e-9;
  add('equity', dProfit);
  if (v.retainedEarnings !== undefined) add('retainedEarnings', dProfit);
  if (g('regulatoryCapital')) add('regulatoryCapital', dProfit);
  else if (g('crarReported') && d.equity > 0) v.crarReported = g('crarReported') * (1 + dProfit / d.equity);
  if (v.ocf !== undefined) add('ocf', dProfit + nonCash - receivablesUp - outflow);

  // Cash waterfall.
  let need = -(dProfit + nonCash - receivablesUp - outflow);
  const fromCash = Math.min(Math.max(0, g('cash')), need);
  add('cash', -fromCash);
  need -= fromCash;
  const sold = ds.entity === 'corporate' ? 0 : Math.min(Math.max(0, g('investments')), need);
  add('investments', -sold);
  need -= sold;
  add('shortTermDebt', need);

  addTotal('totalCurrentAssetsR', receivablesUp - fromCash);
  addTotal('totalAssetsR', receivablesUp - fromCash - sold);
  addTotal('totalCurrentLiabilitiesR', need);
  addTotal('totalLiabilitiesR', need + nonCash - outflow);

  return { ...ds, current: { ...C, v } };
}

/** New short-term borrowing the scenario forces. */
export const emergencyBorrowing = (base: Dataset, stressed: Dataset) =>
  Math.max(0, val(stressed.current, 'shortTermDebt') - val(base.current, 'shortTermDebt'));

/* ---------------- reverse stress test: how big a shock until it breaks? ---------------- */
export type LimitKey = 'loss' | 'crar' | 'oss';
export const LIMIT_LABEL: Record<LimitKey, string> = {
  loss: 'Makes a loss',
  crar: 'CRAR falls below 10%',
  oss: 'OSS falls below 100%',
};

/** Positive = inside the limit; null = the figures needed are missing. */
function margin(ds: Dataset, limit: LimitKey): number | null {
  const C = ds.current;
  const d = derive(C, ds.entity);
  if (limit === 'loss') return d.empty ? null : d.netProfit;
  if (limit === 'crar') {
    const crar = val(C, 'rwa') && C.v.regulatoryCapital !== undefined ? val(C, 'regulatoryCapital') / val(C, 'rwa') : C.v.crarReported;
    return crar === undefined || (!val(C, 'rwa') && !crar) ? null : crar - 0.1;
  }
  const cost = val(C, 'interestExpense') + val(C, 'loanLossProvision') + val(C, 'opex');
  return cost ? (val(C, 'interestIncome') + val(C, 'nonInterestIncome') + val(C, 'otherIncome')) / cost - 1 : null;
}

export interface BreakPoint {
  shock: ShockDef;
  limit: LimitKey;
  /** 'at' = breaks at `value`; 'beyond' = survives the whole range; 'already' = breached before any shock */
  state: 'at' | 'beyond' | 'already';
  value: number | null;
}

export function breakPoints(ds: Dataset, provisionRate = DEFAULT_PROVISION): BreakPoint[] {
  const limits: LimitKey[] = ds.entity === 'corporate' ? ['loss'] : ds.entity === 'bank' ? ['loss', 'crar'] : ['oss'];
  const out: BreakPoint[] = [];
  for (const limit of limits) {
    const base = margin(ds, limit);
    if (base === null) continue;
    for (const shock of SHOCKS[ds.entity]) {
      // Late payment and withdrawals drain cash rather than profit, so they have no profit or capital limit.
      if (shock.assumption || shock.key === 'collection' || shock.key === 'withdrawal') continue;
      if (base < 0) { out.push({ shock, limit, state: 'already', value: null }); continue; }
      const broken = (n: number) => (margin(applyStress(ds, { [shock.key]: n, provisionRate }), limit) ?? 0) < 0;
      if (!broken(shock.max)) { out.push({ shock, limit, state: 'beyond', value: null }); continue; }
      let lo = 0, hi = shock.max;
      for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (broken(mid)) hi = mid; else lo = mid; }
      out.push({ shock, limit, state: 'at', value: hi });
    }
  }
  return out;
}
