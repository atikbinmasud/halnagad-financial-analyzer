import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell, ReferenceLine } from 'recharts';
import { analyze } from '../engine/ratios';
import { val } from '../engine/fields';
import { compact, fmtRatio } from '../engine/format';
import type { State } from './store';
import { Card } from './components';
import { useT } from './i18n';

const SHORT: Record<string, string> = { gm: 'Gross margin', om: 'Op. margin', nm: 'Net margin', roa: 'ROA', roe: 'ROE', nim: 'NIM', cti: 'Cost / income', npl: 'NPL', crar: 'CRAR', oss: 'OSS', py: 'Yield', par: 'PAR', oer: 'Opex ratio' };
const legend = { iconType: 'circle' as const, wrapperStyle: { fontSize: 12 }, itemSorter: null, formatter: (v: string) => <span style={{ color: 'var(--chart-text)' }}>{v}</span> };
const axis = { stroke: 'var(--chart-text)', fontSize: 11, tickLine: false, axisLine: false } as const;
const tooltipStyle = { contentStyle: { background: 'var(--chart-surface)', border: '1px solid var(--chart-grid)', borderRadius: 10, fontSize: 12 }, labelStyle: { color: 'var(--chart-text)', fontWeight: 600 }, cursor: { fill: 'var(--chart-grid)', opacity: 0.5 } };

export function ChartsView({ state }: { state: State }) {
  const ds = state.ds;
  const { t } = useT();
  const a = useMemo(() => analyze(ds), [ds]);
  const C = ds.current, P = ds.prior;
  const isCorp = ds.entity === 'corporate';

  const scale = isCorp
    ? [
        { name: 'Revenue', c: a.cur.revenue, p: a.pri.revenue },
        { name: 'Gross profit', c: a.cur.grossProfit, p: a.pri.grossProfit },
        { name: 'Op. profit', c: a.cur.operatingProfit, p: a.pri.operatingProfit },
        { name: 'Net profit', c: a.cur.netProfit, p: a.pri.netProfit },
        { name: 'Op. cash flow', c: val(C, 'ocf'), p: val(P, 'ocf') },
        { name: 'Free cash', c: a.cur.fcf, p: a.pri.fcf },
      ]
    : [
        { name: 'Interest inc.', c: val(C, 'interestIncome'), p: val(P, 'interestIncome') },
        { name: 'NII', c: a.cur.nii, p: a.pri.nii },
        { name: 'Non-int. inc.', c: val(C, 'nonInterestIncome'), p: val(P, 'nonInterestIncome') },
        { name: 'Opex', c: val(C, 'opex'), p: val(P, 'opex') },
        { name: 'Provisions', c: val(C, 'loanLossProvision'), p: val(P, 'loanLossProvision') },
        { name: 'Net profit', c: a.cur.netProfit, p: a.pri.netProfit },
      ];

  const ids = isCorp ? ['gm', 'om', 'nm', 'roa', 'roe'] : ds.entity === 'bank' ? ['nim', 'cti', 'npl', 'crar', 'roe'] : ['oss', 'py', 'par', 'oer', 'roe'];
  const pct = ids.map((id) => a.ratios.find((r) => r.id === id)).filter(Boolean).map((r) => ({ name: SHORT[r!.id] || r!.name, c: r!.current ?? 0, p: r!.prior ?? 0 }));

  const assetParts = isCorp
    ? [['Cash', 'cash'], ['Receivables', 'receivables'], ['Inventory', 'inventory'], ['Other current', 'otherCurrentAssets'], ['Non-current', 'nonCurrentAssets']] as const
    : [['Cash & liquid', 'cash'], ['Investments', 'investments'], ['Loans', 'loans'], ['Fixed & other', 'nonCurrentAssets']] as const;
  const fundParts = isCorp
    ? [['Payables', 'payables'], ['Short-term debt', 'shortTermDebt'], ['Other current', 'otherCurrentLiabilities'], ['Long-term debt', 'longTermDebt'], ['Other non-current', 'otherNonCurrentLiabilities'], ['Equity', 'equity']] as const
    : [['Deposits', 'deposits'], ['Borrowings', 'shortTermDebt'], ['Long-term debt', 'longTermDebt'], ['Other liabilities', 'otherCurrentLiabilities'], ['Equity', 'equity']] as const;
  const mix = (per: typeof C, label: string, parts: readonly (readonly [string, string])[]) => {
    const row: Record<string, number | string> = { name: label };
    const total = parts.reduce((s, [, k]) => s + Math.max(0, val(per, k as never)), 0) || 1;
    for (const [n, k] of parts) row[n] = Math.max(0, val(per, k as never)) / total;
    return row;
  };
  const assetMix = [mix(C, ds.current.label, assetParts), mix(P, ds.prior.label, assetParts)];
  const fundMix = [mix(C, ds.current.label, fundParts), mix(P, ds.prior.label, fundParts)];

  const money = (v: number) => compact(v, ds);
  const axisMoney = (v: number) => compact(v, ds).replace(/\.00 /, ' ');
  const radius: [number, number, number, number] = [4, 4, 0, 0];

  return (
    <div className="mx-auto max-w-[1400px] space-y-5 p-6 lg:p-8">
      <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight">{t('Charts')}</h1>
      <div className="grid gap-5 xl:grid-cols-2">
        <Card title={isCorp ? t('Scale & earnings') : t('Income & costs')} subtitle={`${ds.current.label} vs ${ds.prior.label}`}>
          <div className="h-80 p-4">
            <ResponsiveContainer>
              <BarChart data={scale} barGap={2} barCategoryGap="22%">
                <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
                <XAxis dataKey="name" {...axis} interval={0} tick={{ fontSize: 10.5 }} />
                <YAxis {...axis} tickFormatter={axisMoney} width={70} />
                <ReferenceLine y={0} stroke="var(--chart-text)" strokeOpacity={0.4} />
                <Tooltip {...tooltipStyle} formatter={(v) => money(Number(v))} />
                <Legend {...(legend as object)} />
                <Bar dataKey="c" name={ds.current.label} fill="var(--series-1)" radius={radius} maxBarSize={34} />
                <Bar dataKey="p" name={ds.prior.label} fill="var(--series-2)" radius={radius} maxBarSize={34} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title={t('Key ratios')} subtitle={t('Percentages, current vs prior')}>
          <div className="h-80 p-4">
            <ResponsiveContainer>
              <BarChart data={pct} barGap={2} barCategoryGap="22%">
                <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
                <XAxis dataKey="name" {...axis} interval={0} tick={{ fontSize: 10.5 }} />
                <YAxis {...axis} tickFormatter={(v: number) => `${Math.round(v * 100)}%`} width={48} />
                <ReferenceLine y={0} stroke="var(--chart-text)" strokeOpacity={0.4} />
                <Tooltip {...tooltipStyle} formatter={(v) => fmtRatio(Number(v), "pct", ds)} />
                <Legend {...(legend as object)} />
                <Bar dataKey="c" name={ds.current.label} fill="var(--series-1)" radius={radius} maxBarSize={34} />
                <Bar dataKey="p" name={ds.prior.label} fill="var(--series-2)" radius={radius} maxBarSize={34} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        {[['What the assets are', assetMix, assetParts], ['How they are funded', fundMix, fundParts]].map(([title, data, parts]) => (
          <Card key={title as string} title={t(title as string)} subtitle={t('Share of total, each period')}>
            <div className="h-64 p-4">
              <ResponsiveContainer>
                <BarChart data={data as Record<string, number | string>[]} layout="vertical" barCategoryGap="30%">
                  <XAxis type="number" domain={[0, 1]} {...axis} tickFormatter={(v: number) => `${Math.round(v * 100)}%`} />
                  <YAxis type="category" dataKey="name" {...axis} width={90} />
                  <Tooltip {...tooltipStyle} formatter={(v) => `${(Number(v) * 100).toFixed(1)}%`} />
                  <Legend {...(legend as object)} />
                  {(parts as readonly (readonly [string, string])[]).map(([n], i) => (
                    <Bar key={n} dataKey={n} stackId="s" fill={`var(--series-${i + 1})`} stroke="var(--chart-surface)" strokeWidth={2}>
                      {(data as unknown[]).map((_, j) => <Cell key={j} />)}
                    </Bar>
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
