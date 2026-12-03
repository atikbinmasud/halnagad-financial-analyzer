import { Dataset, val, FieldKey, fieldLabel } from './fields';
import { derive } from './derive';
import { nfmt } from './format';

export interface Check {
  level: 'error' | 'warn' | 'info';
  title: string;
  detail: string;
}

const pct = (x: number) => `${nfmt.nf1.format(x * 100)}%`;

export function runChecks(ds: Dataset): Check[] {
  const out: Check[] = [];
  const c = derive(ds.current, ds.entity);
  const p = derive(ds.prior, ds.entity);
  const C = ds.current;

  const required: FieldKey[] =
    ds.entity === 'corporate'
      ? ['revenue', 'cogs', 'equity', 'cash', 'ocf']
      : ds.entity === 'bank'
        ? ['interestIncome', 'interestExpense', 'loans', 'deposits', 'equity', 'opex']
        : ['interestIncome', 'loans', 'deposits', 'equity', 'opex'];
  const missing = required.filter((k) => !val(C, k));
  if (missing.length) {
    out.push({
      level: missing.length > 2 ? 'error' : 'warn',
      title: `${missing.length} key line item(s) are empty`,
      detail: `Missing: ${missing.map((k) => fieldLabel(k, ds.entity)).join('; ')}. Ratios that need them will show “—”.`,
    });
  }
  if (!c.totalAssets) out.push({ level: 'error', title: 'Total assets is zero', detail: 'Balance sheet values were not found. Most ratios cannot be computed.' });

  // Balance sheet identity
  if (c.totalAssets && c.equity && (val(C, 'totalLiabilitiesR') || c.totalLiabilities)) {
    const gap = c.totalAssets - (c.totalLiabilities + c.equity);
    const rel = Math.abs(gap) / c.totalAssets;
    if (rel > 0.02) {
      out.push({
        level: rel > 0.1 ? 'warn' : 'info',
        title: `Balance sheet doesn't balance by ${pct(rel)}`,
        detail: `Total assets ${nfmt.nf0.format(c.totalAssets)} vs liabilities + equity ${nfmt.nf0.format(c.totalLiabilities + c.equity)}. Some liability lines (e.g. deferred tax, provisions, lease liabilities, non-controlling interest) may be missing. Ratios based on liabilities may be understated.`,
      });
    }
  }

  // Reported vs computed profit
  if (c.netProfitIsReported) {
    const comp = c.netProfitComputed;
    const rep = c.netProfit;
    const rel = Math.abs(comp - rep) / Math.max(1, Math.abs(rep));
    if (rel > 0.05) {
      out.push({
        level: 'info',
        title: `Calculated profit differs from reported by ${pct(rel)}`,
        detail: `From the line items: ${nfmt.nf0.format(comp)}; reported net profit: ${nfmt.nf0.format(rep)}. Ratios use the reported figure. Missing items are usually other income, WPPF, share of associates or deferred tax.`,
      });
    }
  }

  if (ds.entity === 'corporate') {
    if (val(C, 'cogs') > val(C, 'revenue') && val(C, 'revenue') > 0) out.push({ level: 'warn', title: 'Cost of sales exceeds revenue', detail: 'Gross loss, or one of the two values is in a different unit or period.' });
    if (val(C, 'totalCurrentAssetsR') && Math.abs(val(C, 'totalCurrentAssetsR') - (val(C, 'cash') + val(C, 'receivables') + val(C, 'inventory') + val(C, 'otherCurrentAssets'))) / val(C, 'totalCurrentAssetsR') > 0.02) {
      out.push({ level: 'info', title: 'Current-asset lines don’t add up to the reported total', detail: 'The reported total is used for ratios; “Other current assets” may need adjusting.' });
    }
  } else {
    if (val(C, 'loans') > c.totalAssets && c.totalAssets) out.push({ level: 'warn', title: 'Loans exceed total assets', detail: 'Check units; loans may be reported in a different scale.' });
    if (!val(C, 'npl')) out.push({ level: 'info', title: ds.entity === 'bank' ? 'Classified (NPL) loans not entered' : 'Overdue / PAR not entered', detail: 'Asset-quality ratios need this figure. It is usually in the notes (loan classification table) or in the annual report’s risk disclosures.' });
    if (ds.entity === 'bank' && !val(C, 'rwa')) out.push({ level: 'info', title: 'Capital adequacy inputs not entered', detail: 'Enter total regulatory capital and risk-weighted assets (Basel III / market discipline disclosure) to compute CRAR.' });
  }

  if (c.equity < 0) out.push({ level: 'warn', title: 'Negative equity', detail: 'Accumulated losses exceed capital: the entity is technically insolvent on book value.' });
  if (p.empty) out.push({ level: 'info', title: 'Prior period is empty', detail: 'Year-over-year changes, growth and Piotroski F-score need the comparative column.' });

  const yc = /(19|20)\d{2}/.exec(ds.current.label)?.[0];
  const yp = /(19|20)\d{2}/.exec(ds.prior.label)?.[0];
  if (yc && yp && Number(yc) < Number(yp)) out.push({ level: 'warn', title: 'Periods look reversed', detail: `“Current” is labelled ${ds.current.label} but “Prior” is ${ds.prior.label}. Use “Swap periods” if needed.` });

  if (ds.periodMonths !== 12) out.push({ level: 'info', title: `Interim period (${ds.periodMonths} months)`, detail: 'Return and turnover ratios are annualised. Margins are not.' });

  return out;
}
