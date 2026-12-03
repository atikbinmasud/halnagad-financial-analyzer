import { Parser } from 'htmlparser2';
import { Dataset, EntityType, FieldKey, emptyDataset, FIELD_MAP } from '../engine/fields';
import type { Match } from './mapper';

/** Map of XBRL concept local-names (IFRS & US-GAAP taxonomies) to Halnagad fields. */
type Spec = { f: FieldKey | 'tmpNCL'; mode: 'total' | 'part'; pr?: number; sign?: 'abs' | 'natural' };
const C: Record<string, Spec> = {};
const add = (names: string[], s: Spec) => names.forEach((n) => (C[n.toLowerCase()] = s));
add(['Revenue', 'Revenues', 'RevenueFromContractsWithCustomers', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'SalesRevenueNet'], { f: 'revenue', mode: 'total', sign: 'abs' });
add(['CostOfSales', 'CostOfRevenue', 'CostOfGoodsAndServicesSold', 'CostOfGoodsSold'], { f: 'cogs', mode: 'total', sign: 'abs' });
add(['SellingGeneralAndAdministrativeExpense', 'OperatingExpenses'], { f: 'opex', mode: 'total', sign: 'abs' });
add(['AdministrativeExpense', 'DistributionCosts', 'SellingExpense', 'ResearchAndDevelopmentExpense', 'GeneralAndAdministrativeExpense', 'SellingAndMarketingExpense'], { f: 'opex', mode: 'part', sign: 'abs' });
add(['DepreciationAndAmortisationExpense', 'DepreciationDepletionAndAmortization', 'AdjustmentsForDepreciationAndAmortisationExpense', 'DepreciationAmortisationAndImpairmentLossReversalOfImpairmentLossRecognisedInProfitOrLoss'], { f: 'da', mode: 'total', sign: 'abs' });
add(['FinanceCosts', 'InterestExpense', 'InterestExpenseDebt', 'InterestExpenseNonoperating'], { f: 'interestExpense', mode: 'total', sign: 'abs' });
add(['OtherIncome', 'FinanceIncome', 'OtherNonoperatingIncomeExpense', 'ShareOfProfitLossOfAssociatesAndJointVenturesAccountedForUsingEquityMethod', 'InvestmentIncomeInterest'], { f: 'otherIncome', mode: 'part', sign: 'natural' });
add(['OtherExpenseByFunction', 'OtherExpense'], { f: 'otherExpenses', mode: 'part', sign: 'natural' });
add(['IncomeTaxExpenseContinuingOperations', 'IncomeTaxExpenseBenefit'], { f: 'tax', mode: 'total', sign: 'natural' });
add(['ProfitLoss', 'NetIncomeLoss'], { f: 'netProfitReported', mode: 'total', pr: 10, sign: 'natural' });
add(['ProfitLossAttributableToOwnersOfParent', 'NetIncomeLossAvailableToCommonStockholdersBasic'], { f: 'netProfitReported', mode: 'total', pr: 8, sign: 'natural' });
add(['CashAndCashEquivalents', 'CashAndCashEquivalentsAtCarryingValue', 'Cash', 'CashAndBankBalancesAtCentralBanks'], { f: 'cash', mode: 'total', sign: 'abs' });
add(['CurrentTradeReceivables', 'AccountsReceivableNetCurrent', 'TradeReceivables'], { f: 'receivables', mode: 'total', pr: 10, sign: 'abs' });
add(['TradeAndOtherCurrentReceivables'], { f: 'receivables', mode: 'total', pr: 9, sign: 'abs' });
add(['Inventories', 'InventoryNet', 'CurrentInventories'], { f: 'inventory', mode: 'total', sign: 'abs' });
add(['CurrentAssets', 'AssetsCurrent'], { f: 'totalCurrentAssetsR', mode: 'total', sign: 'abs' });
add(['NoncurrentAssets', 'AssetsNoncurrent'], { f: 'nonCurrentAssets', mode: 'total', sign: 'abs' });
add(['Assets'], { f: 'totalAssetsR', mode: 'total', sign: 'abs' });
add(['TradeAndOtherCurrentPayablesToTradeSuppliers', 'AccountsPayableCurrent', 'CurrentTradePayables'], { f: 'payables', mode: 'total', pr: 10, sign: 'abs' });
add(['TradeAndOtherCurrentPayables'], { f: 'payables', mode: 'total', pr: 9, sign: 'abs' });
add(['ShorttermBorrowings', 'ShortTermBorrowings', 'CurrentPortionOfLongtermBorrowings', 'CurrentLeaseLiabilities', 'LongTermDebtCurrent', 'OperatingLeaseLiabilityCurrent'], { f: 'shortTermDebt', mode: 'part', sign: 'abs' });
add(['CurrentBorrowingsAndCurrentPortionOfNoncurrentBorrowings', 'DebtCurrent'], { f: 'shortTermDebt', mode: 'total', sign: 'abs' });
add(['LongtermBorrowings', 'NoncurrentPortionOfNoncurrentBorrowings', 'NoncurrentLeaseLiabilities', 'LongTermDebtNoncurrent', 'OperatingLeaseLiabilityNoncurrent'], { f: 'longTermDebt', mode: 'part', sign: 'abs' });
add(['CurrentLiabilities', 'LiabilitiesCurrent'], { f: 'totalCurrentLiabilitiesR', mode: 'total', sign: 'abs' });
add(['NoncurrentLiabilities', 'LiabilitiesNoncurrent'], { f: 'tmpNCL', mode: 'total', sign: 'abs' });
add(['Liabilities'], { f: 'totalLiabilitiesR', mode: 'total', sign: 'abs' });
add(['Equity', 'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest'], { f: 'equity', mode: 'total', pr: 10, sign: 'natural' });
add(['EquityAttributableToOwnersOfParent', 'StockholdersEquity'], { f: 'equity', mode: 'total', pr: 9, sign: 'natural' });
add(['RetainedEarnings', 'RetainedEarningsAccumulatedDeficit'], { f: 'retainedEarnings', mode: 'total', sign: 'natural' });
add(['CashFlowsFromUsedInOperatingActivities', 'NetCashProvidedByUsedInOperatingActivities'], { f: 'ocf', mode: 'total', sign: 'natural' });
add(['PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities', 'PurchaseOfIntangibleAssetsClassifiedAsInvestingActivities', 'PaymentsToAcquirePropertyPlantAndEquipment', 'PaymentsToAcquireIntangibleAssets'], { f: 'capex', mode: 'part', sign: 'abs' });
add(['RevenueFromInterest', 'InterestRevenueCalculatedUsingEffectiveInterestMethod', 'InterestAndDividendIncomeOperating', 'InterestIncome', 'InterestAndSimilarIncome'], { f: 'interestIncome', mode: 'total', sign: 'abs' });
add(['FeeAndCommissionIncome', 'NoninterestIncome'], { f: 'nonInterestIncome', mode: 'part', sign: 'natural' });
add(['ProvisionForLoanLeaseAndOtherLosses', 'ImpairmentLossImpairmentGainAndReversalOfImpairmentLossDeterminedInAccordanceWithIFRS9', 'ProvisionForLoanAndLeaseLosses'], { f: 'loanLossProvision', mode: 'total', sign: 'natural' });
add(['LoansAndAdvancesToCustomers', 'LoansAndLeasesReceivableNetReportedAmount', 'LoansAndAdvances'], { f: 'loans', mode: 'total', sign: 'abs' });
add(['DepositsFromCustomers', 'Deposits'], { f: 'deposits', mode: 'total', sign: 'abs' });
add(['WeightedAverageShares', 'WeightedAverageNumberOfSharesOutstandingBasic', 'NumberOfSharesOutstanding', 'EntityCommonStockSharesOutstanding'], { f: 'sharesOutstanding', mode: 'total', sign: 'abs' });

interface Ctx { start?: string; end?: string; instant?: string; dims: boolean }
interface Fact { name: string; ctx: string; v: number }

function parseIxNumber(text: string, format: string | undefined): number | null {
  let t = text.trim();
  if (!t || /^[-–—]$/.test(t)) return 0;
  const fmt = (format || '').toLowerCase();
  if (/zerodash|fixed-zero/.test(fmt)) return 0;
  if (/comma-?decimal|numcommadecimal|num-comma-decimal/.test(fmt)) t = t.replace(/[.\s ]/g, '').replace(',', '.');
  else t = t.replace(/[,\s ]/g, '');
  const n = Number(t.replace(/[()]/g, ''));
  return isFinite(n) ? n : null;
}

export function looksLikeXbrl(head: string): 'xbrl' | 'ixbrl' | null {
  if (/<ix:non(fraction|numeric)/i.test(head) || /xmlns:ix=/i.test(head)) return 'ixbrl';
  if (/<(xbrli:)?xbrl[\s>]/i.test(head) || /xmlns:xbrli=/i.test(head)) return 'xbrl';
  return null;
}

export function readXbrl(src: string, inline: boolean): { facts: Fact[]; contexts: Map<string, Ctx> } {
  const contexts = new Map<string, Ctx>();
  const facts: Fact[] = [];
  let curCtx: { id: string; c: Ctx } | null = null;
  let periodTag = '';
  let textBuf = '';
  const stack: { tag: string; attrs: Record<string, string>; text: string; fact: boolean }[] = [];
  const local = (n: string) => n.split(':').pop()!.toLowerCase();

  const p = new Parser(
    {
      onopentag(name, attrs) {
        const ln = local(name);
        if (ln === 'context' && attrs.id) { curCtx = { id: attrs.id, c: { dims: false } }; }
        else if (curCtx && (ln === 'startdate' || ln === 'enddate' || ln === 'instant')) { periodTag = ln; textBuf = ''; }
        else if (curCtx && (ln === 'segment' || ln === 'scenario' || ln === 'explicitmember' || ln === 'typedmember')) curCtx.c.dims = true;
        const isFact = inline ? /^ix:nonfraction$/i.test(name) : !!(attrs.contextref || attrs.contextRef) && !/^(xbrli|link|xlink)/i.test(name);
        stack.push({ tag: name, attrs, text: '', fact: isFact });
      },
      ontext(t) {
        if (periodTag) textBuf += t;
        for (const s of stack) if (s.fact) s.text += t;
      },
      onclosetag(name) {
        const ln = local(name);
        if (curCtx && periodTag && ln === periodTag) {
          const v = textBuf.trim().slice(0, 10);
          if (ln === 'startdate') curCtx.c.start = v; else if (ln === 'enddate') curCtx.c.end = v; else curCtx.c.instant = v;
          periodTag = '';
        }
        if (ln === 'context' && curCtx) { contexts.set(curCtx.id, curCtx.c); curCtx = null; }
        const top = stack.pop();
        if (top && top.fact) {
          const a = top.attrs;
          const conceptName = inline ? a.name : top.tag;
          const ctx = a.contextref || a.contextRef;
          if (!conceptName || !ctx) return;
          if (a['xsi:nil'] === 'true') return;
          let v = parseIxNumber(top.text, a.format);
          if (v === null) return;
          if (inline) {
            const scale = Number(a.scale || 0);
            if (scale) v = v * Math.pow(10, scale);
            if (a.sign === '-') v = -v;
          }
          facts.push({ name: conceptName.split(':').pop()!, ctx, v });
        }
      },
    },
    { xmlMode: true, decodeEntities: true, lowerCaseAttributeNames: false },
  );
  p.write(src);
  p.end();
  return { facts, contexts };
}

const dayMs = 86400000;
export function xbrlToDataset(facts: Fact[], contexts: Map<string, Ctx>, entityOverride?: EntityType): { dataset: Dataset; matches: Match[]; mapped: number } {
  const usable = facts.filter((f) => { const c = contexts.get(f.ctx); return c && !c.dims && C[f.name.toLowerCase()]; });
  const dateOf = (c: Ctx) => c.instant || c.end || '';
  const dates = [...new Set(usable.map((f) => dateOf(contexts.get(f.ctx)!)).filter(Boolean))].sort().reverse();
  const curDate = dates[0];
  const priorDate = dates.find((d) => curDate && Date.parse(curDate) - Date.parse(d) > 180 * dayMs);
  const has = (k: string) => usable.some((f) => C[f.name.toLowerCase()].f === k);
  const entity: EntityType = entityOverride ?? (has('deposits') && has('loans') ? 'bank' : 'corporate');
  const ds = emptyDataset(entity);
  ds.unit = '1';
  ds.current.label = curDate ? curDate.slice(0, 4) : 'Current';
  ds.prior.label = priorDate ? priorDate.slice(0, 4) : 'Prior';

  const pick = (date: string | undefined) => {
    const totals = new Map<string, { v: number; pr: number; name: string; dur: number }>();
    const parts = new Map<string, Map<string, number>>();
    if (!date) return { totals, parts };
    for (const f of usable) {
      const c = contexts.get(f.ctx)!;
      if (dateOf(c) !== date) continue;
      const s = C[f.name.toLowerCase()];
      const dur = c.start && c.end ? (Date.parse(c.end) - Date.parse(c.start)) / dayMs : 0;
      const v = s.sign === 'abs' ? Math.abs(f.v) : f.v;
      if (s.mode === 'total') {
        const old = totals.get(s.f);
        const pr = (s.pr ?? 10) + dur / 1000;
        if (!old || pr > old.pr) totals.set(s.f, { v, pr, name: f.name, dur });
      } else {
        const m = parts.get(s.f) || new Map<string, number>();
        if (!m.has(f.name)) m.set(f.name, v);
        parts.set(s.f, m);
      }
    }
    return { totals, parts };
  };
  const cur = pick(curDate);
  const pri = pick(priorDate);
  const keys = new Set([...cur.totals.keys(), ...cur.parts.keys()]);
  const matches: Match[] = [];
  const resolve = (x: ReturnType<typeof pick>, k: string) => {
    const t = x.totals.get(k);
    if (t) return { v: t.v, label: t.name };
    const p = x.parts.get(k);
    if (p) return { v: [...p.values()].reduce((a, b) => a + b, 0), label: [...p.keys()].join(' + ') };
    return null;
  };
  const vals: Record<string, [number, number, string]> = {};
  for (const k of keys) {
    const c = resolve(cur, k);
    if (!c) continue;
    const p = resolve(pri, k);
    vals[k] = [c.v, p ? p.v : 0, c.label];
  }
  if (vals.tmpNCL && vals.longTermDebt) vals.otherNonCurrentLiabilities = [vals.tmpNCL[0] - vals.longTermDebt[0], vals.tmpNCL[1] - vals.longTermDebt[1], 'NoncurrentLiabilities − borrowings'];
  if (!vals.totalLiabilitiesR && vals.tmpNCL && vals.totalCurrentLiabilitiesR) vals.totalLiabilitiesR = [vals.tmpNCL[0] + vals.totalCurrentLiabilitiesR[0], vals.tmpNCL[1] + vals.totalCurrentLiabilitiesR[1], 'Current + non-current liabilities'];
  if (vals.totalCurrentAssetsR && (vals.cash || vals.receivables || vals.inventory)) {
    const g = (k: string, i: 0 | 1) => (vals[k] ? vals[k][i] : 0);
    const oc = [0, 1].map((i) => g('totalCurrentAssetsR', i as 0 | 1) - g('cash', i as 0 | 1) - g('receivables', i as 0 | 1) - g('inventory', i as 0 | 1));
    if (oc[0] >= 0) vals.otherCurrentAssets = [oc[0], Math.max(0, oc[1]), 'CurrentAssets − cash − receivables − inventories'];
  }
  if (vals.totalCurrentLiabilitiesR) {
    const g = (k: string, i: 0 | 1) => (vals[k] ? vals[k][i] : 0);
    const oc = [0, 1].map((i) => g('totalCurrentLiabilitiesR', i as 0 | 1) - g('payables', i as 0 | 1) - g('shortTermDebt', i as 0 | 1));
    if (oc[0] >= 0) vals.otherCurrentLiabilities = [oc[0], Math.max(0, oc[1]), 'CurrentLiabilities − payables − borrowings'];
  }
  for (const [k, [c, p, label]] of Object.entries(vals)) {
    if (!(k in FIELD_MAP)) continue;
    const fk = k as FieldKey;
    if (!FIELD_MAP[fk].entities.includes(entity)) continue;
    ds.current.v[fk] = c;
    ds.prior.v[fk] = p;
    ds.sources![fk] = { text: label, how: 'xbrl' };
    matches.push({ field: fk, cur: c, pri: p, how: 'xbrl', label });
  }
  return { dataset: ds, matches, mapped: matches.length };
}
