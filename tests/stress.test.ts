import { describe, expect, it } from 'vitest';
import { SAMPLES } from '../src/engine/samples';
import { derive } from '../src/engine/derive';
import { analyze } from '../src/engine/ratios';
import { val, type Dataset } from '../src/engine/fields';
import { applyStress, breakPoints, emergencyBorrowing, SCENARIOS, SHOCKS, type Severity } from '../src/engine/stress';

const [co, bank, mfi] = SAMPLES;
const gap = (ds: Dataset) => { const d = derive(ds.current, ds.entity); return d.totalAssets - d.totalLiabilities - d.equity; };
/** the same company with reported totals and profit filled in, which override the line items */
const reported = (ds: Dataset): Dataset => {
  const d = derive(ds.current, ds.entity);
  const v = { ...ds.current.v, totalAssetsR: d.totalAssets, totalLiabilitiesR: d.totalLiabilities, netProfitReported: d.netProfit * 1.02 };
  if (ds.entity === 'corporate') Object.assign(v, { totalCurrentAssetsR: d.tca, totalCurrentLiabilitiesR: d.tcl });
  return { ...ds, current: { ...ds.current, v } };
};

describe('stress test', () => {
  it('changes nothing without a shock, and never edits the input', () => {
    for (const ds of SAMPLES) {
      const before = JSON.stringify(ds);
      expect(applyStress(ds, {})).toBe(ds);
      expect(applyStress(ds, { provisionRate: 80 })).toBe(ds);
      applyStress(ds, SCENARIOS[ds.entity].severe);
      expect(JSON.stringify(ds)).toBe(before);
    }
  });

  it('keeps the balance sheet balanced for every shock, with and without reported totals', () => {
    for (const s of SAMPLES) for (const ds of [s, reported(s)]) {
      const cases = [...SHOCKS[ds.entity].map((d) => ({ [d.key]: d.max })), ...(['mild', 'moderate', 'severe'] as Severity[]).map((k) => SCENARIOS[ds.entity][k])];
      for (const c of cases) expect(gap(applyStress(ds, c)), JSON.stringify(c)).toBeCloseTo(gap(ds), 4);
    }
  });

  it('works out a sales fall by hand', () => {
    // 10% off 46,805 sales and 25,902 cost of sales = 2,090.3 less profit before tax; tax falls at the effective rate
    const pbt = 46805 - 25902 - 11204 + 420 - 455 - 1485;
    const r = derive(applyStress(co, { sales: 10 }).current, 'corporate');
    expect(r.pbt).toBeCloseTo(pbt - 2090.3, 4);
    expect(r.netProfit).toBeCloseTo((pbt - 2090.3) * (1 - 1983 / pbt), 4);
  });

  it('works out bad loans by hand', () => {
    const r = applyStress(bank, { badLoans: 2, provisionRate: 50 });
    expect(val(r.current, 'npl')).toBeCloseTo(2470 + 588, 6);
    expect(val(r.current, 'loanLossReserve')).toBeCloseTo(1610 + 294, 6);
    expect(analyze(r).ratios.find((x) => x.id === 'crar')!.current!).toBeLessThan(3900 / 29800);
  });

  it('scales rate shocks to the length of an interim period', () => {
    const full = val(applyStress(co, { rate: 2 }).current, 'interestExpense') - 1485;
    const half = val(applyStress({ ...co, periodMonths: 6 }, { rate: 2 }).current, 'interestExpense') - 1485;
    expect(full).toBeCloseTo(306, 6);
    expect(half).toBeCloseTo(153, 6);
  });

  it('pays withdrawals from cash, then investments, then borrowing', () => {
    const small = applyStress(bank, { withdrawal: 5 });
    expect(val(small.current, 'cash')).toBeCloseTo(2650 - 1655, 6);
    const big = applyStress(bank, { withdrawal: 40 });
    expect(val(big.current, 'cash')).toBe(0);
    expect(val(big.current, 'investments')).toBe(0);
    expect(emergencyBorrowing(bank, big)).toBeCloseTo(13240 - 2650 - 7800, 6);
  });

  it('gets no better as the scenario gets worse', () => {
    for (const ds of SAMPLES) {
      const np = [ds, ...(['mild', 'moderate', 'severe'] as Severity[]).map((k) => applyStress(ds, SCENARIOS[ds.entity][k]))].map((d) => derive(d.current, d.entity).netProfit);
      for (let i = 1; i < np.length; i++) expect(np[i]).toBeLessThan(np[i - 1]);
    }
  });

  it('finds breaking points that sit exactly on the limit', () => {
    const sales = breakPoints(co).find((b) => b.shock.key === 'sales')!;
    expect(sales.state).toBe('at');
    expect(derive(applyStress(co, { sales: sales.value! - 0.01 }).current, 'corporate').netProfit).toBeGreaterThan(0);
    expect(derive(applyStress(co, { sales: sales.value! + 0.01 }).current, 'corporate').netProfit).toBeLessThan(0);
    const crar = breakPoints(bank).find((b) => b.limit === 'crar' && b.shock.key === 'badLoans')!;
    const c = applyStress(bank, { badLoans: crar.value! }).current;
    expect(val(c, 'regulatoryCapital') / val(c, 'rwa')).toBeCloseTo(0.1, 5);
    expect(breakPoints(mfi).every((b) => b.limit === 'oss')).toBe(true);
  });

  it('says so when a limit is already breached or data is missing', () => {
    const loss = { ...co, current: { ...co.current, v: { ...co.current.v, opex: 40000 } } };
    expect(breakPoints(loss).every((b) => b.state === 'already')).toBe(true);
    const noCapital = { ...bank, current: { ...bank.current, v: { ...bank.current.v, rwa: undefined, regulatoryCapital: undefined } } };
    expect(breakPoints(noCapital).some((b) => b.limit === 'crar')).toBe(false);
  });
});
