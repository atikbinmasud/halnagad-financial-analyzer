import { describe, expect, test } from 'vitest';
import { SAMPLES } from '../src/engine/samples';
import { analyze } from '../src/engine/ratios';
import { runChecks } from '../src/engine/checks';
import { derive } from '../src/engine/derive';
import { emptyDataset } from '../src/engine/fields';
import { buildSummary } from '../src/engine/summary';

const r = (a: ReturnType<typeof analyze>, id: string) => a.ratios.find((x) => x.id === id)!;

describe('ratio engine', () => {
  test.each(SAMPLES.map((s) => [s.entity, s] as const))('%s sample: balance sheet balances, no errors', (_e, ds) => {
    const d = derive(ds.current, ds.entity);
    expect(Math.abs(d.totalAssets - d.totalLiabilities - d.equity)).toBeLessThan(1);
    const a = analyze(ds);
    expect(a.healthScore).not.toBeNull();
    expect(runChecks(ds).filter((c) => c.level === 'error')).toEqual([]);
    expect(buildSummary(ds, a, []).length).toBeGreaterThan(3);
  });
  test('corporate formulas', () => {
    const ds = SAMPLES[0];
    const a = analyze(ds);
    const c = ds.current.v as Record<string, number>;
    const np = c.revenue - c.cogs - c.opex + c.otherIncome - c.otherExpenses - c.interestExpense - c.tax;
    expect(a.cur.netProfit).toBeCloseTo(np, 6);
    expect(r(a, 'gm').current).toBeCloseTo((c.revenue - c.cogs) / c.revenue, 10);
    expect(r(a, 'cr').current).toBeCloseTo((c.cash + c.receivables + c.inventory + c.otherCurrentAssets) / (c.payables + c.shortTermDebt + c.otherCurrentLiabilities), 10);
    expect(a.dupont.roe).toBeCloseTo(np / c.equity, 10); // DuPont identity
    expect(r(a, 'eps').current).toBeCloseTo((np * 1e6) / c.sharesOutstanding, 6);
    expect(r(a, 'altman').current).not.toBeNull();
    expect(a.piotroski?.tested).toBe(9);
  });
  test('bank & MFI formulas', () => {
    const b = analyze(SAMPLES[1]);
    const v = SAMPLES[1].current.v as Record<string, number>;
    expect(r(b, 'nim').current).toBeCloseTo((v.interestIncome - v.interestExpense) / (v.loans + v.investments), 10);
    expect(r(b, 'npl').current).toBeCloseTo(v.npl / v.loans, 10);
    expect(r(b, 'crar').current).toBeCloseTo(v.regulatoryCapital / v.rwa, 10);
    expect(r(b, 'adr').current).toBeCloseTo(v.loans / v.deposits, 10);
    const m = analyze(SAMPLES[2]);
    const w = SAMPLES[2].current.v as Record<string, number>;
    expect(r(m, 'oss').current).toBeCloseTo((w.interestIncome + w.nonInterestIncome) / (w.interestExpense + w.loanLossProvision + w.opex), 10);
  });
  test('empty dataset never throws and returns N/A', () => {
    for (const e of ['corporate', 'bank', 'mfi'] as const) {
      const a = analyze(emptyDataset(e));
      expect(a.ratios.every((x) => x.current === null || isFinite(x.current))).toBe(true);
      expect(runChecks(emptyDataset(e)).some((c) => c.level === 'error')).toBe(true);
    }
  });
  test('interim period annualises turnover but not margins', () => {
    const ds = structuredClone(SAMPLES[0]);
    const full = analyze(ds);
    ds.periodMonths = 6;
    const half = analyze(ds);
    expect(r(half, 'at').current!).toBeCloseTo(r(full, 'at').current! * 2, 10);
    expect(r(half, 'gm').current).toBeCloseTo(r(full, 'gm').current!, 10);
  });
  test('checks flag an unbalanced balance sheet and reversed periods', () => {
    const ds = structuredClone(SAMPLES[0]);
    ds.current.v.totalAssetsR = 90000;
    ds.current.label = 'FY 2023'; ds.prior.label = 'FY 2024';
    const titles = runChecks(ds).map((c) => c.title).join(' | ');
    expect(titles).toMatch(/doesn't balance/);
    expect(titles).toMatch(/reversed/);
  });
});
