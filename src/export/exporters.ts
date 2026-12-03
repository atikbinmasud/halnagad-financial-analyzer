import { Dataset, ENTITY_LABEL, fieldLabel, fieldsFor, STATEMENT_LABEL } from '../engine/fields';
import { analyze, Analysis } from '../engine/ratios';
import { runChecks } from '../engine/checks';
import { buildSummary } from '../engine/summary';
import { currencyTag, fmtDelta, fmtRatio, money } from '../engine/format';
import { trendSeries } from '../engine/trends';
import { beneish, camels, mraChecks } from '../engine/risk';

export function download(name: string, data: BlobPart, type: string) {
  const blob = new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export const slug = (ds: Dataset) => (ds.company || 'company').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_').slice(0, 60) + '_' + (ds.current.label || '').replace(/[^\w-]+/g, '');

const csvCell = (s: string | number) => {
  const t = String(s ?? '');
  return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

export function ratiosCsv(ds: Dataset, pre?: Analysis): string {
  const a = pre ?? analyze(ds);
  const rows = [['Category', 'Ratio', 'Formula', ds.current.label, ds.prior.label, 'Change', 'Health', 'Benchmark']];
  for (const r of a.ratios) rows.push([r.category, r.name, r.formula, fmtRatio(r.current, r.unit, ds), fmtRatio(r.prior, r.unit, ds), fmtDelta(r, ds), r.status, r.benchmark]);
  return '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
}

export async function excelWorkbook(ds: Dataset, pre?: Analysis): Promise<ArrayBuffer> {
  const XLSX = await import('xlsx');
  const a = pre ?? analyze(ds);
  const checks = runChecks(ds);
  const wb = XLSX.utils.book_new();
  const summary = buildSummary(ds, a, checks);
  const sumRows: (string | number)[][] = [[`${ds.company}: financial analysis`], [`${ENTITY_LABEL[ds.entity]} · ${ds.current.label} vs ${ds.prior.label} · ${currencyTag(ds)}`], [`Health score: ${a.healthScore ?? '—'}/100`], []];
  for (const b of summary) { sumRows.push([b.heading.toUpperCase()]); for (const l of b.body) sumRows.push(['', l]); sumRows.push([]); }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sumRows), 'Summary');

  const ratioRows: (string | number | null)[][] = [['Category', 'Ratio', 'Formula', ds.current.label, ds.prior.label, 'Unit', 'Health', 'Benchmark', 'Meaning']];
  for (const r of a.ratios) ratioRows.push([r.category, r.name, r.formula, r.current, r.prior, r.unit === 'pct' ? '%' : r.unit, r.status, r.benchmark, r.meaning]);
  const rs = XLSX.utils.aoa_to_sheet(ratioRows);
  rs['!cols'] = [{ wch: 14 }, { wch: 34 }, { wch: 40 }, { wch: 14 }, { wch: 14 }, { wch: 8 }, { wch: 9 }, { wch: 36 }, { wch: 60 }];
  XLSX.utils.book_append_sheet(wb, rs, 'Ratios');

  const st: (string | number | null)[][] = [['Statement', 'Line item', ds.current.label, ds.prior.label, 'Source']];
  for (const f of fieldsFor(ds.entity)) {
    const s = ds.sources?.[f.key];
    st.push([STATEMENT_LABEL[f.st], fieldLabel(f.key, ds.entity), ds.current.v[f.key] ?? null, ds.prior.v[f.key] ?? null, s ? `${s.how}: ${s.parts?.join(' + ') || s.text}${s.page ? ` (p.${s.page})` : ''}` : '']);
  }
  const ss = XLSX.utils.aoa_to_sheet(st);
  ss['!cols'] = [{ wch: 26 }, { wch: 52 }, { wch: 18 }, { wch: 18 }, { wch: 60 }];
  XLSX.utils.book_append_sheet(wb, ss, 'Statements');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Level', 'Check', 'Detail'], ...checks.map((c) => [c.level, c.title, c.detail])]), 'Data checks');
  if (ds.history?.length) {
    const ser = trendSeries(ds).reverse();
    const ids = ser[ser.length - 1].analysis.ratios.map((r) => r.id);
    const rows: (string | number | null)[][] = [['Ratio', ...ser.map((p) => p.label)]];
    for (const id of ids) rows.push([ser[ser.length - 1].analysis.ratios.find((r) => r.id === id)!.name, ...ser.map((p) => p.analysis.ratios.find((r) => r.id === id)?.current ?? null)]);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Trends');
  }
  const risk: (string | number | null)[][] = [];
  const b = beneish(ds);
  if (b) { risk.push(['Beneish M-score', b.m, b.zone]); for (const v of b.vars) risk.push(['  ' + v.key, v.value, v.name]); risk.push([]); }
  const c = camels(ds);
  if (c) { risk.push(['CAMELS-style composite (indicative)', c.composite, c.label]); for (const x of c.components) risk.push(['  ' + x.key + ' ' + x.name, x.rating, x.basis]); risk.push([]); }
  const m = mraChecks(ds);
  if (m) for (const x of m) risk.push([`${x.kind}: ${x.name}`, x.status, `${x.value}. ${x.rule}`]);
  if (risk.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Model', 'Value', 'Detail'], ...risk]), 'Risk models');
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function htmlReport(ds: Dataset, pre?: Analysis): string {
  const a = pre ?? analyze(ds);
  const checks = runChecks(ds);
  const blocks = buildSummary(ds, a, checks);
  const color = (s: string) => ({ Healthy: '#047857', Watch: '#b45309', Risk: '#be123c', Info: '#0369a1' } as Record<string, string>)[s] || '#64748b';
  const cats = [...new Set(a.ratios.map((r) => r.category))];
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(ds.company)}: Halnagad report</title>
<style>
body{font-family:"Segoe UI",system-ui,sans-serif;color:#0f172a;margin:40px auto;max-width:1000px;padding:0 24px;font-size:13px;line-height:1.5}
h1{font-size:24px;margin:0} .sub{color:#64748b;margin:4px 0 24px}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:24px}.kpi{border:1px solid #e2e8f0;border-radius:10px;padding:12px 14px}.kpi b{display:block;font-size:18px}.kpi span{font-size:11px;color:#64748b;text-transform:uppercase;letter-spacing:.05em}
h2{font-size:15px;margin:28px 0 8px;border-bottom:2px solid #057358;padding-bottom:4px}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{padding:6px 8px;border-bottom:1px solid #eef2f6;text-align:left}th{font-size:11px;text-transform:uppercase;color:#64748b;letter-spacing:.04em}td.n{text-align:right}tr.cat td{background:#f8fafc;font-weight:600;color:#475569;font-size:11px;text-transform:uppercase}
.badge{font-weight:600;font-size:11px} ul{margin:4px 0 12px 18px;padding:0} li{margin:2px 0} .foot{margin-top:32px;color:#94a3b8;font-size:11px}
@media print{body{margin:0}h2{break-after:avoid}tr{break-inside:avoid}}
</style></head><body>
<h1>${esc(ds.company)}</h1><div class="sub">${esc(ENTITY_LABEL[ds.entity])}${ds.industry ? ' · ' + esc(ds.industry) : ''} · ${esc(ds.current.label)} vs ${esc(ds.prior.label)} · ${esc(currencyTag(ds))}</div>
<div class="kpis">
<div class="kpi"><span>${ds.entity === 'corporate' ? 'Revenue' : 'Operating income'}</span><b>${money(ds.entity === 'corporate' ? a.cur.revenue : a.cur.totalOperatingIncome)}</b></div>
<div class="kpi"><span>Net profit</span><b>${money(a.cur.netProfit)}</b></div>
<div class="kpi"><span>ROE (DuPont)</span><b>${fmtRatio(a.dupont.roe, 'pct', ds)}</b></div>
<div class="kpi"><span>Health score</span><b>${a.healthScore ?? '—'} / 100</b></div>
</div>
${blocks.map((b) => `<h2>${esc(b.heading)}</h2><ul>${b.body.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`).join('')}
<h2>Ratios</h2><table><thead><tr><th>Ratio</th><th>Formula</th><th class="n">${esc(ds.current.label)}</th><th class="n">${esc(ds.prior.label)}</th><th class="n">Change</th><th>Health</th><th>Benchmark</th></tr></thead><tbody>
${cats.map((c) => `<tr class="cat"><td colspan="7">${esc(c)}</td></tr>` + a.ratios.filter((r) => r.category === c).map((r) => `<tr><td><b>${esc(r.name)}</b></td><td>${esc(r.formula)}</td><td class="n">${esc(fmtRatio(r.current, r.unit, ds))}</td><td class="n">${esc(fmtRatio(r.prior, r.unit, ds))}</td><td class="n">${esc(fmtDelta(r, ds))}</td><td class="badge" style="color:${color(r.status)}">${r.status}</td><td>${esc(r.benchmark)}</td></tr>`).join('')).join('')}
</tbody></table>
<h2>Statements used (${esc(currencyTag(ds))})</h2><table><thead><tr><th>Line item</th><th class="n">${esc(ds.current.label)}</th><th class="n">${esc(ds.prior.label)}</th></tr></thead><tbody>
${fieldsFor(ds.entity).filter((f) => ds.current.v[f.key] !== undefined || ds.prior.v[f.key] !== undefined).map((f) => `<tr><td>${esc(fieldLabel(f.key, ds.entity))}</td><td class="n">${money(ds.current.v[f.key] ?? null)}</td><td class="n">${money(ds.prior.v[f.key] ?? null)}</td></tr>`).join('')}
</tbody></table>
<div class="foot">Generated by Halnagad on ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}. Benchmarks are general rules of thumb; verify against sector peers and current regulatory guidance.</div>
</body></html>`;
}
