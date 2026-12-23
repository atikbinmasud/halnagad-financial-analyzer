import { useMemo, useState } from 'react';
import { ArrowRight, RotateCcw, ShieldAlert, Zap } from 'lucide-react';
import { applyStress, breakPoints, DEFAULT_PROVISION, emergencyBorrowing, isShocked, LIMIT_LABEL, SCENARIOS, Severity, ShockDef, SHOCKS, Shocks } from '../engine/stress';
import { compact, currencyTag, fmtRatio } from '../engine/format';
import type { Analysis, Ratio } from '../engine/ratios';
import type { State } from './store';
import { analyzeWith, useAnalysis } from './useAnalysis';
import { Button, Card, cx, Empty, Segmented, StatusBadge } from './components';
import { useSettings, useT } from './i18n';

const KEY_RATIOS = { corporate: ['nm', 'ic', 'cr'], bank: ['crar', 'npl', 'roe'], mfi: ['oss', 'par', 'eqa'] } as const;
const RANK: Partial<Record<Ratio['status'], number>> = { Healthy: 2, Watch: 1, Risk: 0 };
const scoreColor = (n: number | null) => (n === null ? 'text-slate-400' : n >= 70 ? 'text-emerald-600 dark:text-emerald-400' : n >= 45 ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400');

export function StressView({ state }: { state: State }) {
  const ds = state.ds;
  const { t, ratio, lang } = useT();
  const { benchMode } = useSettings();
  const { a: base } = useAnalysis(ds);
  const [shocks, setShocks] = useState<Shocks>(() => ({ provisionRate: DEFAULT_PROVISION, ...SCENARIOS[ds.entity].moderate }));
  const [showAll, setShowAll] = useState(false);
  const provisionRate = shocks.provisionRate ?? DEFAULT_PROVISION;

  const stressed = useMemo(() => applyStress(ds, shocks), [ds, shocks]);
  const after = useMemo(() => analyzeWith(stressed, benchMode).a, [stressed, benchMode]);
  const breaks = useMemo(() => breakPoints(ds, provisionRate), [ds, provisionRate]);

  const unit = (d: ShockDef, v: number, digits?: number) => {
    const n = digits === undefined ? String(v) : v.toFixed(digits);
    return d.unit === '%' ? `${n}%` : d.unit === 'pp' ? `${n} ${t('pp')}` : `${n} ${t('days')}`;
  };

  if (base.cur.empty) {
    return <div className="mx-auto max-w-4xl p-8"><Card><Empty icon={<Zap size={20} />} title={t('No figures yet')}>{t('Import statements or open a saved company to stress test it.')}</Empty></Card></div>;
  }

  const active = isShocked(ds.entity, shocks);
  const same = (s: Shocks) => SHOCKS[ds.entity].every((d) => d.assumption || (shocks[d.key] ?? 0) === (s[d.key] ?? 0));
  const preset: Severity | 'custom' = (['mild', 'moderate', 'severe'] as Severity[]).find((k) => same(SCENARIOS[ds.entity][k])) ?? 'custom';
  const setPreset = (k: Severity) => setShocks({ provisionRate, ...SCENARIOS[ds.entity][k] });

  const find = (a: Analysis, id: string) => a.ratios.find((r) => r.id === id);
  const rows = after.ratios.flatMap((r) => {
    const b = find(base, r.id);
    if (!b || b.current === null || r.current === null) return [];
    const slip = RANK[b.status] !== undefined && RANK[r.status] !== undefined ? RANK[b.status]! - RANK[r.status]! : 0;
    return [{ b, r, slip }];
  }).sort((x, y) => y.slip - x.slip);
  const slipped = rows.filter((x) => x.slip > 0);
  const shown = showAll ? rows : slipped;

  const borrow = emergencyBorrowing(ds, stressed);
  const facts: { bad: boolean; text: string }[] = [];
  if (active) {
    if (after.cur.netProfit < 0 && base.cur.netProfit >= 0) facts.push({ bad: true, text: t('Profit turns into a loss.') });
    else if (after.cur.netProfit < 0) facts.push({ bad: true, text: t('The loss gets deeper.') });
    else facts.push({ bad: false, text: t('It stays profitable.') });
    if (after.cur.equity < 0) facts.push({ bad: true, text: t('Losses wipe out all of its equity.') });
    if (borrow > 0) facts.push({ bad: true, text: `${t('Cash runs out. It must borrow')} ${ds.currency} ${compact(borrow, ds)}.` });
    else facts.push({ bad: false, text: t('It can pay from its own cash and investments.') });
  }

  const tiles = [
    { label: t('Net profit'), from: compact(base.cur.netProfit, ds), to: compact(after.cur.netProfit, ds), bad: after.cur.netProfit < 0 },
    ...KEY_RATIOS[ds.entity].flatMap((id) => {
      const b = find(base, id), r = find(after, id);
      return b && r ? [{ label: ratio(r), from: fmtRatio(b.current, b.unit, ds), to: fmtRatio(r.current, r.unit, ds), bad: r.status === 'Risk' }] : [];
    }),
  ];

  return (
    <div className="mx-auto max-w-[1300px] space-y-5 p-6 lg:p-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight">{t('Stress test')}</h1>
          <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">{ds.company} · {ds.current.label} · {currencyTag(ds)} · {t('Your saved figures are never changed.')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Segmented<Severity | 'custom'>
            value={preset}
            onChange={(k) => k !== 'custom' && setPreset(k)}
            options={[{ value: 'mild', label: t('Mild') }, { value: 'moderate', label: t('Moderate') }, { value: 'severe', label: t('Severe') }, ...(preset === 'custom' ? [{ value: 'custom' as const, label: t('Custom') }] : [])]}
          />
          <Button onClick={() => setShocks({ provisionRate: DEFAULT_PROVISION })} disabled={!active}><RotateCcw size={14} /> {t('Reset')}</Button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
        <Card className="self-start" title={t('What goes wrong?')} subtitle={t('Move a slider. Everything updates as you drag.')}>
          <div className="space-y-5 p-5">
            {SHOCKS[ds.entity].map((d) => {
              const v = shocks[d.key] ?? 0;
              return (
                <label key={d.key} className="block">
                  <span className="flex items-baseline justify-between gap-2 text-[13px] font-medium">
                    {t(d.label)}
                    <span className={cx('num whitespace-nowrap font-semibold', v > 0 && !d.assumption ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500')}>{unit(d, v)}</span>
                  </span>
                  <input
                    type="range" min={0} max={d.max} step={d.step} value={v} aria-valuetext={unit(d, v)}
                    onChange={(e) => setShocks({ ...shocks, [d.key]: Number(e.target.value) })}
                    className={cx('mt-1.5 w-full cursor-pointer', d.assumption ? 'accent-slate-500' : 'accent-rose-500')}
                  />
                  <span className="block text-[11.5px] leading-snug text-slate-500 dark:text-slate-400">{t(d.hint)}</span>
                </label>
              );
            })}
          </div>
        </Card>

        <div className="min-w-0 space-y-5">
          <Card>
            <div className="grid gap-6 p-5 sm:grid-cols-[auto_1fr] sm:items-center">
              <div>
                <div className="text-[12px] font-medium text-slate-500 dark:text-slate-400">{t('Financial health')}</div>
                <div className="num mt-1 flex items-center gap-3 font-[family-name:var(--font-display)] font-semibold" aria-live="polite">
                  <span className="text-[26px] text-slate-400">{base.healthScore ?? '—'}</span>
                  <ArrowRight size={18} className="text-slate-400" />
                  <span className={cx('text-[48px] leading-none', scoreColor(after.healthScore))} data-testid="stressed-score">{after.healthScore ?? '—'}</span>
                </div>
              </div>
              <ul className="space-y-1.5 text-[13.5px]">
                {facts.length ? facts.map((f) => (
                  <li key={f.text} className="flex items-start gap-2"><span className={cx('mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full', f.bad ? 'bg-rose-500' : 'bg-emerald-500')} />{f.text}</li>
                )) : <li className="text-slate-500">{t('No shock applied. Pick a scenario or move a slider.')}</li>}
              </ul>
            </div>
            <div className="glass-divider grid grid-cols-2 gap-x-4 gap-y-4 border-t p-5 xl:grid-cols-4">
              {tiles.map((k) => (
                <div key={k.label}>
                  <div className="text-[12px] text-slate-500 dark:text-slate-400">{k.label}</div>
                  <div className={cx('num mt-0.5 text-[18px] font-semibold', k.bad && 'text-rose-600 dark:text-rose-400')}>{k.to}</div>
                  <div className="num text-[12px] text-slate-500">{t('was')} {k.from}</div>
                </div>
              ))}
            </div>
          </Card>

          {breaks.length > 0 && (
            <Card title={<span className="flex items-center gap-2"><ShieldAlert size={15} /> {t('How much can it take?')}</span>} subtitle={t('The size of each shock, on its own, that breaks a limit. The sliders do not affect this, except the provision rate.')}>
              <div className="space-y-5 p-5">
                {[...new Set(breaks.map((b) => b.limit))].map((limit) => (
                  <div key={limit}>
                    <h4 className="mb-2 text-[13px] font-semibold">{t(LIMIT_LABEL[limit])}</h4>
                    <ul className="space-y-2.5">
                      {breaks.filter((b) => b.limit === limit).map((b) => (
                        <li key={b.shock.key} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 text-[13px] sm:grid-cols-[190px_1fr_130px]">
                          <span className="text-slate-600 dark:text-slate-300">{t(b.shock.label)}</span>
                          <span className="order-3 col-span-2 h-2 overflow-hidden rounded-full bg-slate-900/[0.07] sm:order-none sm:col-span-1 dark:bg-white/10" aria-hidden>
                            <span className={cx('block h-full rounded-full', b.state === 'beyond' ? 'bg-emerald-500' : 'bg-amber-500')} style={{ width: b.state === 'already' ? 0 : b.state === 'beyond' ? '100%' : `${Math.max(1.5, (b.value! / b.shock.max) * 100)}%` }} />
                          </span>
                          <span className="num whitespace-nowrap text-right font-semibold">
                            {b.state === 'already' ? <span className="text-rose-600 dark:text-rose-400">{t('Already there')}</span> : b.state === 'beyond' ? <>{t('over')} {unit(b.shock, b.shock.max)}</> : unit(b.shock, b.value!, b.shock.unit === 'pp' ? 2 : 1)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card
            title={showAll ? t('All ratios') : t('Ratios that get a worse rating')}
            action={<Button size="sm" variant="ghost" onClick={() => setShowAll(!showAll)}>{showAll ? t('Show only worse ratings') : t('Show all ratios')}</Button>}
          >
            {shown.length === 0 ? <p className="p-5 text-[13px] text-slate-500">{t('No rating gets worse in this scenario.')}</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead><tr className="text-[12px] text-slate-500"><th className="px-5 py-2 text-left font-medium">{t('Ratio')}</th><th className="px-3 py-2 text-right font-medium">{t('Now')}</th><th className="px-3 py-2 text-right font-medium">{t('Under stress')}</th><th className="px-5 py-2 text-left font-medium">{t('Health')}</th></tr></thead>
                  <tbody>
                    {shown.map(({ b, r }) => (
                      <tr key={r.id} className="border-t border-slate-900/[0.06] dark:border-white/[0.05]">
                        <td className="px-5 py-2">{ratio(r)}</td>
                        <td className="num whitespace-nowrap px-3 py-2 text-right text-slate-500">{fmtRatio(b.current, b.unit, ds)}</td>
                        <td className="num whitespace-nowrap px-3 py-2 text-right font-semibold">{fmtRatio(r.current, r.unit, ds)}</td>
                        <td className="whitespace-nowrap px-5 py-2"><span className="inline-flex items-center gap-1.5">{b.status !== r.status && <><StatusBadge s={b.status} /><ArrowRight size={12} className="text-slate-400" /></>}<StatusBadge s={r.status} /></span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <p className="text-[12px] leading-relaxed text-slate-500 dark:text-slate-400" lang={lang}>{t('Simplified one-period model. Losses reduce equity and cash, tax falls with profit, and risk-weighted assets stay the same. The scenarios are illustrative, not official Bangladesh Bank or MRA stress tests.')}</p>
        </div>
      </div>
    </div>
  );
}
