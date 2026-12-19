import { useMemo, useRef, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Bar, BarChart } from 'recharts';
import { CalendarRange, FilePlus2, Loader2 } from 'lucide-react';
import { trendSeries, cagr, mergeDatasets } from '../engine/trends';
import { compact, fmtRatio } from '../engine/format';
import type { Action, State } from './store';
import { Button, Card, Chip, Empty, inputCls } from './components';
import { useT } from './i18n';
import { runImport } from './importClient';

const axis = { stroke: 'var(--chart-text)', fontSize: 11, tickLine: false, axisLine: false } as const;
const tip = { contentStyle: { background: 'var(--chart-surface)', border: '1px solid var(--chart-grid)', borderRadius: 10, fontSize: 12 }, labelStyle: { color: 'var(--chart-text)', fontWeight: 600 } };
const legend = { iconType: 'circle' as const, wrapperStyle: { fontSize: 12 }, itemSorter: null, formatter: (v: string) => <span style={{ color: 'var(--chart-text)' }}>{v}</span> };

export function TrendsView({ state, dispatch, notify }: { state: State; dispatch: (a: Action) => void; notify: (m: string) => void }) {
  const ds = state.ds;
  const { t, ratio } = useT();
  const series = useMemo(() => trendSeries(ds).reverse(), [ds]); // oldest → newest
  const ids = useMemo(() => {
    const first = series[series.length - 1]?.analysis.ratios || [];
    return first.filter((r) => r.unit !== 'money' && r.category !== 'Growth' && r.category !== 'Per share' && r.id !== 'piotroski' && r.id !== 'beneish').map((r) => r.id);
  }, [series]);
  const [pick, setPick] = useState<string>(ds.entity === 'corporate' ? 'nm' : ds.entity === 'bank' ? 'nim' : 'oss');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const addYears = async (files: FileList) => {
    setBusy(true);
    try {
      const list = [ds];
      for (const f of Array.from(files)) {
        const o = await runImport({ name: f.name, data: await f.arrayBuffer(), entity: ds.entity, unit: ds.unit });
        list.push(o.result.dataset);
      }
      const { ds: merged, years } = mergeDatasets(list);
      dispatch({ type: 'load', ds: { ...merged, company: ds.company, sector: ds.sector, industry: ds.industry, unit: ds.unit }, outcome: null, keepDirty: true });
      notify(`${years.length} years: ${years.join(', ')}`);
    } catch (e) {
      notify(`Couldn’t add: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const adder = (
    <>
      <input ref={fileRef} type="file" multiple className="hidden" onChange={(e) => { if (e.target.files?.length) addYears(e.target.files); e.target.value = ''; }} />
      <Button onClick={() => fileRef.current?.click()} disabled={busy}>{busy ? <Loader2 size={14} className="animate-spin" /> : <FilePlus2 size={14} />} {t('Add a year from another report')}</Button>
    </>
  );

  if (series.length < 3) {
    return (
      <div className="mx-auto max-w-4xl p-6 lg:p-8">
        <h1 className="mb-5 font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight">{t('Multi-year trends')}</h1>
        <Card>
          <Empty icon={<CalendarRange size={20} />} title={t('Only two years so far')}>
            Import older annual reports of {ds.company} (each adds its two years), or a statement with 3+ year columns such as a five-year summary in Excel. Overlapping years use the newer report’s (restated) figures.
            <div className="mt-4">{adder}</div>
          </Empty>
        </Card>
      </div>
    );
  }

  const unitOf = (id: string) => series[series.length - 1].analysis.ratios.find((r) => r.id === id)?.unit ?? 'pct';
  const rName = (id: string) => { const r = series[series.length - 1].analysis.ratios.find((x) => x.id === id); return r ? ratio(r) : id; };
  const lineData = series.map((p) => ({ name: p.label, v: p.analysis.ratios.find((r) => r.id === pick)?.current ?? null }));
  const isCorp = ds.entity === 'corporate';
  const barData = series.map((p) => ({ name: p.label, top: isCorp ? p.analysis.cur.revenue : p.analysis.cur.totalOperatingIncome, np: p.analysis.cur.netProfit }));
  const n = series.length - 1;
  const g1 = cagr(barData[0].top, barData[n].top, n);
  const g2 = cagr(barData[0].np, barData[n].np, n);
  const tableIds = ids.filter((id) => series.some((p) => p.analysis.ratios.find((r) => r.id === id)?.current !== null));

  return (
    <div className="mx-auto max-w-[1400px] space-y-5 p-6 lg:p-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight">{t('Multi-year trends')}</h1>
          <p className="mt-1 text-[13px] text-slate-500">{series.length} {t('Years')}: {series.map((s) => s.label).join(' → ')}</p>
        </div>
        {adder}
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title={t('Revenue & profit')} action={<div className="flex gap-1.5">{g1 !== null && <Chip tone="brand">{t('CAGR')} {isCorp ? t('Revenue') : 'TOI'} {(g1 * 100).toFixed(1)}%</Chip>}{g2 !== null && <Chip tone="brand">{t('Net profit')} {(g2 * 100).toFixed(1)}%</Chip>}</div>}>
          <div className="h-72 p-4">
            <ResponsiveContainer>
              <BarChart data={barData} barGap={2}>
                <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
                <XAxis dataKey="name" {...axis} />
                <YAxis {...axis} tickFormatter={(v: number) => compact(v, ds).replace(/\.00 /, ' ')} width={70} />
                <Tooltip {...tip} formatter={(v) => compact(Number(v), ds)} cursor={{ fill: 'var(--chart-grid)', opacity: 0.5 }} />
                <Legend {...(legend as object)} />
                <Bar dataKey="top" name={isCorp ? t('Revenue') : t('Total operating income')} fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={36} />
                <Bar dataKey="np" name={t('Net profit')} fill="var(--series-2)" radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title={rName(pick)} action={<select className={`${inputCls} h-8 w-60 text-xs`} value={pick} onChange={(e) => setPick(e.target.value)}>{tableIds.map((id) => <option key={id} value={id}>{rName(id)}</option>)}</select>}>
          <div className="h-72 p-4">
            <ResponsiveContainer>
              <LineChart data={lineData}>
                <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
                <XAxis dataKey="name" {...axis} />
                <YAxis {...axis} width={60} tickFormatter={(v: number) => fmtRatio(v, unitOf(pick), ds)} />
                <Tooltip {...tip} formatter={(v) => fmtRatio(Number(v), unitOf(pick), ds)} />
                <Line type="monotone" dataKey="v" name={rName(pick)} stroke="var(--series-1)" strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: 'var(--chart-surface)', fill: 'var(--series-1)' }} activeDot={{ r: 6 }} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <Card title={t('Ratio analysis')}>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-slate-900/[0.06] text-left text-[11px] uppercase tracking-wider text-slate-500 dark:border-white/[0.06]">
                <th className="px-5 py-2 font-semibold">{t('Ratio')}</th>
                {series.map((s) => <th key={s.label} className="px-3 py-2 text-right font-semibold">{s.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {tableIds.map((id) => (
                <tr key={id} className="cursor-pointer border-b border-slate-900/[0.04] last:border-0 hover:bg-white/40 dark:border-white/[0.03] dark:hover:bg-white/[0.02]" onClick={() => setPick(id)}>
                  <td className="px-5 py-1.5 font-medium">{rName(id)}</td>
                  {series.map((s) => {
                    const r = s.analysis.ratios.find((x) => x.id === id);
                    const col = r?.status === 'Risk' ? 'text-rose-600 dark:text-rose-400' : r?.status === 'Watch' ? 'text-amber-600 dark:text-amber-400' : '';
                    return <td key={s.label} className={`num px-3 py-1.5 text-right ${col}`}>{r ? fmtRatio(r.current, r.unit, ds) : '—'}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
