import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from 'recharts';
import { Users } from 'lucide-react';
import { analyze } from '../engine/ratios';
import { DIRECTION, peerStats, SECTORS } from '../engine/benchmarks';
import { fmtRatio } from '../engine/format';
import { readLibrary, type Action, type State } from './store';
import { Button, Card, Chip, cx, Empty, inputCls } from './components';
import { useT } from './i18n';

export function CompareView({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const ds = state.ds;
  const { t, ratio, entity } = useT();
  const lib = useMemo(() => readLibrary().filter((e) => e.ds.entity === ds.entity && !(e.ds.company === ds.company && e.ds.current.label === ds.current.label)), [ds]);
  const [sectorOnly, setSectorOnly] = useState(!!ds.sector);
  const pool = lib.filter((e) => !sectorOnly || !ds.sector || e.ds.sector === ds.sector);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(pool.slice(0, 6).map((e) => e.id)));
  const chosen = pool.filter((e) => picked.has(e.id));
  const cols = useMemo(() => [{ id: 'self', name: ds.company, a: analyze(ds), self: true }, ...chosen.map((e) => ({ id: e.id, name: e.ds.company, a: analyze(e.ds), self: false }))], [ds, chosen]);
  const stats = useMemo(() => peerStats(cols.map((c) => c.a)), [cols]);
  const ids = cols[0].a.ratios.filter((r) => r.status !== 'Info' || r.category === 'Per share').map((r) => r.id).filter((id) => id !== 'piotroski');
  const [pick, setPick] = useState(ds.entity === 'corporate' ? 'roe' : ds.entity === 'bank' ? 'npl' : 'oss');

  if (!lib.length) {
    return (
      <div className="mx-auto max-w-4xl p-6 lg:p-8">
        <h1 className="mb-5 font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight">{t('Peer comparison')}</h1>
        <Card><Empty icon={<Users size={20} />} title={t('Peer comparison')}>{t('Save a few companies of the same type to compare them here.')} ({entity(ds.entity)})<div className="mt-4"><Button variant="primary" onClick={() => dispatch({ type: 'tab', tab: 'library' })}>{t('Saved companies')}</Button></div></Empty></Card>
      </div>
    );
  }

  const unitOf = (id: string) => cols[0].a.ratios.find((r) => r.id === id)?.unit ?? 'num';
  const nameOf = (id: string) => { const r = cols[0].a.ratios.find((x) => x.id === id); return r ? ratio(r) : id; };
  const valueOf = (c: (typeof cols)[number], id: string) => c.a.ratios.find((r) => r.id === id)?.current ?? null;
  const best = (id: string) => {
    const dir = DIRECTION[id];
    const vs = cols.map((c) => valueOf(c, id)).filter((v): v is number => v !== null);
    if (!dir || vs.length < 2) return { hi: null as number | null, lo: null as number | null };
    return dir === 'higher' ? { hi: Math.max(...vs), lo: Math.min(...vs) } : { hi: Math.min(...vs), lo: Math.max(...vs) };
  };
  const chart = cols.map((c) => ({ name: c.name.length > 22 ? c.name.slice(0, 21) + '…' : c.name, v: valueOf(c, pick), self: c.self }));

  return (
    <div className="mx-auto max-w-[1400px] space-y-5 p-6 lg:p-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight">{t('Peer comparison')}</h1>
          <p className="mt-1 text-[13px] text-slate-500">{entity(ds.entity)} · {cols.length} companies · latest period of each</p>
        </div>
        {ds.sector && SECTORS.some((s) => s.name === ds.sector) && (
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={sectorOnly} onChange={(e) => setSectorOnly(e.target.checked)} /> Only {ds.sector}</label>
        )}
      </div>

      <Card title={t('Choose peers')}>
        <div className="flex flex-wrap gap-2 p-4">
          {pool.map((e) => (
            <button key={e.id} onClick={() => { const n = new Set(picked); if (n.has(e.id)) n.delete(e.id); else n.add(e.id); setPicked(n); }}
              className={cx('rounded-full border px-3.5 py-1.5 text-[12.5px] transition', picked.has(e.id) ? 'border-brand-500 bg-brand-50/80 text-brand-800 dark:bg-brand-400/10 dark:text-brand-300' : 'glass-field text-slate-600 dark:text-slate-300')}>
              {e.ds.company} <span className="text-slate-400">· {e.ds.current.label}</span>
            </button>
          ))}
          {!pool.length && <span className="text-[13px] text-slate-500">No saved {ds.sector} peers. Untick the sector filter.</span>}
        </div>
      </Card>

      <Card title={nameOf(pick)} action={<select className={`${inputCls} h-8 w-64 text-xs`} value={pick} onChange={(e) => setPick(e.target.value)}>{ids.map((id) => <option key={id} value={id}>{nameOf(id)}</option>)}</select>}>
        <div className="h-72 p-4">
          <ResponsiveContainer>
            <BarChart data={chart} barCategoryGap="25%">
              <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
              <XAxis dataKey="name" stroke="var(--chart-text)" fontSize={11} tickLine={false} axisLine={false} interval={0} />
              <YAxis stroke="var(--chart-text)" fontSize={11} tickLine={false} axisLine={false} width={64} tickFormatter={(v: number) => fmtRatio(v, unitOf(pick), ds)} />
              {stats[pick] && <ReferenceLine y={stats[pick].median} stroke="var(--chart-text)" strokeDasharray="4 4" label={{ value: t('Median'), fill: 'var(--chart-text)', fontSize: 11, position: 'right' }} />}
              <Tooltip contentStyle={{ background: 'var(--chart-surface)', border: '1px solid var(--chart-grid)', borderRadius: 10, fontSize: 12 }} formatter={(v) => fmtRatio(Number(v), unitOf(pick), ds)} cursor={{ fill: 'var(--chart-grid)', opacity: 0.5 }} />
              <Bar dataKey="v" name={nameOf(pick)} radius={[4, 4, 0, 0]} maxBarSize={48}>
                {chart.map((c, i) => <Cell key={i} fill={c.self ? 'var(--series-1)' : 'var(--series-3)'} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="flex gap-4 px-5 pb-3 text-[11.5px] text-slate-500"><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: 'var(--series-1)' }} /> {t('This company')}</span><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: 'var(--series-3)' }} /> Peers</span></div>
      </Card>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-slate-900/[0.06] text-left text-[11px] uppercase tracking-wider text-slate-500 dark:border-white/[0.06]">
                <th className="sticky left-0 bg-[var(--glass-solid)] px-5 py-2 font-semibold">{t('Ratio')}</th>
                {cols.map((c) => <th key={c.id} className={cx('max-w-[150px] px-3 py-2 text-right font-semibold', c.self && 'text-brand-700 dark:text-brand-400')} title={c.name}><div className="truncate">{c.name}</div></th>)}
                <th className="px-3 py-2 text-right font-semibold">{t('Median')}</th>
              </tr>
            </thead>
            <tbody>
              {ids.map((id) => {
                const b = best(id);
                return (
                  <tr key={id} className="cursor-pointer border-b border-slate-900/[0.04] last:border-0 hover:bg-white/40 dark:border-white/[0.03] dark:hover:bg-white/[0.02]" onClick={() => setPick(id)}>
                    <td className="sticky left-0 bg-[var(--glass-solid)] px-5 py-1.5 font-medium">{nameOf(id)}</td>
                    {cols.map((c) => {
                      const v = valueOf(c, id);
                      const tone = v !== null && b.hi !== null && v === b.hi ? 'font-semibold text-emerald-600 dark:text-emerald-400' : v !== null && b.lo !== null && v === b.lo ? 'text-rose-600 dark:text-rose-400' : '';
                      return <td key={c.id} className={cx('num px-3 py-1.5 text-right', tone, c.self && 'bg-brand-50/40 dark:bg-brand-400/[0.04]')}>{fmtRatio(v, unitOf(id), ds)}</td>;
                    })}
                    <td className="num px-3 py-1.5 text-right text-slate-500">{stats[id] ? fmtRatio(stats[id].median, unitOf(id), ds) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex gap-3 px-5 py-3 text-[11.5px] text-slate-500"><Chip tone="brand">{t('Best')}</Chip><Chip tone="rose">{t('Weakest')}</Chip><span>Units differ between companies; ratios are unit-free.</span></div>
      </Card>
    </div>
  );
}
