// Beneish M-score (corporate), CAMELS-style rating (banks), MRA compliance checks (MFIs).
import { Dataset, val } from './fields';
import { derive } from './derive';

const div = (a: number, b: number) => (b === 0 || !isFinite(a) || !isFinite(b) ? null : a / b);

/* ------------------------------ Beneish ------------------------------ */
export interface Beneish {
  m: number;
  zone: 'unlikely' | 'grey' | 'likely';
  vars: { key: string; name: string; value: number; meaning: string }[];
  approximations: string[];
}

/** 8-variable Beneish (1999): M = −4.84 + .920 DSRI + .528 GMI + .404 AQI + .892 SGI + .115 DEPI − .172 SGAI + 4.679 TATA − .327 LVGI */
export function beneish(ds: Dataset): Beneish | null {
  if (ds.entity !== 'corporate') return null;
  const C = ds.current, P = ds.prior;
  const c = derive(C, 'corporate'), p = derive(P, 'corporate');
  if (!c.revenue || !p.revenue || !c.totalAssets || !p.totalAssets) return null;
  const approx: string[] = [];
  const ppe = (per: typeof C) => val(per, 'ppe') || val(per, 'nonCurrentAssets');
  if (!val(C, 'ppe') || !val(P, 'ppe')) approx.push('PP&E not entered; total non-current assets used instead (affects AQI and DEPI).');
  const dsri = div(div(val(C, 'receivables'), c.revenue) ?? 0, div(val(P, 'receivables'), p.revenue) ?? 0);
  const gmC = div(c.grossProfit, c.revenue), gmP = div(p.grossProfit, p.revenue);
  const gmi = gmC && gmP ? gmP / gmC : null;
  const aq = (d: typeof c, per: typeof C) => 1 - (d.tca + ppe(per)) / d.totalAssets;
  const aqi = div(aq(c, C), aq(p, P));
  const sgi = div(c.revenue, p.revenue);
  const dep = (per: typeof C) => div(val(per, 'da'), val(per, 'da') + ppe(per));
  let depi = (() => { const a = dep(P), b = dep(C); return a !== null && b ? a / b : null; })();
  if (depi === null) { depi = 1; approx.push('Depreciation not entered; DEPI set to neutral 1.0.'); }
  const sgai = div(div(val(C, 'opex'), c.revenue) ?? 0, div(val(P, 'opex'), p.revenue) ?? 0);
  const lev = (d: typeof c, per: typeof C) => (d.tcl + val(per, 'longTermDebt')) / d.totalAssets;
  const lvgi = div(lev(c, C), lev(p, P));
  if (!val(C, 'ocf')) approx.push('Operating cash flow missing; accruals (TATA) cannot be measured reliably.');
  const tata = (c.netProfit - val(C, 'ocf')) / c.totalAssets;
  const v = { dsri: dsri ?? 1, gmi: gmi ?? 1, aqi: aqi ?? 1, sgi: sgi ?? 1, depi, sgai: sgai ?? 1, tata, lvgi: lvgi ?? 1 };
  if (dsri === null) approx.push('Receivables missing; DSRI set to 1.0.');
  const m = -4.84 + 0.92 * v.dsri + 0.528 * v.gmi + 0.404 * v.aqi + 0.892 * v.sgi + 0.115 * v.depi - 0.172 * v.sgai + 4.679 * v.tata - 0.327 * v.lvgi;
  return {
    m,
    zone: m > -1.78 ? 'likely' : m > -2.22 ? 'grey' : 'unlikely',
    approximations: approx,
    vars: [
      { key: 'DSRI', name: 'Days sales in receivables index', value: v.dsri, meaning: '> 1 means receivables grew faster than sales.' },
      { key: 'GMI', name: 'Gross margin index', value: v.gmi, meaning: '> 1 means margins deteriorated.' },
      { key: 'AQI', name: 'Asset quality index', value: v.aqi, meaning: '> 1 means more costs may be capitalised as soft assets.' },
      { key: 'SGI', name: 'Sales growth index', value: v.sgi, meaning: 'Fast growth creates pressure to manage earnings.' },
      { key: 'DEPI', name: 'Depreciation index', value: v.depi, meaning: '> 1 means slower depreciation (income-increasing).' },
      { key: 'SGAI', name: 'SG&A index', value: v.sgai, meaning: '> 1 means overheads rose relative to sales.' },
      { key: 'TATA', name: 'Total accruals to assets', value: v.tata, meaning: 'Profit not backed by cash; higher is riskier.' },
      { key: 'LVGI', name: 'Leverage index', value: v.lvgi, meaning: '> 1 means leverage increased.' },
    ],
  };
}

/* ------------------------------ CAMELS-style ------------------------------ */
export interface CamelsComponent { key: 'C' | 'A' | 'M' | 'E' | 'L' | 'S'; name: string; rating: number | null; basis: string }
export interface Camels { components: CamelsComponent[]; composite: number | null; label: string }

const LABEL = ['', 'Strong', 'Satisfactory', 'Fair', 'Marginal', 'Unsatisfactory'];
const step = (v: number | null, cuts: number[], higherBetter: boolean): number | null => {
  if (v === null) return null;
  for (let i = 0; i < cuts.length; i++) if (higherBetter ? v >= cuts[i] : v <= cuts[i]) return i + 1;
  return 5;
};
const p1 = (x: number | null) => (x === null ? '—' : `${(x * 100).toFixed(2)}%`);

export function camels(ds: Dataset): Camels | null {
  if (ds.entity !== 'bank') return null;
  const C = ds.current;
  const d = derive(C, 'bank');
  const crar = val(C, 'rwa') && val(C, 'regulatoryCapital') ? val(C, 'regulatoryCapital') / val(C, 'rwa') : val(C, 'crarReported') || null;
  const eqa = div(d.equity, d.totalAssets);
  const npl = val(C, 'npl') ? div(val(C, 'npl'), val(C, 'loans')) : null;
  const cov = val(C, 'npl') && val(C, 'loanLossReserve') ? val(C, 'loanLossReserve') / val(C, 'npl') : null;
  const cti = div(val(C, 'opex'), d.totalOperatingIncome);
  const roa = div(d.netProfit * (12 / (ds.periodMonths || 12)), d.totalAssets);
  const ceiling = ds.islamic ? 0.92 : 0.87;
  const adr = div(val(C, 'loans'), val(C, 'deposits'));

  let cR = crar !== null ? step(crar, [0.15, 0.125, 0.1, 0.08], true) : step(eqa, [0.1, 0.08, 0.06, 0.04], true);
  let aR = step(npl, [0.03, 0.05, 0.1, 0.15], false);
  if (aR !== null && cov !== null && cov < 0.5) aR = Math.min(5, aR + 1);
  const mR = step(cti, [0.4, 0.5, 0.6, 0.7], false);
  const eR = step(roa, [0.015, 0.01, 0.005, 0], true);
  const lR = adr === null ? null : step(adr, [ceiling - 0.1, ceiling - 0.05, ceiling, ceiling + 0.03], false);
  if (cR !== null && d.equity < 0) cR = 5;
  const components: CamelsComponent[] = [
    { key: 'C', name: 'Capital adequacy', rating: cR, basis: crar !== null ? `CRAR ${p1(crar)} (min. 12.5% incl. buffer)` : `Equity/assets ${p1(eqa)} (CRAR not entered)` },
    { key: 'A', name: 'Asset quality', rating: aR, basis: npl !== null ? `NPL ${p1(npl)}${cov !== null ? `, coverage ${p1(cov)}` : ''}` : 'NPL not entered' },
    { key: 'M', name: 'Management (efficiency proxy)', rating: mR, basis: `Cost-to-income ${p1(cti)}` },
    { key: 'E', name: 'Earnings', rating: eR, basis: `ROA ${p1(roa)}` },
    { key: 'L', name: 'Liquidity', rating: lR, basis: `${ds.islamic ? 'IDR' : 'ADR'} ${p1(adr)} vs ${p1(ceiling)} ceiling` },
    { key: 'S', name: 'Sensitivity to market risk', rating: null, basis: 'Needs interest-rate gap / FX exposure data (not in financial statements)' },
  ];
  const rated = components.filter((c) => c.rating !== null).map((c) => c.rating as number);
  const composite = rated.length >= 3 ? Math.round(rated.reduce((a, b) => a + b, 0) / rated.length) : null;
  return { components, composite, label: composite ? LABEL[composite] : 'Not enough data' };
}

/* ------------------------------ MRA (microfinance) ------------------------------ */
export interface ComplianceCheck { name: string; status: 'pass' | 'fail' | 'na'; value: string; rule: string; kind: 'MRA rule' | 'Best practice' }

export function mraChecks(ds: Dataset): ComplianceCheck[] | null {
  if (ds.entity !== 'mfi') return null;
  const C = ds.current;
  const af = 12 / (ds.periodMonths || 12);
  const loans = val(C, 'loans');
  const yieldV = loans ? (val(C, 'interestIncome') * af) / loans : null;
  const savings = val(C, 'deposits');
  const liquid = val(C, 'cash') + val(C, 'investments');
  const liqRatio = savings ? liquid / savings : null;
  const oss = (() => { const cost = val(C, 'interestExpense') + val(C, 'loanLossProvision') + val(C, 'opex'); return cost ? (val(C, 'interestIncome') + val(C, 'nonInterestIncome') + val(C, 'otherIncome')) / cost : null; })();
  const par = val(C, 'npl') && loans ? val(C, 'npl') / loans : null;
  const cover = val(C, 'npl') ? val(C, 'loanLossReserve') / val(C, 'npl') : null;
  const st = (ok: boolean | null): ComplianceCheck['status'] => (ok === null ? 'na' : ok ? 'pass' : 'fail');
  return [
    { kind: 'MRA rule', name: 'Service charge within 24% cap', status: st(yieldV === null ? null : yieldV <= 0.24), value: `Portfolio yield ${p1(yieldV)}`, rule: 'MRA circular (Sep 2019): maximum 24% service charge, reducing-balance method. Yield above 24% suggests pricing above the cap (or fees included in income).' },
    { kind: 'MRA rule', name: 'Liquidity reserve on members’ savings', status: st(liqRatio === null ? null : liqRatio >= 0.1), value: `Cash + investments = ${p1(liqRatio)} of savings`, rule: 'MRA Rules 2010, s.34 (amended 2022): keep at least 10% of total deposits as a liquidity reserve in a scheduled bank (was 15%). Check the actual reserve account in the notes.' },
    { kind: 'Best practice', name: 'Operationally self-sufficient', status: st(oss === null ? null : oss >= 1), value: `OSS ${p1(oss)}`, rule: 'Income should cover financial cost, provisions and operating expenses (≥ 100%).' },
    { kind: 'Best practice', name: 'Portfolio quality', status: st(par === null ? null : par <= 0.05), value: `Overdue / PAR ${p1(par)}`, rule: 'Overdue portfolio at or below 5% of loans outstanding.' },
    { kind: 'Best practice', name: 'Loan loss reserve covers overdue loans', status: st(cover === null ? null : cover >= 1), value: `Coverage ${p1(cover)}`, rule: 'Provision held should be at least equal to overdue loans.' },
  ];
}
