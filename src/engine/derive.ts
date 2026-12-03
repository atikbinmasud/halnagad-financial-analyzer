import { Dataset, EntityType, Period, UNITS, val } from './fields';

/** Everything the ratio engine needs, computed once per period. */
export interface Derived {
  revenue: number;
  grossProfit: number;
  operatingProfit: number; // EBIT (corporate) or pre-provision operating profit (FI)
  ebitda: number;
  nii: number; // net interest income
  totalOperatingIncome: number; // FI: NII + non-interest income; corporate: revenue
  preProvisionProfit: number;
  pbt: number;
  netProfitComputed: number;
  netProfit: number; // reported if present, else computed
  netProfitIsReported: boolean;
  tca: number;
  tcl: number;
  totalAssets: number;
  totalAssetsIsReported: boolean;
  totalLiabilities: number;
  totalDebt: number;
  nwc: number;
  fcf: number;
  equity: number;
  earningAssets: number;
  fundingLiabilities: number; // deposits + borrowings
  empty: boolean;
}

export function derive(p: Period, entity: EntityType): Derived {
  const g = (k: Parameters<typeof val>[1]) => val(p, k);
  const revenue = g('revenue');
  const grossProfit = revenue - g('cogs');
  const nii = g('interestIncome') - g('interestExpense');
  const isFI = entity !== 'corporate';

  const operatingProfit = isFI
    ? nii + g('nonInterestIncome') - g('opex')
    : grossProfit - g('opex');
  const totalOperatingIncome = isFI ? nii + g('nonInterestIncome') : revenue;
  const preProvisionProfit = isFI ? operatingProfit : operatingProfit;

  const pbt = isFI
    ? operatingProfit - g('loanLossProvision') + g('otherIncome') - g('otherExpenses')
    : operatingProfit + g('otherIncome') - g('otherExpenses') - g('interestExpense');
  const netProfitComputed = pbt - g('tax');
  const reported = p.v.netProfitReported;
  const netProfitIsReported = typeof reported === 'number' && reported !== 0;
  const netProfit = netProfitIsReported ? (reported as number) : netProfitComputed;

  const tcaSum = g('cash') + g('receivables') + g('inventory') + g('otherCurrentAssets');
  const tca = g('totalCurrentAssetsR') || tcaSum;
  const assetSum = tca + g('nonCurrentAssets') + g('investments') + g('loans');
  const totalAssetsIsReported = g('totalAssetsR') > 0;
  const totalAssets = totalAssetsIsReported ? g('totalAssetsR') : assetSum;

  const tclSum = g('payables') + g('shortTermDebt') + g('otherCurrentLiabilities');
  const tcl = g('totalCurrentLiabilitiesR') || tclSum;
  const liabSum = tcl + g('longTermDebt') + g('otherNonCurrentLiabilities') + g('deposits');
  const totalLiabilities = g('totalLiabilitiesR') || liabSum;
  const totalDebt = g('shortTermDebt') + g('longTermDebt');

  const empty = Object.values(p.v).every((x) => !x);

  return {
    revenue,
    grossProfit,
    operatingProfit,
    ebitda: operatingProfit + g('da'),
    nii,
    totalOperatingIncome,
    preProvisionProfit,
    pbt,
    netProfitComputed,
    netProfit,
    netProfitIsReported,
    tca,
    tcl,
    totalAssets,
    totalAssetsIsReported,
    totalLiabilities,
    totalDebt,
    nwc: tca - tcl,
    fcf: g('ocf') - g('capex'),
    equity: g('equity'),
    earningAssets: g('loans') + g('investments'),
    fundingLiabilities: g('deposits') + totalDebt,
    empty,
  };
}

export function unitMult(ds: Dataset): number {
  return UNITS[ds.unit]?.mult ?? 1;
}
