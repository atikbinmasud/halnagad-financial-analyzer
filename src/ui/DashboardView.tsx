import { useMemo, useState } from 'react';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CheckCircle2, CircleAlert, Info, Minus, ShieldCheck, ScanSearch, Landmark } from 'lucide-react';
import { Category, Ratio } from '../engine/ratios';
import { runChecks } from '../engine/checks';
import { compact, currencyTag, deltaTone, fmtDelta, fmtRatio, nfmt } from '../engine/format';
import { beneish, camels, mraChecks } from '../engine/risk';
import type { BenchMode } from '../engine/benchmarks';
import type { Action, State } from './store';
import { Button, Card, Chip, cx, Empty, Segmented, StatusBadge } from './components';
import { useSettings, useT } from './i18n';
import { useAnalysis } from './useAnalysis';

function growth(c: number, p: number) {
  if (!p) return null;
  return (c - p) / Math.abs(p);
}

function Kpi({ label, value, sub, g, tone }: { label: string; value: string; sub?: string; g?: number | null; tone?: 'good' | 'bad' }) {
  const up = g !== null && g !== undefined && g > 0;
  return (
    <Card className="p-4">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</div>
      <div className={cx('num mt-1.5 font-[family-name:var(--font-display)] text-[22px] font-semibold tracking-tight', tone === 'bad' && 'text-rose-600 dark:text-rose-400')}>{value}</div>
      <div className="mt-1 flex items-center gap-2 text-[12px] text-slate-500">
        {g !== null && g !== undefined && (
          <span className={cx('inline-flex items-center gap-0.5 font-medium', up ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>
            {up ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{nfmt.nf1.format(Math.abs(g) * 100)}%
          </span>
        )}
        {sub && <span>{sub}</span>}
      </div>
    </Card>
  );
}

function Ring({ score }: { score: number | null }) {
  const v = score ?? 0;
  const color = v >= 70 ? '#059669' : v >= 45 ? '#d97706' : '#e11d48';
  const r = 34, c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 84 84" className="h-24 w-24 shrink-0">
      <circle cx="42" cy="42" r={r} fill="none" stroke="currentColor" strokeWidth="8" className="text-slate-100 dark:text-white/[0.07]" />
      {score !== null && <circle cx="42" cy="42" r={r} fill="none" stroke={color} strokeWidth="8" strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`} transform="rotate(-90 42 42)" />}
      <text x="42" y="46" textAnchor="middle" className="fill-current font-semibold" style={{ fontSize: 20 }}>{score ?? '—'}</text>
    </svg>
  );
}

const RATING_TONE = ['', 'text-emerald-600 dark:text-emerald-400', 'text-emerald-600 dark:text-emerald-400', 'text-amber-600 dark:text-amber-400', 'text-rose-600 dark:text-rose-400', 'text-rose-600 dark:text-rose-400'];

export function DashboardView({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const ds = state.ds;
  const { t, ratio, cat: catName, entity } = useT();
  const { benchMode, setBenchMode } = useSettings();
  const { a, note } = useAnalysis(ds);
  const checks = useMemo(() => runChecks(ds), [ds]);
  const cats = useMemo(() => [...new Set(a.ratios.map((r) => r.category))], [a]);
  const ben = useMemo(() => beneish(ds), [ds]);
  const cam = useMemo(() => camels(ds), [ds]);
  const mra = useMemo(() => mraChecks(ds), [ds]);
  const [cat, setCat] = useState<'All' | Category>('All');
  const [onlyFlags, setOnlyFlags] = useState(false);

  if (a.cur.empty) {
    return (
      <div className="p-8"><Card><Empty icon={<Info size={20} />} title={t('No figures yet')}><div className="mt-4"><Button variant="primary" onClick={() => dispatch({ type: 'tab', tab: 'import' })}>{t('Import statements')}</Button></div></Empty></Card></div>
    );
  }

  const isCorp = ds.entity === 'corporate';
  const top = isCorp ? a.cur.revenue : a.cur.totalOperatingIncome;
  const topP = isCorp ? a.pri.revenue : a.pri.totalOperatingIncome;
  const get = (id: string) => a.ratios.find((r) => r.id === id);
  const third = isCorp ? { label: t('Free cash flow'), value: compact(a.cur.fcf, ds), g: growth(a.cur.fcf, a.pri.fcf), bad: a.cur.fcf < 0 }
    : ds.entity === 'bank' ? { label: t('NPL ratio'), value: fmtRatio(get('npl')?.current ?? null, 'pct', ds), g: null, bad: get('npl')?.status === 'Risk' }
    : { label: t('Self-sufficiency (OSS)'), value: fmtRatio(get('oss')?.current ?? null, 'pct', ds), g: null, bad: get('oss')?.status === 'Risk' };

  let shown = a.ratios.filter((r) => cat === 'All' || r.category === cat);
  if (onlyFlags) shown = shown.filter((r) => r.status === 'Risk' || r.status === 'Watch');
  const byCat = new Map<Category, Ratio[]>();
  for (const r of shown) { const l = byCat.get(r.category) || []; l.push(r); byCat.set(r.category, l); }

  return (
    <div className="mx-auto max-w-[1400px] space-y-5 p-6 lg:p-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight">{ds.company}</h1>
            <Chip tone="brand">{entity(ds.entity)}{ds.islamic ? ' · Islamic' : ''}</Chip>
            {ds.sector && <Chip>{ds.sector}</Chip>}
          </div>
          <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">{ds.current.label} vs {ds.prior.label} · {currencyTag(ds)}{ds.periodMonths !== 12 ? ` · ${ds.periodMonths}-month period` : ''}{ds.industry ? ` · ${ds.industry}` : ''}</p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{t('Benchmarks')}</span>
            <Segmented<BenchMode> size="sm" value={benchMode} onChange={setBenchMode} options={[{ value: 'general', label: t('General') }, { value: 'sector', label: t('Sector (indicative)') }, { value: 'peers', label: t('Peer median') }]} />
          </div>
          <span className="max-w-md text-right text-[11px] text-slate-500">{note}</span>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label={isCorp ? t('Revenue') : t('Total operating income')} value={compact(top, ds)} g={growth(top, topP)} sub={t('YoY')} />
        <Kpi label={t('Net profit')} value={compact(a.cur.netProfit, ds)} g={growth(a.cur.netProfit, a.pri.netProfit)} sub={a.cur.netProfitIsReported ? t('as reported') : t('calculated')} tone={a.cur.netProfit < 0 ? 'bad' : undefined} />
        <Kpi label={third.label} value={third.value} g={third.g} tone={third.bad ? 'bad' : undefined} />
        <Kpi label={t('Return on equity')} value={fmtRatio(a.dupont.roe, 'pct', ds)} sub="DuPont" />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <Card
            title={t('Ratio analysis')}
            subtitle={t('Hover a ratio for its formula and what it means.')}
            action={
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300"><input type="checkbox" checked={onlyFlags} onChange={(e) => setOnlyFlags(e.target.checked)} /> {t('Only watch & risk')}</label>
                <select className="glass-field h-8 rounded-full px-3 text-xs" value={cat} onChange={(e) => setCat(e.target.value as 'All' | Category)}>
                  <option value="All">{t('All categories')}</option>
                  {cats.map((c) => <option key={c} value={c}>{catName(c)}</option>)}
                </select>
              </div>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b border-slate-900/[0.06] text-left text-[11px] uppercase tracking-wider text-slate-500 dark:border-white/[0.06]">
                    <th className="px-5 py-2 font-semibold">{t('Ratio')}</th>
                    <th className="px-3 py-2 text-right font-semibold">{ds.current.label}</th>
                    <th className="px-3 py-2 text-right font-semibold">{ds.prior.label}</th>
                    <th className="px-3 py-2 text-right font-semibold">{t('Change')}</th>
                    <th className="px-3 py-2 font-semibold">{t('Health')}</th>
                    <th className="px-5 py-2 font-semibold">{t('Benchmark')}</th>
                  </tr>
                </thead>
                {[...byCat.entries()].map(([c, rs]) => (
                  <tbody key={c}>
                    <tr><td colSpan={6} className="bg-white/40 px-5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:bg-white/[0.03]">{catName(c)}</td></tr>
                    {rs.map((r) => {
                      const tone = r.status === 'Info' || r.status === 'N/A' ? 'flat' : deltaTone(r);
                      return (
                        <tr key={r.id} className="border-b border-slate-900/[0.04] last:border-0 hover:bg-white/40 dark:border-white/[0.03] dark:hover:bg-white/[0.02]" title={`${r.formula}\n${r.meaning}`}>
                          <td className="px-5 py-2"><div className="font-medium">{ratio(r)}</div><div className="text-[11px] text-slate-400">{r.formula}</div></td>
                          <td className="num px-3 py-2 text-right font-medium">{fmtRatio(r.current, r.unit, ds)}</td>
                          <td className="num px-3 py-2 text-right text-slate-500">{fmtRatio(r.prior, r.unit, ds)}</td>
                          <td className={cx('num whitespace-nowrap px-3 py-2 text-right text-[12px]', tone === 'up' ? 'text-emerald-600 dark:text-emerald-400' : tone === 'down' ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400')}>
                            <span className="inline-flex items-center gap-0.5">{tone === 'up' ? <ArrowUpRight size={12} /> : tone === 'down' ? <ArrowDownRight size={12} /> : <Minus size={10} />}{fmtDelta(r, ds)}</span>
                          </td>
                          <td className="px-3 py-2"><StatusBadge s={r.status} /></td>
                          <td className="px-5 py-2 text-[12px] text-slate-500 dark:text-slate-400">{r.benchmark}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                ))}
              </table>
            </div>
          </Card>

          {ben && (
            <Card title={<span className="flex items-center gap-2"><ScanSearch size={15} /> {t('Beneish M-score')}: <span className="num">{ben.m.toFixed(2)}</span></span>} subtitle={t('Earnings-manipulation screen (warning sign, not proof)')}
              action={<Chip tone={ben.zone === 'likely' ? 'rose' : ben.zone === 'grey' ? 'amber' : 'brand'}>{ben.zone === 'likely' ? t('Likely manipulator') : ben.zone === 'grey' ? t('Grey zone') : t('Unlikely manipulator')}</Chip>}>
              <div className="grid gap-2 p-3 sm:grid-cols-4">
                {ben.vars.map((v) => (
                  <div key={v.key} className="glass-field rounded-2xl p-3" title={v.meaning}>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{v.key}</div>
                    <div className="num text-[15px] font-semibold">{v.value.toFixed(3)}</div>
                    <div className="truncate text-[11px] text-slate-500">{v.name}</div>
                  </div>
                ))}
              </div>
              <div className="px-5 py-3 text-[11.5px] text-slate-500">M &lt; −2.22 unlikely · −2.22 to −1.78 grey · &gt; −1.78 likely (Beneish 1999).{ben.approximations.length ? ' ' + ben.approximations.join(' ') : ''}</div>
            </Card>
          )}
        </div>

        <div className="space-y-5">
          <Card title={t('Financial health')}>
            <div className="flex items-center gap-4 p-5">
              <Ring score={a.healthScore} />
              <div className="space-y-1.5 text-[13px]">
                <div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-emerald-500" /> {a.counts.Healthy} {t('healthy')}</div>
                <div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-amber-500" /> {a.counts.Watch} {t('watch')}</div>
                <div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-rose-500" /> {a.counts.Risk} {t('risk')}</div>
                <div className="pt-1 text-[11px] text-slate-500">{t('Score = share of rated ratios meeting benchmarks (watch counts half).')}</div>
              </div>
            </div>
          </Card>

          {cam && (
            <Card title={<span className="flex items-center gap-2"><Landmark size={15} /> {t('CAMELS-style rating')}</span>} subtitle={t('Indicative only, not Bangladesh Bank’s supervisory rating.')}>
              <div className="flex items-center gap-4 border-b border-slate-900/[0.06] px-5 py-3 dark:border-white/[0.06]">
                <div className={cx('num font-[family-name:var(--font-display)] text-3xl font-semibold', cam.composite ? RATING_TONE[cam.composite] : 'text-slate-400')}>{cam.composite ?? '—'}</div>
                <div><div className="text-[13px] font-semibold">{t('Composite')}: {t(cam.label)}</div><div className="text-[11px] text-slate-500">{t('1 = strongest · 5 = weakest')}</div></div>
              </div>
              <ul className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.05]">
                {cam.components.map((c) => (
                  <li key={c.key} className="flex items-center gap-3 px-5 py-2.5">
                    <span className="glass-field flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-bold">{c.key}</span>
                    <div className="min-w-0 flex-1"><div className="text-[12.5px] font-medium">{t(c.name)}</div><div className="truncate text-[11px] text-slate-500" title={c.basis}>{c.basis}</div></div>
                    <span className={cx('num text-[15px] font-semibold', c.rating ? RATING_TONE[c.rating] : 'text-slate-400')}>{c.rating ?? '—'}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {mra && (
            <Card title={<span className="flex items-center gap-2"><ShieldCheck size={15} /> {t('MRA compliance')}</span>} subtitle="Microcredit Regulatory Authority rules & best practice">
              <ul className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.05]">
                {mra.map((m) => (
                  <li key={m.name} className="flex gap-2.5 px-5 py-3" title={m.rule}>
                    {m.status === 'pass' ? <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-600" /> : m.status === 'fail' ? <CircleAlert size={15} className="mt-0.5 shrink-0 text-rose-500" /> : <Minus size={15} className="mt-0.5 shrink-0 text-slate-300" />}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] font-medium">{t(m.name)} <Chip tone={m.kind === 'MRA rule' ? 'sky' : 'slate'}>{t(m.kind)}</Chip></div>
                      <div className="text-[11.5px] text-slate-600 dark:text-slate-300">{m.value}</div>
                      <div className="mt-0.5 text-[11px] leading-relaxed text-slate-500">{m.rule}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card title={t('DuPont ROE breakdown')}>
            <div className="grid grid-cols-3 gap-2 p-3 text-center">
              {[[t('Net margin'), fmtRatio(a.dupont.npm, 'pct', ds)], [t('Asset turnover'), fmtRatio(a.dupont.assetTurnover, 'x', ds)], [t('Equity multiplier'), fmtRatio(a.dupont.equityMultiplier, 'x', ds)]].map(([l, v]) => (
                <div key={l} className="glass-field rounded-2xl p-3"><div className="num text-[15px] font-semibold">{v}</div><div className="text-[10px] uppercase tracking-wider text-slate-500">{l}</div></div>
              ))}
            </div>
            <div className="px-5 py-3 text-center text-[12px] text-slate-500">= ROE <b className="num text-slate-900 dark:text-white">{fmtRatio(a.dupont.roe, 'pct', ds)}</b></div>
          </Card>

          {a.piotroski && (
            <Card title={`Piotroski F-score · ${a.piotroski.score}/${a.piotroski.tested}`}>
              <ul className="space-y-1 px-5 py-3 text-[12px]">
                {a.piotroski.signals.map((s) => (
                  <li key={s.name} className="flex items-center gap-2">
                    {s.pass === null ? <Minus size={13} className="text-slate-300" /> : s.pass ? <CheckCircle2 size={13} className="text-emerald-600" /> : <CircleAlert size={13} className="text-rose-500" />}
                    <span className={cx(s.pass === null && 'text-slate-400')}>{s.name}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card title={`${t('Data checks')} · ${checks.length}`}>
            {checks.length === 0 ? (
              <div className="flex items-center gap-2 p-5 text-[13px] text-emerald-700 dark:text-emerald-300"><CheckCircle2 size={15} /> {t('Statements look internally consistent.')}</div>
            ) : (
              <ul className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.05]">
                {checks.map((c) => (
                  <li key={c.title} className="flex gap-2.5 px-5 py-3">
                    {c.level === 'info' ? <Info size={15} className="mt-0.5 shrink-0 text-sky-500" /> : <AlertTriangle size={15} className={cx('mt-0.5 shrink-0', c.level === 'error' ? 'text-rose-500' : 'text-amber-500')} />}
                    <div><div className="text-[12.5px] font-medium">{c.title}</div><div className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500 dark:text-slate-400">{c.detail}</div></div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
