// Field model shared by the importer, the editor and the ratio engine.
export type EntityType = 'corporate' | 'bank' | 'mfi';
export type Statement = 'IS' | 'BS' | 'CF' | 'MKT' | 'REG';

export const ENTITY_LABEL: Record<EntityType, string> = {
  corporate: 'Corporate / Listed company',
  bank: 'Bank / NBFI',
  mfi: 'Microfinance (MFI / NGO)',
};

export type FieldKey =
  // income statement
  | 'revenue' | 'cogs' | 'opex' | 'da' | 'otherIncome' | 'otherExpenses' | 'interestIncome'
  | 'nonInterestIncome' | 'interestExpense' | 'loanLossProvision' | 'tax' | 'netProfitReported'
  // balance sheet
  | 'cash' | 'receivables' | 'inventory' | 'otherCurrentAssets' | 'investments' | 'loans'
  | 'nonCurrentAssets' | 'ppe' | 'totalCurrentAssetsR' | 'totalAssetsR'
  | 'payables' | 'shortTermDebt' | 'otherCurrentLiabilities' | 'deposits' | 'longTermDebt'
  | 'otherNonCurrentLiabilities' | 'totalCurrentLiabilitiesR' | 'totalLiabilitiesR'
  | 'equity' | 'retainedEarnings'
  // regulatory / credit quality
  | 'npl' | 'loanLossReserve' | 'regulatoryCapital' | 'rwa' | 'crarReported'
  // cash flow
  | 'ocf' | 'capex'
  // market
  | 'sharesOutstanding' | 'sharePrice';

export interface FieldDef {
  key: FieldKey;
  st: Statement;
  /** label per entity (falls back to `label`) */
  label: string;
  labels?: Partial<Record<EntityType, string>>;
  entities: EntityType[];
  hint?: string;
  /** not scaled by the unit multiplier (share counts, prices) */
  unscaled?: boolean;
  /** stored as a fraction, shown and typed as a percentage */
  pct?: boolean;
  optional?: boolean;
}

const ALL: EntityType[] = ['corporate', 'bank', 'mfi'];
const CO: EntityType[] = ['corporate'];
const FI: EntityType[] = ['bank', 'mfi'];

export const FIELDS: FieldDef[] = [
  { key: 'revenue', st: 'IS', label: 'Revenue / Turnover (net)', entities: CO },
  { key: 'cogs', st: 'IS', label: 'Cost of sales (COGS)', entities: CO },
  { key: 'interestIncome', st: 'IS', label: 'Interest income', labels: { bank: 'Interest / profit income on loans & investments', mfi: 'Service charge / interest income on loans' }, entities: FI },
  { key: 'interestExpense', st: 'IS', label: 'Finance cost (interest expense)', labels: { bank: 'Interest / profit paid on deposits & borrowings', mfi: 'Interest on savings & borrowings (financial cost)' }, entities: ALL },
  { key: 'nonInterestIncome', st: 'IS', label: 'Non-interest income', labels: { bank: 'Non-interest income (investment, commission, exchange, fees)', mfi: 'Other operating income (bank interest, fees)' }, entities: FI },
  { key: 'opex', st: 'IS', label: 'Operating expenses (admin + selling & distribution)', labels: { bank: 'Total operating expenses', mfi: 'Operating expenses (salaries, rent, admin)' }, entities: ALL },
  { key: 'da', st: 'IS', label: 'Depreciation & amortisation (included in costs)', entities: ALL, optional: true, hint: 'Used only for EBITDA. Already inside COGS/opex, not deducted twice.' },
  { key: 'loanLossProvision', st: 'IS', label: 'Loan loss provision / impairment charge', entities: FI },
  { key: 'otherIncome', st: 'IS', label: 'Other / non-operating income (incl. finance income)', entities: ALL, optional: true },
  { key: 'otherExpenses', st: 'IS', label: 'Other expenses (WPPF, non-operating losses)', entities: ALL, optional: true },
  { key: 'tax', st: 'IS', label: 'Income tax expense (current + deferred)', entities: ALL },
  { key: 'netProfitReported', st: 'IS', label: 'Net profit after tax (as reported)', labels: { mfi: 'Surplus for the year (as reported)' }, entities: ALL, hint: 'Leave 0 to let Halnagad calculate it from the lines above.' },

  { key: 'cash', st: 'BS', label: 'Cash & cash equivalents', labels: { bank: 'Cash, balances with Bangladesh Bank & other banks, money at call', mfi: 'Cash in hand & at bank' }, entities: ALL },
  { key: 'receivables', st: 'BS', label: 'Trade receivables', entities: CO },
  { key: 'inventory', st: 'BS', label: 'Inventories', entities: CO },
  { key: 'otherCurrentAssets', st: 'BS', label: 'Other current assets (advances, deposits, prepayments, FDR)', entities: CO },
  { key: 'investments', st: 'BS', label: 'Investments', labels: { bank: 'Investments (govt. securities, shares, bonds)', mfi: 'Investments (FDR, securities)' }, entities: FI },
  { key: 'loans', st: 'BS', label: 'Loans & advances', labels: { bank: 'Loans & advances / investments (financing)', mfi: 'Loans to members (portfolio outstanding)' }, entities: FI },
  { key: 'nonCurrentAssets', st: 'BS', label: 'Non-current assets (PP&E, ROU, intangibles, LT investments)', labels: { bank: 'Fixed assets, other & non-banking assets', mfi: 'Fixed & other assets' }, entities: ALL },
  { key: 'ppe', st: 'BS', label: 'of which: property, plant & equipment (net)', entities: CO, optional: true, hint: 'Part of non-current assets. Used by the Beneish M-score.' },
  { key: 'totalCurrentAssetsR', st: 'BS', label: 'Total current assets (as reported)', entities: CO, optional: true, hint: 'If filled, overrides the sum of the current asset lines.' },
  { key: 'totalAssetsR', st: 'BS', label: 'Total assets (as reported)', entities: ALL, optional: true, hint: 'If filled, overrides the sum of asset lines.' },

  { key: 'payables', st: 'BS', label: 'Trade payables', entities: CO },
  { key: 'shortTermDebt', st: 'BS', label: 'Short-term borrowings (incl. current portion of LT loans & leases)', labels: { bank: 'Borrowings from other banks, FIs & Bangladesh Bank', mfi: 'Short-term borrowings' }, entities: ALL },
  { key: 'otherCurrentLiabilities', st: 'BS', label: 'Other current liabilities (accruals, tax payable, WPPF, dividend)', labels: { bank: 'Other liabilities', mfi: 'Other liabilities' }, entities: ALL },
  { key: 'deposits', st: 'BS', label: 'Deposits', labels: { bank: 'Deposits & other accounts', mfi: "Members' savings deposits" }, entities: FI },
  { key: 'longTermDebt', st: 'BS', label: 'Long-term borrowings (term loans, leases, bonds)', labels: { bank: 'Subordinated debt / bonds', mfi: 'Borrowings (PKSF, banks, others)' }, entities: ALL },
  { key: 'otherNonCurrentLiabilities', st: 'BS', label: 'Other non-current liabilities (deferred tax, provisions)', entities: CO, optional: true },
  { key: 'totalCurrentLiabilitiesR', st: 'BS', label: 'Total current liabilities (as reported)', entities: CO, optional: true },
  { key: 'totalLiabilitiesR', st: 'BS', label: 'Total liabilities (as reported)', entities: ALL, optional: true },
  { key: 'equity', st: 'BS', label: "Total shareholders' equity", labels: { mfi: 'Capital fund / total equity (incl. cumulative surplus)' }, entities: ALL },
  { key: 'retainedEarnings', st: 'BS', label: 'Retained earnings', labels: { mfi: 'Cumulative surplus' }, entities: ALL, optional: true, hint: "Needed for Altman Z''-score." },

  { key: 'npl', st: 'REG', label: 'Non-performing / classified loans', labels: { mfi: 'Overdue loans / portfolio at risk' }, entities: FI },
  { key: 'loanLossReserve', st: 'REG', label: 'Loan loss provision held (balance)', entities: FI },
  { key: 'regulatoryCapital', st: 'REG', label: 'Total regulatory capital', entities: ['bank'], optional: true },
  { key: 'rwa', st: 'REG', label: 'Total risk-weighted assets', entities: ['bank'], optional: true },
  { key: 'crarReported', st: 'REG', label: 'CRAR as reported (%)', entities: ['bank'], optional: true, pct: true, unscaled: true, hint: 'Used when capital and RWA are not entered.' },

  { key: 'ocf', st: 'CF', label: 'Net cash from operating activities', entities: ALL },
  { key: 'capex', st: 'CF', label: 'Capital expenditure (purchase of PP&E & intangibles)', entities: ALL },

  { key: 'sharesOutstanding', st: 'MKT', label: 'Number of shares outstanding', entities: ['corporate', 'bank'], unscaled: true, optional: true },
  { key: 'sharePrice', st: 'MKT', label: 'Market price per share (optional)', entities: ['corporate', 'bank'], unscaled: true, optional: true },
];

export const FIELD_MAP: Record<FieldKey, FieldDef> = Object.fromEntries(FIELDS.map((f) => [f.key, f])) as Record<FieldKey, FieldDef>;

export function fieldLabel(key: FieldKey, entity: EntityType): string {
  const f = FIELD_MAP[key];
  return (f.labels && f.labels[entity]) || f.label;
}

export function fieldsFor(entity: EntityType): FieldDef[] {
  return FIELDS.filter((f) => f.entities.includes(entity));
}

export const STATEMENT_LABEL: Record<Statement, string> = {
  IS: 'Income statement',
  BS: 'Balance sheet (financial position)',
  CF: 'Cash flow statement',
  REG: 'Credit quality & capital',
  MKT: 'Market data',
};

export type UnitKey = '1' | 'thousand' | 'lakh' | 'million' | 'crore' | 'billion';
export const UNITS: Record<UnitKey, { mult: number; label: string; short: string }> = {
  '1': { mult: 1, label: 'Actual amount', short: '' },
  thousand: { mult: 1e3, label: "Thousands ('000)", short: "'000" },
  lakh: { mult: 1e5, label: 'Lakh (lac)', short: 'lakh' },
  million: { mult: 1e6, label: 'Million', short: 'mn' },
  crore: { mult: 1e7, label: 'Crore', short: 'cr' },
  billion: { mult: 1e9, label: 'Billion', short: 'bn' },
};

export type Values = Partial<Record<FieldKey, number>>;

export interface Period {
  label: string;
  v: Values;
}

export interface SourceRef {
  text: string; // the original line / concept
  page?: number;
  how: 'total' | 'sum' | 'derived' | 'manual' | 'xbrl' | 'ocr';
  parts?: string[];
}

export interface Dataset {
  company: string;
  industry: string;
  entity: EntityType;
  currency: string;
  unit: UnitKey;
  periodMonths: number;
  islamic?: boolean;
  sector?: string;
  current: Period;
  prior: Period;
  /** older periods, newest first (from multi-year statements or several reports) */
  history?: Period[];
  sources?: Partial<Record<FieldKey, SourceRef>>;
}

export function emptyDataset(entity: EntityType = 'corporate'): Dataset {
  return {
    company: 'New company',
    industry: '',
    entity,
    currency: 'BDT',
    unit: '1',
    periodMonths: 12,
    current: { label: 'Current year', v: {} },
    prior: { label: 'Prior year', v: {} },
    sources: {},
  };
}

export const val = (p: Period, k: FieldKey): number => {
  const x = p.v[k];
  return typeof x === 'number' && isFinite(x) ? x : 0;
};

/** All periods newest first: current, prior, then history. */
export function allPeriods(ds: Dataset): Period[] {
  return [ds.current, ds.prior, ...(ds.history || [])];
}
