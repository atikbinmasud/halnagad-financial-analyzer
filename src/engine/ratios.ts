import { Dataset, EntityType, val } from './fields';
import { derive, Derived, unitMult } from './derive';
import { beneish } from './risk';

export type Unit = 'pct' | 'x' | 'days' | 'money' | 'perShare' | 'score' | 'num';
export type Status = 'Healthy' | 'Watch' | 'Risk' | 'Info' | 'N/A';
export type Category =
  | 'Profitability' | 'Liquidity' | 'Solvency' | 'Efficiency' | 'Cash flow' | 'Growth'
  | 'Asset quality' | 'Capital' | 'Funding' | 'Sustainability' | 'Per share' | 'Distress';

export interface Ratio {
  id: string;
  category: Category;
  name: string;
  formula: string;
  unit: Unit;
  current: number | null;
  prior: number | null;
  status: Status;
  benchmark: string;
  meaning: string;
  higherIsBetter?: boolean;
}

export interface DuPont {
  npm: number | null;
  assetTurnover: number | null;
  equityMultiplier: number | null;
  roe: number | null;
}

export interface Analysis {
  ratios: Ratio[];
  dupont: DuPont;
  cur: Derived;
  pri: Derived;
  healthScore: number | null;
  counts: { Healthy: number; Watch: number; Risk: number };
  piotroski?: { score: number; tested: number; signals: { name: string; pass: boolean | null }[] };
}

const div = (a: number, b: number): number | null => (b === 0 || !isFinite(a) || !isFinite(b) ? null : a / b);

function higher(v: number | null, healthy: number, watch: number): Status {
  if (v === null) return 'N/A';
  return v >= healthy ? 'Healthy' : v >= watch ? 'Watch' : 'Risk';
}
function lower(v: number | null, healthy: number, watch: number): Status {
  if (v === null) return 'N/A';
  return v <= healthy ? 'Healthy' : v <= watch ? 'Watch' : 'Risk';
}
function band(v: number | null, lo: number, hi: number, watchLo: number, watchHi: number): Status {
  if (v === null) return 'N/A';
  if (v >= lo && v <= hi) return 'Healthy';
  if (v >= watchLo && v <= watchHi) return 'Watch';
  return 'Risk';
}

type Builder = (ds: Dataset, c: Derived, p: Derived, af: number) => Ratio[];

/** Annualise flow numbers for interim (quarter / half-year) statements. */
function annualFactor(ds: Dataset) {
  const m = ds.periodMonths > 0 && ds.periodMonths <= 12 ? ds.periodMonths : 12;
  return 12 / m;
}

function R(r: Omit<Ratio, 'status'> & { status?: Status }, status: Status): Ratio {
  return { ...r, status };
}

function growth(cur: number, pri: number): number | null {
  if (pri === 0) return null;
  return (cur - pri) / Math.abs(pri);
}

const commonProfit = (ds: Dataset, c: Derived, p: Derived, af: number, roaH: number, roaW: number, roeH: number, roeW: number): Ratio[] => {
  const roa = (d: Derived) => div(d.netProfit * af, d.totalAssets);
  const roe = (d: Derived) => div(d.netProfit * af, d.equity);
  return [
    R({ id: 'roa', category: 'Profitability', name: 'Return on assets (ROA)', formula: 'Net profit / Total assets', unit: 'pct', current: roa(c), prior: roa(p), benchmark: `≥ ${(roaH * 100).toFixed(1)}% healthy`, meaning: 'Profit earned on every taka of assets.' }, higher(roa(c), roaH, roaW)),
    R({ id: 'roe', category: 'Profitability', name: 'Return on equity (ROE)', formula: 'Net profit / Shareholders’ equity', unit: 'pct', current: roe(c), prior: roe(p), benchmark: `≥ ${(roeH * 100).toFixed(0)}% healthy`, meaning: 'Return generated for shareholders on book equity.' }, higher(roe(c), roeH, roeW)),
  ];
};

const perShare = (ds: Dataset): Ratio[] => {
  const mult = unitMult(ds);
  const sh = val(ds.current, 'sharesOutstanding');
  const shP = val(ds.prior, 'sharesOutstanding') || sh;
  if (!sh) return [];
  const c = derive(ds.current, ds.entity);
  const p = derive(ds.prior, ds.entity);
  const eps = (d: Derived, s: number) => div(d.netProfit * mult, s);
  const nav = (d: Derived, s: number) => div(d.equity * mult, s);
  const nocf = (s: number, ocf: number) => div(ocf * mult, s);
  const price = val(ds.current, 'sharePrice');
  const out: Ratio[] = [
    R({ id: 'eps', category: 'Per share', name: 'Earnings per share (EPS)', formula: 'Net profit / Shares outstanding', unit: 'perShare', current: eps(c, sh), prior: eps(p, shP), benchmark: 'Compare with reported EPS', meaning: 'BSEC-required disclosure; profit attributable to each share.' }, 'Info'),
    R({ id: 'navps', category: 'Per share', name: 'Net asset value per share (NAVPS)', formula: 'Equity / Shares outstanding', unit: 'perShare', current: nav(c, sh), prior: nav(p, shP), benchmark: 'Compare with face value / price', meaning: 'Book value backing each share.' }, 'Info'),
    R({ id: 'nocfps', category: 'Per share', name: 'Net operating cash flow per share (NOCFPS)', formula: 'Operating cash flow / Shares', unit: 'perShare', current: nocf(sh, val(ds.current, 'ocf')), prior: nocf(shP, val(ds.prior, 'ocf')), benchmark: '≥ EPS is a good sign', meaning: 'Cash (not accounting profit) generated per share.' }, 'Info'),
  ];
  if (price > 0) {
    const e = eps(c, sh);
    const n = nav(c, sh);
    const pe = e && e > 0 ? price / (e * annualFactor(ds)) : null;
    const pb = n && n > 0 ? price / n : null;
    out.push(R({ id: 'pe', category: 'Per share', name: 'Price / earnings (P/E)', formula: 'Price / EPS (annualised)', unit: 'x', current: pe, prior: null, benchmark: 'Lower = cheaper vs earnings', meaning: 'Years of current earnings the market price represents.' }, 'Info'));
    out.push(R({ id: 'pb', category: 'Per share', name: 'Price / book (P/B)', formula: 'Price / NAVPS', unit: 'x', current: pb, prior: null, benchmark: '< 1x trades below book', meaning: 'Market price relative to accounting net worth.' }, 'Info'));
  }
  return out;
};

const corporate: Builder = (ds, c, p, af) => {
  const C = ds.current, P = ds.prior;
  const g = (per: typeof C, k: Parameters<typeof val>[1]) => val(per, k);
  const gm = (d: Derived) => div(d.grossProfit, d.revenue);
  const om = (d: Derived) => div(d.operatingProfit, d.revenue);
  const em = (d: Derived) => div(d.ebitda, d.revenue);
  const nm = (d: Derived) => div(d.netProfit, d.revenue);
  const cr = (d: Derived) => div(d.tca, d.tcl);
  const qr = (d: Derived, per: typeof C) => div(d.tca - g(per, 'inventory'), d.tcl);
  const cashR = (d: Derived, per: typeof C) => div(g(per, 'cash'), d.tcl);
  const de = (d: Derived) => div(d.totalDebt, d.equity);
  const da = (d: Derived) => div(d.totalLiabilities, d.totalAssets);
  const ic = (d: Derived, per: typeof C) => div(d.operatingProfit, g(per, 'interestExpense'));
  const debtEbitda = (d: Derived) => (d.ebitda > 0 ? d.totalDebt / (d.ebitda * af) : null);
  const at = (d: Derived) => div(d.revenue * af, d.totalAssets);
  const it = (per: typeof C) => div(g(per, 'cogs') * af, g(per, 'inventory'));
  const dio = (per: typeof C) => { const t = it(per); return t ? 365 / t : null; };
  const dso = (d: Derived, per: typeof C) => { const t = div(d.revenue * af, g(per, 'receivables')); return t ? 365 / t : null; };
  const dpo = (per: typeof C) => { const t = div(g(per, 'cogs') * af, g(per, 'payables')); return t ? 365 / t : null; };
  const ccc = (d: Derived, per: typeof C) => { const a = dio(per), b = dso(d, per), x = dpo(per); return a !== null && b !== null && x !== null ? a + b - x : null; };
  const conv = (d: Derived, per: typeof C) => (d.netProfit > 0 ? g(per, 'ocf') / d.netProfit : null);
  const capexCover = (per: typeof C) => div(g(per, 'ocf'), g(per, 'capex'));

  const list: Ratio[] = [
    R({ id: 'gm', category: 'Profitability', name: 'Gross profit margin', formula: 'Gross profit / Revenue', unit: 'pct', current: gm(c), prior: gm(p), benchmark: '≥ 30% healthy, 15–30% watch', meaning: 'What is left from each taka of sales after direct costs.' }, higher(gm(c), 0.3, 0.15)),
    R({ id: 'om', category: 'Profitability', name: 'Operating profit margin', formula: 'Operating profit / Revenue', unit: 'pct', current: om(c), prior: om(p), benchmark: '≥ 12% healthy, 5–12% watch', meaning: 'Core business profitability before finance cost and tax.' }, higher(om(c), 0.12, 0.05)),
    R({ id: 'ebitdam', category: 'Profitability', name: 'EBITDA margin', formula: '(Operating profit + D&A) / Revenue', unit: 'pct', current: g(C, 'da') ? em(c) : null, prior: g(P, 'da') ? em(p) : null, benchmark: '≥ 15% healthy', meaning: 'Cash-like operating earnings before depreciation.' }, g(C, 'da') ? higher(em(c), 0.15, 0.08) : 'N/A'),
    R({ id: 'nm', category: 'Profitability', name: 'Net profit margin', formula: 'Net profit after tax / Revenue', unit: 'pct', current: nm(c), prior: nm(p), benchmark: '≥ 8% healthy, 3–8% watch', meaning: 'Bottom-line profit kept from every taka of sales.' }, higher(nm(c), 0.08, 0.03)),
    ...commonProfit(ds, c, p, af, 0.06, 0.03, 0.15, 0.08),

    R({ id: 'cr', category: 'Liquidity', name: 'Current ratio', formula: 'Current assets / Current liabilities', unit: 'x', current: cr(c), prior: cr(p), benchmark: '1.2x–3.0x healthy (above 3x = idle cash)', meaning: 'Ability to pay obligations due within a year.' }, band(cr(c), 1.2, 3.0, 1.0, Infinity)),
    R({ id: 'qr', category: 'Liquidity', name: 'Quick ratio (acid test)', formula: '(Current assets − Inventory) / Current liabilities', unit: 'x', current: qr(c, C), prior: qr(p, P), benchmark: '≥ 0.9x healthy', meaning: 'Liquidity without relying on selling inventory.' }, higher(qr(c, C), 0.9, 0.6)),
    R({ id: 'cashr', category: 'Liquidity', name: 'Cash ratio', formula: 'Cash / Current liabilities', unit: 'x', current: cashR(c, C), prior: cashR(p, P), benchmark: '≥ 0.2x healthy', meaning: 'Strictest test: cash alone against short-term debts.' }, higher(cashR(c, C), 0.2, 0.1)),
    R({ id: 'nwc', category: 'Liquidity', name: 'Net working capital', formula: 'Current assets − Current liabilities', unit: 'money', current: c.tca || c.tcl ? c.nwc : null, prior: p.tca || p.tcl ? p.nwc : null, benchmark: 'Positive', meaning: 'Short-term cushion funding day-to-day operations.' }, c.tca || c.tcl ? (c.nwc > 0 ? 'Healthy' : 'Risk') : 'N/A'),

    R({ id: 'de', category: 'Solvency', name: 'Debt-to-equity', formula: 'Total borrowings / Equity', unit: 'x', current: de(c), prior: de(p), benchmark: '≤ 1.0x healthy, ≤ 2.0x watch', meaning: 'How much the company leans on lenders vs owners.' }, c.equity < 0 ? 'Risk' : lower(de(c), 1.0, 2.0)),
    R({ id: 'da', category: 'Solvency', name: 'Liabilities-to-assets', formula: 'Total liabilities / Total assets', unit: 'pct', current: da(c), prior: da(p), benchmark: '≤ 60% healthy', meaning: 'Share of assets financed by creditors.' }, lower(da(c), 0.6, 0.8)),
    R({ id: 'ic', category: 'Solvency', name: 'Interest coverage', formula: 'Operating profit / Finance cost', unit: 'x', current: ic(c, C), prior: ic(p, P), benchmark: '≥ 3x healthy, 1.5–3x watch', meaning: 'Times operating profit covers interest. Below 1.5x is tight.' }, g(C, 'interestExpense') === 0 && c.operatingProfit > 0 ? 'Healthy' : higher(ic(c, C), 3, 1.5)),
    R({ id: 'debtebitda', category: 'Solvency', name: 'Debt / EBITDA', formula: 'Total borrowings / EBITDA (annualised)', unit: 'x', current: g(C, 'da') ? debtEbitda(c) : null, prior: g(P, 'da') ? debtEbitda(p) : null, benchmark: '≤ 3x healthy', meaning: 'Years of operating cash earnings needed to repay debt.' }, g(C, 'da') ? lower(debtEbitda(c), 3, 5) : 'N/A'),

    R({ id: 'at', category: 'Efficiency', name: 'Asset turnover', formula: 'Revenue / Total assets', unit: 'x', current: at(c), prior: at(p), benchmark: '≥ 0.8x healthy (industry-dependent)', meaning: 'Sales generated per taka of assets.' }, higher(at(c), 0.8, 0.4)),
    R({ id: 'it', category: 'Efficiency', name: 'Inventory turnover', formula: 'COGS / Inventory', unit: 'x', current: it(C), prior: it(P), benchmark: '≥ 4x healthy', meaning: 'Times stock is sold and replaced in a year.' }, higher(it(C), 4, 2)),
    R({ id: 'dio', category: 'Efficiency', name: 'Days inventory outstanding', formula: '365 / Inventory turnover', unit: 'days', current: dio(C), prior: dio(P), benchmark: '≤ 90 days healthy', meaning: 'Days cash is tied up in stock.' }, lower(dio(C), 90, 180)),
    R({ id: 'dso', category: 'Efficiency', name: 'Days sales outstanding', formula: '365 × Receivables / Revenue', unit: 'days', current: dso(c, C), prior: dso(p, P), benchmark: '≤ 60 days healthy', meaning: 'Average days to collect from customers.' }, lower(dso(c, C), 60, 120)),
    R({ id: 'dpo', category: 'Efficiency', name: 'Days payables outstanding', formula: '365 × Payables / COGS', unit: 'days', current: dpo(C), prior: dpo(P), benchmark: 'Context: higher = more supplier credit', meaning: 'Average days taken to pay suppliers.' }, 'Info'),
    R({ id: 'ccc', category: 'Efficiency', name: 'Cash conversion cycle', formula: 'DIO + DSO − DPO', unit: 'days', current: ccc(c, C), prior: ccc(p, P), benchmark: '≤ 90 days healthy', meaning: 'Days between paying suppliers and collecting from customers.' }, lower(ccc(c, C), 90, 180)),

    R({ id: 'fcf', category: 'Cash flow', name: 'Free cash flow', formula: 'Operating cash flow − CapEx', unit: 'money', current: g(C, 'ocf') || g(C, 'capex') ? c.fcf : null, prior: g(P, 'ocf') || g(P, 'capex') ? p.fcf : null, benchmark: 'Positive', meaning: 'Cash left after investing in the business.' }, g(C, 'ocf') || g(C, 'capex') ? (c.fcf > 0 ? 'Healthy' : 'Watch') : 'N/A'),
    R({ id: 'conv', category: 'Cash flow', name: 'Cash conversion (OCF / Net profit)', formula: 'Operating cash flow / Net profit', unit: 'x', current: conv(c, C), prior: conv(p, P), benchmark: '≥ 1.0x healthy', meaning: 'Earnings quality: do profits turn into real cash?' }, g(C, 'ocf') === 0 ? 'N/A' : c.netProfit <= 0 ? (g(C, 'ocf') > 0 ? 'Watch' : 'Risk') : higher(conv(c, C), 1.0, 0.7)),
    R({ id: 'capexcov', category: 'Cash flow', name: 'CapEx coverage', formula: 'Operating cash flow / CapEx', unit: 'x', current: capexCover(C), prior: capexCover(P), benchmark: '≥ 1.0x self-funded', meaning: 'Whether investment is funded from operations or debt.' }, higher(capexCover(C), 1.0, 0.6)),

    R({ id: 'revg', category: 'Growth', name: 'Revenue growth', formula: '(Revenue − Prior revenue) / Prior revenue', unit: 'pct', current: growth(c.revenue, p.revenue), prior: null, benchmark: 'Above inflation is real growth', meaning: 'Year-on-year change in sales.' }, growth(c.revenue, p.revenue) === null ? 'N/A' : higher(growth(c.revenue, p.revenue), 0.08, 0)),
    R({ id: 'npg', category: 'Growth', name: 'Net profit growth', formula: '(Profit − Prior profit) / |Prior profit|', unit: 'pct', current: growth(c.netProfit, p.netProfit), prior: null, benchmark: 'Positive', meaning: 'Year-on-year change in bottom line.' }, growth(c.netProfit, p.netProfit) === null ? 'N/A' : higher(growth(c.netProfit, p.netProfit), 0.05, -0.1)),
  ];

  // Altman Z'' (non-manufacturing / emerging-market version, no market data needed)
  const z = (d: Derived, per: typeof C) => {
    const re = g(per, 'retainedEarnings');
    if (!d.totalAssets || !d.totalLiabilities || (!re && !d.equity)) return null;
    if (!re) return null;
    return 6.56 * (d.nwc / d.totalAssets) + 3.26 * (re / d.totalAssets) + 6.72 * ((d.operatingProfit * af) / d.totalAssets) + 1.05 * (d.equity / d.totalLiabilities);
  };
  const zc = z(c, C);
  list.push(R({ id: 'altman', category: 'Distress', name: "Altman Z''-score", formula: '6.56·WC/TA + 3.26·RE/TA + 6.72·EBIT/TA + 1.05·Equity/TL', unit: 'score', current: zc, prior: z(p, P), benchmark: '> 2.60 safe · 1.10–2.60 grey · < 1.10 distress', meaning: 'Bankruptcy-risk model for non-manufacturers & emerging markets. Needs retained earnings.' }, higher(zc, 2.6, 1.1)));
  return list;
};

const bank: Builder = (ds, c, p, af) => {
  const C = ds.current, P = ds.prior;
  const g = (per: typeof C, k: Parameters<typeof val>[1]) => val(per, k);
  const nim = (d: Derived) => div(d.nii * af, d.earningAssets);
  const cti = (d: Derived, per: typeof C) => div(g(per, 'opex'), d.totalOperatingIncome);
  const nonII = (d: Derived, per: typeof C) => div(g(per, 'nonInterestIncome'), d.totalOperatingIncome);
  const adr = (per: typeof C) => div(g(per, 'loans'), g(per, 'deposits'));
  const npl = (per: typeof C) => (g(per, 'npl') ? div(g(per, 'npl'), g(per, 'loans')) : null);
  const cov = (per: typeof C) => (g(per, 'npl') && g(per, 'loanLossReserve') ? div(g(per, 'loanLossReserve'), g(per, 'npl')) : null);
  const credit = (per: typeof C) => div(g(per, 'loanLossProvision') * af, g(per, 'loans'));
  const crar = (per: typeof C) => (g(per, 'rwa') && g(per, 'regulatoryCapital') ? div(g(per, 'regulatoryCapital'), g(per, 'rwa')) : g(per, 'crarReported') || null);
  const eqA = (d: Derived) => div(d.equity, d.totalAssets);
  const liq = (per: typeof C) => div(g(per, 'cash') + g(per, 'investments'), g(per, 'deposits'));
  const yieldOnEA = (per: typeof C, d: Derived) => div(g(per, 'interestIncome') * af, d.earningAssets);
  const costFunds = (per: typeof C, d: Derived) => div(g(per, 'interestExpense') * af, d.fundingLiabilities);

  return [
    R({ id: 'nim', category: 'Profitability', name: 'Net interest margin (NIM)', formula: 'Net interest income / (Loans + Investments)', unit: 'pct', current: nim(c), prior: nim(p), benchmark: '≥ 3% healthy, 2–3% watch', meaning: 'Core lending spread earned on earning assets.' }, higher(nim(c), 0.03, 0.02)),
    R({ id: 'yield', category: 'Profitability', name: 'Yield on earning assets', formula: 'Interest income / (Loans + Investments)', unit: 'pct', current: yieldOnEA(C, c), prior: yieldOnEA(P, p), benchmark: 'Compare with cost of funds', meaning: 'Average return earned on loans and investments.' }, 'Info'),
    R({ id: 'cof', category: 'Funding', name: 'Cost of funds', formula: 'Interest expense / (Deposits + Borrowings)', unit: 'pct', current: costFunds(C, c), prior: costFunds(P, p), benchmark: 'Lower is better', meaning: 'Average rate paid for deposits and borrowings.' }, 'Info'),
    R({ id: 'cti', category: 'Profitability', name: 'Cost-to-income ratio', formula: 'Operating expenses / Total operating income', unit: 'pct', current: cti(c, C), prior: cti(p, P), benchmark: '≤ 50% healthy, ≤ 65% watch', meaning: 'Share of income eaten by running costs.' }, lower(cti(c, C), 0.5, 0.65)),
    ...commonProfit(ds, c, p, af, 0.01, 0.005, 0.12, 0.07),
    R({ id: 'nonii', category: 'Profitability', name: 'Non-interest income share', formula: 'Non-interest income / Total operating income', unit: 'pct', current: nonII(c, C), prior: nonII(p, P), benchmark: 'Diversification indicator', meaning: 'How much income comes from fees, trade & investments rather than lending.' }, 'Info'),
    R({ id: 'npl', category: 'Asset quality', name: 'NPL ratio (classified loans)', formula: 'Non-performing loans / Total loans', unit: 'pct', current: npl(C), prior: npl(P), benchmark: '≤ 5% healthy, ≤ 10% watch', meaning: 'Share of the loan book that is in default.' }, lower(npl(C), 0.05, 0.1)),
    R({ id: 'cov', category: 'Asset quality', name: 'Provision coverage', formula: 'Loan loss provision held / NPL', unit: 'pct', current: cov(C), prior: cov(P), benchmark: '≥ 70% healthy', meaning: 'How much of bad loans is already provisioned.' }, higher(cov(C), 0.7, 0.4)),
    R({ id: 'credit', category: 'Asset quality', name: 'Credit cost', formula: 'Provision charge / Loans', unit: 'pct', current: credit(C), prior: credit(P), benchmark: '≤ 1% healthy, ≤ 2% watch', meaning: 'Annual cost of loan losses relative to the book.' }, lower(credit(C), 0.01, 0.02)),
    R({ id: 'crar', category: 'Capital', name: 'Capital adequacy (CRAR)', formula: 'Regulatory capital / Risk-weighted assets', unit: 'pct', current: crar(C), prior: crar(P), benchmark: '≥ 12.5% (Basel III min. + buffer)', meaning: 'Loss-absorbing capital relative to risk taken.' }, higher(crar(C), 0.125, 0.1)),
    R({ id: 'eqa', category: 'Capital', name: 'Equity-to-assets', formula: 'Equity / Total assets', unit: 'pct', current: eqA(c), prior: eqA(p), benchmark: '≥ 7% healthy', meaning: 'Simple leverage check not dependent on risk weights.' }, higher(eqA(c), 0.07, 0.05)),
    R({ id: 'adr', category: 'Funding', name: ds.islamic ? 'Investment-to-deposit ratio (IDR)' : 'Advance-to-deposit ratio (ADR)', formula: 'Loans & advances / Deposits', unit: 'pct', current: adr(C), prior: adr(P), benchmark: `≤ ${ds.islamic ? 92 : 87}% Bangladesh Bank ceiling`, meaning: 'How much of the deposit base is lent out. Above the ceiling breaches the regulatory limit.' }, lower(adr(C), ds.islamic ? 0.87 : 0.82, ds.islamic ? 0.92 : 0.87)),
    R({ id: 'liq', category: 'Liquidity', name: 'Liquid assets to deposits', formula: '(Cash + Investments) / Deposits', unit: 'pct', current: liq(C), prior: liq(P), benchmark: '≥ 25% healthy', meaning: 'Buffer of cash & securities against withdrawals.' }, higher(liq(C), 0.25, 0.18)),
    R({ id: 'depg', category: 'Growth', name: 'Deposit growth', formula: 'YoY change in deposits', unit: 'pct', current: growth(g(C, 'deposits'), g(P, 'deposits')), prior: null, benchmark: 'Steady positive', meaning: 'Franchise strength in gathering funds.' }, 'Info'),
    R({ id: 'loang', category: 'Growth', name: 'Loan growth', formula: 'YoY change in loans', unit: 'pct', current: growth(g(C, 'loans'), g(P, 'loans')), prior: null, benchmark: 'Too fast can hide risk', meaning: 'Expansion of the lending book.' }, 'Info'),
    R({ id: 'npg', category: 'Growth', name: 'Net profit growth', formula: 'YoY change in net profit', unit: 'pct', current: growth(c.netProfit, p.netProfit), prior: null, benchmark: 'Positive', meaning: 'Year-on-year change in bottom line.' }, growth(c.netProfit, p.netProfit) === null ? 'N/A' : higher(growth(c.netProfit, p.netProfit), 0.05, -0.1)),
  ];
};

const mfi: Builder = (ds, c, p, af) => {
  const C = ds.current, P = ds.prior;
  const g = (per: typeof C, k: Parameters<typeof val>[1]) => val(per, k);
  const py = (per: typeof C) => div(g(per, 'interestIncome') * af, g(per, 'loans'));
  const oss = (per: typeof C) => div(g(per, 'interestIncome') + g(per, 'nonInterestIncome') + g(per, 'otherIncome'), g(per, 'interestExpense') + g(per, 'loanLossProvision') + g(per, 'opex'));
  const par = (per: typeof C) => (g(per, 'npl') ? div(g(per, 'npl'), g(per, 'loans')) : null);
  const oer = (per: typeof C) => div(g(per, 'opex') * af, g(per, 'loans'));
  const cof = (per: typeof C, d: Derived) => div(g(per, 'interestExpense') * af, d.fundingLiabilities);
  const s2l = (per: typeof C) => div(g(per, 'deposits'), g(per, 'loans'));
  const eqA = (d: Derived) => div(d.equity, d.totalAssets);
  const dte = (d: Derived) => div(d.fundingLiabilities, d.equity);
  const llr = (per: typeof C) => div(g(per, 'loanLossReserve'), g(per, 'loans'));
  const riskCov = (per: typeof C) => (g(per, 'npl') ? div(g(per, 'loanLossReserve'), g(per, 'npl')) : null);

  return [
    R({ id: 'oss', category: 'Sustainability', name: 'Operational self-sufficiency (OSS)', formula: 'Operating income / (Financial cost + Provision + Opex)', unit: 'pct', current: oss(C), prior: oss(P), benchmark: '≥ 110% healthy, ≥ 100% break-even', meaning: 'Whether income covers all operating and financial costs.' }, higher(oss(C), 1.1, 1.0)),
    R({ id: 'py', category: 'Profitability', name: 'Portfolio yield', formula: 'Service charge income / Loans outstanding', unit: 'pct', current: py(C), prior: py(P), benchmark: 'Check against MRA service-charge cap', meaning: 'Effective return earned on the loan portfolio.' }, 'Info'),
    ...commonProfit(ds, c, p, af, 0.03, 0.01, 0.1, 0.05),
    R({ id: 'par', category: 'Asset quality', name: 'Portfolio at risk / overdue ratio', formula: 'Overdue loans / Loans outstanding', unit: 'pct', current: par(C), prior: par(P), benchmark: '≤ 5% healthy, ≤ 10% watch', meaning: 'Share of loans with missed repayments.' }, lower(par(C), 0.05, 0.1)),
    R({ id: 'llr', category: 'Asset quality', name: 'Loan loss reserve ratio', formula: 'Loan loss provision held / Loans', unit: 'pct', current: llr(C), prior: llr(P), benchmark: 'Should track PAR', meaning: 'Cushion set aside for expected losses.' }, 'Info'),
    R({ id: 'riskcov', category: 'Asset quality', name: 'Risk coverage', formula: 'Loan loss provision held / Overdue loans', unit: 'pct', current: riskCov(C), prior: riskCov(P), benchmark: '≥ 100% healthy', meaning: 'How much of overdue loans is already provisioned.' }, higher(riskCov(C), 1.0, 0.5)),
    R({ id: 'oer', category: 'Efficiency', name: 'Operating expense ratio', formula: 'Operating expenses / Loans outstanding', unit: 'pct', current: oer(C), prior: oer(P), benchmark: '≤ 15% healthy, ≤ 25% watch', meaning: 'Cost of delivering each taka of credit.' }, lower(oer(C), 0.15, 0.25)),
    R({ id: 'cof', category: 'Funding', name: 'Cost of funds', formula: 'Financial cost / (Savings + Borrowings)', unit: 'pct', current: cof(C, c), prior: cof(P, p), benchmark: 'Lower is better', meaning: 'Average rate paid on member savings and PKSF / bank loans.' }, 'Info'),
    R({ id: 's2l', category: 'Funding', name: 'Savings-to-loans', formula: "Members' savings / Loans outstanding", unit: 'pct', current: s2l(C), prior: s2l(P), benchmark: 'Check MRA savings rules', meaning: 'Share of the portfolio funded by member savings.' }, 'Info'),
    R({ id: 'eqa', category: 'Capital', name: 'Capital adequacy (equity / assets)', formula: 'Capital fund / Total assets', unit: 'pct', current: eqA(c), prior: eqA(p), benchmark: '≥ 15% healthy, ≥ 10% watch', meaning: 'Own funds cushioning depositors and lenders.' }, higher(eqA(c), 0.15, 0.1)),
    R({ id: 'dte', category: 'Solvency', name: 'Debt-to-equity', formula: '(Savings + Borrowings) / Capital fund', unit: 'x', current: dte(c), prior: dte(p), benchmark: '≤ 4x healthy, ≤ 6x watch', meaning: 'Leverage of the institution.' }, c.equity < 0 ? 'Risk' : lower(dte(c), 4, 6)),
    R({ id: 'loang', category: 'Growth', name: 'Portfolio growth', formula: 'YoY change in loans outstanding', unit: 'pct', current: growth(g(C, 'loans'), g(P, 'loans')), prior: null, benchmark: 'Rapid growth needs strong PAR control', meaning: 'Expansion of outreach.' }, 'Info'),
  ];
};

const BUILDERS: Record<EntityType, Builder> = { corporate, bank, mfi };

function dupontFor(ds: Dataset, d: Derived, af: number): DuPont {
  const rev = ds.entity === 'corporate' ? d.revenue : d.totalOperatingIncome + val(ds.current, 'interestExpense'); // gross income for FI
  const npm = div(d.netProfit, rev);
  const at = div(rev * af, d.totalAssets);
  const em = div(d.totalAssets, d.equity);
  const roe = npm !== null && at !== null && em !== null ? npm * at * em : null;
  return { npm, assetTurnover: at, equityMultiplier: em, roe };
}

function piotroski(ds: Dataset, c: Derived, p: Derived) {
  if (ds.entity !== 'corporate' || p.empty || !p.totalAssets) return undefined;
  const C = ds.current, P = ds.prior;
  const roaC = div(c.netProfit, c.totalAssets), roaP = div(p.netProfit, p.totalAssets);
  const levC = div(val(C, 'longTermDebt'), c.totalAssets), levP = div(val(P, 'longTermDebt'), p.totalAssets);
  const crC = div(c.tca, c.tcl), crP = div(p.tca, p.tcl);
  const gmC = div(c.grossProfit, c.revenue), gmP = div(p.grossProfit, p.revenue);
  const atC = div(c.revenue, c.totalAssets), atP = div(p.revenue, p.totalAssets);
  const shC = val(C, 'sharesOutstanding'), shP = val(P, 'sharesOutstanding');
  const cmp = (a: number | null, b: number | null, f: (x: number, y: number) => boolean) => (a === null || b === null ? null : f(a, b));
  const signals = [
    { name: 'Positive ROA', pass: roaC === null ? null : roaC > 0 },
    { name: 'Positive operating cash flow', pass: val(C, 'ocf') ? val(C, 'ocf') > 0 : null },
    { name: 'ROA improved', pass: cmp(roaC, roaP, (a, b) => a > b) },
    { name: 'Cash flow > net profit (accrual quality)', pass: val(C, 'ocf') ? val(C, 'ocf') > c.netProfit : null },
    { name: 'Long-term leverage fell', pass: cmp(levC, levP, (a, b) => a <= b) },
    { name: 'Current ratio improved', pass: cmp(crC, crP, (a, b) => a > b) },
    { name: 'No new shares issued', pass: shC && shP ? shC <= shP : null },
    { name: 'Gross margin improved', pass: cmp(gmC, gmP, (a, b) => a > b) },
    { name: 'Asset turnover improved', pass: cmp(atC, atP, (a, b) => a > b) },
  ];
  const tested = signals.filter((s) => s.pass !== null).length;
  const score = signals.filter((s) => s.pass === true).length;
  return { score, tested, signals };
}

export function analyze(ds: Dataset): Analysis {
  const cur = derive(ds.current, ds.entity);
  const pri = derive(ds.prior, ds.entity);
  const af = annualFactor(ds);
  const ratios = [...BUILDERS[ds.entity](ds, cur, pri, af), ...perShare(ds)];
  const pio = piotroski(ds, cur, pri);
  if (pio && pio.tested >= 5) {
    const scaled = (pio.score / pio.tested) * 9;
    ratios.push({
      id: 'piotroski', category: 'Distress', name: 'Piotroski F-score', formula: '9 yes/no tests on profitability, leverage & efficiency',
      unit: 'score', current: pio.score, prior: null, benchmark: `${pio.score}/${pio.tested} tests passed · 7–9 strong, 0–3 weak`,
      meaning: 'Year-over-year improvement checklist; uses both periods.',
      status: scaled >= 7 ? 'Healthy' : scaled >= 4 ? 'Watch' : 'Risk',
    });
  }
  const b = beneish(ds);
  if (b && !pri.empty) {
    ratios.push({
      id: 'beneish', category: 'Distress', name: 'Beneish M-score', formula: '8-variable earnings-manipulation model',
      unit: 'score', current: b.m, prior: null, benchmark: '< −2.22 unlikely · −2.22 to −1.78 grey · > −1.78 likely manipulation',
      meaning: 'Flags patterns typical of earnings manipulation (receivables, margins, accruals, leverage). A warning sign, not proof.',
      status: b.zone === 'likely' ? 'Risk' : b.zone === 'grey' ? 'Watch' : 'Healthy',
    });
  }
  const counts = { Healthy: 0, Watch: 0, Risk: 0 };
  let pts = 0, n = 0;
  for (const r of ratios) {
    if (r.status === 'Healthy' || r.status === 'Watch' || r.status === 'Risk') {
      counts[r.status]++;
      pts += r.status === 'Healthy' ? 1 : r.status === 'Watch' ? 0.5 : 0;
      n++;
    }
  }
  return {
    ratios,
    dupont: dupontFor(ds, cur, af),
    cur,
    pri,
    healthScore: n >= 3 ? Math.round((pts / n) * 100) : null,
    counts,
    piotroski: pio,
  };
}
