import { describe, expect, test } from 'vitest';
import { imp } from './helpers';
import { SAMPLES } from '../src/engine/samples';
import { analyze } from '../src/engine/ratios';
import { beneish, camels, mraChecks } from '../src/engine/risk';
import { applyBenchmarks, peerBenchmarks, peerStats, sectorBenchmarks } from '../src/engine/benchmarks';
import { dcf, defaultDcf, justifiedPB, pbValue } from '../src/engine/valuation';
import { mergeDatasets, trendSeries } from '../src/engine/trends';

const CR = 1e7;

describe('notes tables (banks)', () => {
  test('NPL from classification table, provisions held, Tier 1 + Tier 2, RWA and CRAR %', async () => {
    const o = await imp('padma_bank_annual_report.pdf');
    const v = o.result.dataset.current.v;
    expect(v.npl).toBe((420 + 310 + 1740) * CR);
    expect(v.loanLossReserve).toBe((1350 + 260) * CR);
    expect(v.regulatoryCapital).toBe(3900 * CR);
    expect(v.rwa).toBe(29800 * CR);
    expect(v.crarReported).toBeCloseTo(0.1309, 6);
    expect(o.result.dataset.prior.v.npl).toBe((380 + 260 + 1400) * CR);
    expect(o.result.dataset.company).toBe('PADMA COMMERCIAL BANK PLC');
    const a = analyze(o.result.dataset);
    expect(a.ratios.find((r) => r.id === 'npl')!.current).toBeCloseTo(2470 / 29400, 8);
  });
});

describe('multi-year', () => {
  test('a 4-column statement (oldest first, FY labels) becomes 4 years', async () => {
    const o = await imp('karnaphuli_4yr.xlsx');
    const ds = o.result.dataset;
    expect([ds.current.label, ds.prior.label, ...(ds.history || []).map((h) => h.label)]).toEqual(['FY2025', 'FY2024', 'FY2023', 'FY2022']);
    expect(ds.current.v.revenue).toBe(5600);
    expect(ds.company).toBe('Karnaphuli Foods PLC');
    expect(ds.unit).toBe('million');
    expect(ds.history![1].v.revenue).toBe(3800);
    expect(ds.history![1].v.equity).toBe(2300);
    const t = trendSeries(ds);
    expect(t.length).toBe(4);
    expect(t[0].analysis.ratios.find((r) => r.id === 'revg')!.current).toBeCloseTo(5600 / 4900 - 1, 8);
  });
  test('two annual reports merge into one 4-year history (newer report wins on overlaps)', async () => {
    const a = await imp('rupali_annual_report.pdf');
    const b = await imp('rupali_annual_report_2023.pdf');
    const { ds, years } = mergeDatasets([b.result.dataset, a.result.dataset]);
    expect(years.map((y) => y.slice(-4))).toEqual(['2025', '2024', '2023', '2022']);
    expect(ds.current.v.revenue).toBe(12480e6);
    expect(ds.history![0].v.revenue).toBeCloseTo(10950e6 * 0.8, 0);
  });
});

describe('risk models', () => {
  test('Beneish M-score is computed and clean sample is not flagged', () => {
    const b = beneish(SAMPLES[0])!;
    expect(b).not.toBeNull();
    expect(b.vars).toHaveLength(8);
    expect(b.m).toBeLessThan(-1.78);
  });
  test('Beneish flags receivables ballooning while cash lags profit', () => {
    const ds = structuredClone(SAMPLES[0]);
    ds.current.v.receivables = 22000; // receivables x3.6
    ds.current.v.ocf = 800; // profit not backed by cash
    expect(beneish(ds)!.zone).toBe('likely');
    expect(analyze(ds).ratios.find((r) => r.id === 'beneish')!.status).toBe('Risk');
  });
  test('CAMELS-style rating for the sample bank', () => {
    const c = camels(SAMPLES[1])!;
    expect(c.components.find((x) => x.key === 'C')!.rating).toBe(2); // CRAR 13.1%
    expect(c.components.find((x) => x.key === 'A')!.rating).toBe(3); // NPL 8.4%
    expect(c.components.find((x) => x.key === 'S')!.rating).toBeNull();
    expect(c.composite).toBeGreaterThanOrEqual(2);
  });
  test('MRA checks: 24% service-charge cap and 10% liquidity reserve', () => {
    const m = mraChecks(SAMPLES[2])!;
    expect(m.find((x) => x.name.includes('24%'))!.status).toBe('pass'); // 22.2% yield
    expect(m.find((x) => x.name.includes('Liquidity'))!.status).toBe('pass');
    const ds = structuredClone(SAMPLES[2]);
    ds.current.v.interestIncome = 5000;
    expect(mraChecks(ds)!.find((x) => x.name.includes('24%'))!.status).toBe('fail');
  });
});

describe('benchmarks', () => {
  test('sector thresholds re-rate a textile company', () => {
    const ds = structuredClone(SAMPLES[0]);
    ds.current.v.cogs = ds.current.v.revenue! * 0.82; // 18% gross margin
    const general = analyze(ds);
    const textile = applyBenchmarks(general, sectorBenchmarks('Textile'));
    expect(general.ratios.find((r) => r.id === 'gm')!.status).toBe('Watch'); // general: ≥30% healthy, ≥15% watch
    expect(textile.ratios.find((r) => r.id === 'gm')!.status).toBe('Healthy'); // textile: ≥15% healthy
    expect(textile.ratios.find((r) => r.id === 'gm')!.benchmark).toMatch(/Textile/);
  });
  test('peer medians need 3+ peers and rate against the median', () => {
    const peers = [0.9, 1.0, 1.1, 1.2].map((k) => { const d = structuredClone(SAMPLES[0]); d.current.v.revenue! *= k; return analyze(d); });
    const stats = peerStats(peers);
    expect(stats.gm.n).toBe(4);
    const set = peerBenchmarks(stats, (_id, v) => v.toFixed(3));
    const rated = applyBenchmarks(analyze(SAMPLES[0]), set);
    expect(rated.ratios.find((r) => r.id === 'gm')!.benchmark).toMatch(/Peer median/);
  });
});

describe('valuation', () => {
  test('DCF math and guards', () => {
    const i = { ...defaultDcf(SAMPLES[0]), baseCashFlow: 100, growth: 0.1, terminalGrowth: 0.04, costOfEquity: 0.14, years: 5, shares: 1e6, price: 0 };
    const r = dcf({ ...SAMPLES[0], unit: '1' }, i);
    let pv = 0, cf = 100;
    for (let y = 1; y <= 5; y++) { cf *= 1.1; pv += cf / 1.14 ** y; }
    const tv = (cf * 1.04) / 0.1;
    expect(r.equityValue).toBeCloseTo(pv + tv / 1.14 ** 5, 8);
    expect(dcf(SAMPLES[0], { ...i, costOfEquity: 0.03 }).error).toBeTruthy();
    expect(dcf(SAMPLES[0], { ...i, baseCashFlow: -5 }).error).toBeTruthy();
  });
  test('justified P/B for banks', () => {
    expect(justifiedPB(0.15, 0.13, 0.05)).toBeCloseTo(1.25, 10);
    const v = pbValue(SAMPLES[1], 0.14, 0.05);
    expect(v.navps).toBeCloseTo((3050 * 1e7) / 1_150_000_000, 6);
    expect(v.perShare).toBeCloseTo(v.pb! * v.navps!, 8);
  });
});
