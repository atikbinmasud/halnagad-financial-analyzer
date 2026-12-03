import { useState } from 'react';
import { ArrowLeftRight, Info } from 'lucide-react';
import { EntityType, FieldDef, fieldsFor, Statement, UNITS, UnitKey } from '../engine/fields';
import { SECTORS } from '../engine/benchmarks';
import { useT } from './i18n';
import { derive } from '../engine/derive';
import { money } from '../engine/format';
import { parseAmount } from '../import/numbers';
import type { Action, State } from './store';
import { Button, Card, Chip, cx, Field, inputCls } from './components';

function NumberCell({ value: raw, onChange: rawChange, muted, pct }: { value: number | undefined; onChange: (v: number | undefined) => void; muted?: boolean; pct?: boolean }) {
  const [edit, setEdit] = useState<string | null>(null);
  const value = raw === undefined ? undefined : pct ? Math.round(raw * 1e6) / 1e4 : raw;
  const onChange = (v: number | undefined) => rawChange(v === undefined ? undefined : pct ? v / 100 : v);
  return (
    <input
      inputMode="decimal"
      className={cx('num h-8 w-full rounded-md border border-transparent bg-transparent px-2 text-right text-[13px] outline-none transition hover:border-slate-200 focus:border-brand-500 focus:bg-white focus:ring-2 focus:ring-brand-500/20 dark:hover:border-white/10 dark:focus:bg-white/[0.06]', muted && 'text-slate-500')}
      value={edit ?? (value === undefined ? '' : pct ? `${value}%` : money(value, undefined, Number.isInteger(value) ? 0 : 2))}
      placeholder="–"
      onFocus={(e) => { setEdit(value === undefined ? '' : String(value)); setTimeout(() => e.target.select(), 0); }}
      onChange={(e) => setEdit(e.target.value)}
      onBlur={() => {
        if (edit === null) return;
        const t = edit.trim();
        onChange(t === '' ? undefined : parseAmount(t.replace(/%$/, '')) ?? value);
        setEdit(null);
      }}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setEdit(null); (e.target as HTMLInputElement).blur(); } }}
    />
  );
}

export function StatementsView({ state, dispatch }: { state: State; dispatch: (a: Action) => void }) {
  const ds = state.ds;
  const { t, field, entity: entityName, statement } = useT();
  const c = derive(ds.current, ds.entity);
  const p = derive(ds.prior, ds.entity);
  const groups: Statement[] = ['IS', 'BS', 'CF', 'REG', 'MKT'];
  const fields = fieldsFor(ds.entity);

  const computed: Record<Statement, { label: string; c: number; p: number; strong?: boolean }[]> = {
    IS: ds.entity === 'corporate'
      ? [
          { label: 'Gross profit', c: c.grossProfit, p: p.grossProfit },
          { label: 'Operating profit (EBIT)', c: c.operatingProfit, p: p.operatingProfit },
          { label: 'Profit before tax (calculated)', c: c.pbt, p: p.pbt },
          { label: 'Net profit used in ratios', c: c.netProfit, p: p.netProfit, strong: true },
        ]
      : [
          { label: 'Net interest income', c: c.nii, p: p.nii },
          { label: 'Total operating income', c: c.totalOperatingIncome, p: p.totalOperatingIncome },
          { label: 'Operating profit before provision', c: c.preProvisionProfit, p: p.preProvisionProfit },
          { label: 'Net profit used in ratios', c: c.netProfit, p: p.netProfit, strong: true },
        ],
    BS: [
      ...(ds.entity === 'corporate' ? [{ label: 'Total current assets', c: c.tca, p: p.tca }, { label: 'Total current liabilities', c: c.tcl, p: p.tcl }] : []),
      { label: 'Total assets', c: c.totalAssets, p: p.totalAssets, strong: true },
      { label: 'Total liabilities', c: c.totalLiabilities, p: p.totalLiabilities },
      { label: 'Assets − (liabilities + equity)', c: c.totalAssets - c.totalLiabilities - c.equity, p: p.totalAssets - p.totalLiabilities - p.equity },
    ],
    CF: [{ label: 'Free cash flow', c: c.fcf, p: p.fcf, strong: true }],
    REG: [],
    MKT: [],
  };

  const row = (f: FieldDef) => {
    const src = ds.sources?.[f.key];
    return (
      <tr key={f.key} className="group border-b border-slate-900/[0.04] last:border-0 dark:border-white/[0.03]">
        <td className="py-0.5 pl-5 pr-2 text-[13px]">
          <div className="flex items-center gap-1.5">
            <span className={cx(f.optional && 'text-slate-500 dark:text-slate-400')}>{field(f.key, ds.entity)}</span>
            {f.hint && <span title={f.hint} className="text-slate-300 dark:text-slate-600"><Info size={12} /></span>}
          </div>
        </td>
        <td className="w-44 px-1"><NumberCell pct={f.pct} value={ds.current.v[f.key]} onChange={(v) => dispatch({ type: 'set', period: 'current', key: f.key, value: v })} /></td>
        <td className="w-44 px-1"><NumberCell pct={f.pct} muted value={ds.prior.v[f.key]} onChange={(v) => dispatch({ type: 'set', period: 'prior', key: f.key, value: v })} /></td>
        <td className="w-[30%] max-w-0 truncate py-0.5 pl-3 pr-5 text-[11px] text-slate-400" title={src?.parts?.join('\n') || src?.text}>
          {src ? <>{src.how === 'manual' ? 'Edited' : src.how === 'derived' ? 'Derived: ' : ''}{src.how !== 'manual' && (src.parts && src.parts.length > 1 ? src.parts.join(' + ') : src.text)}{src.page ? ` · p.${src.page}` : ''}</> : ''}
        </td>
      </tr>
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-6 lg:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight">{t('Statements')}</h1>
          <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">{t('Type or correct any figure. Brackets, commas and lakh grouping are accepted. Ratios update instantly.')}{ds.history?.length ? ` · +${ds.history.length} older year(s) in Trends` : ''}</p>
        </div>
        <Button onClick={() => dispatch({ type: 'swap' })}><ArrowLeftRight size={14} /> {t('Swap periods')}</Button>
      </div>

      <Card>
        <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <Field label={t('Company')}><input className={inputCls} value={ds.company} onChange={(e) => dispatch({ type: 'meta', patch: { company: e.target.value } })} /></Field>
          <Field label={t('Entity type')}>
            <select className={inputCls} value={ds.entity} onChange={(e) => dispatch({ type: 'meta', patch: { entity: e.target.value as EntityType } })}>
              {(['corporate', 'bank', 'mfi'] as EntityType[]).map((e) => <option key={e} value={e}>{entityName(e)}</option>)}
            </select>
          </Field>
          <Field label={t('Sector')} hint="Used for sector benchmarks and peer groups.">
            <select className={inputCls} value={ds.sector || ''} onChange={(e) => dispatch({ type: 'meta', patch: { sector: e.target.value || undefined } })}>
              <option value="">—</option>
              {SECTORS.filter((x) => x.entity === ds.entity).map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-[1fr_1.3fr] gap-2">
            <Field label={t('Currency')}><input className={inputCls} value={ds.currency} onChange={(e) => dispatch({ type: 'meta', patch: { currency: e.target.value } })} /></Field>
            <Field label={t('Units')}>
              <select className={inputCls} value={ds.unit} onChange={(e) => dispatch({ type: 'meta', patch: { unit: e.target.value as UnitKey } })}>
                {(Object.keys(UNITS) as UnitKey[]).map((u) => <option key={u} value={u}>{UNITS[u].label}</option>)}
              </select>
            </Field>
          </div>
          <Field label={t('Current period')}><input className={inputCls} value={ds.current.label} onChange={(e) => dispatch({ type: 'label', period: 'current', label: e.target.value })} /></Field>
          <Field label={t('Prior period')}><input className={inputCls} value={ds.prior.label} onChange={(e) => dispatch({ type: 'label', period: 'prior', label: e.target.value })} /></Field>
          <Field label={t('Period length')} hint="Quarterly / half-yearly figures are annualised for turnover & return ratios.">
            <select className={inputCls} value={ds.periodMonths} onChange={(e) => dispatch({ type: 'meta', patch: { periodMonths: Number(e.target.value) } })}>
              {[12, 9, 6, 3].map((m) => <option key={m} value={m}>{m === 12 ? '12 months (annual)' : `${m} months`}</option>)}
            </select>
          </Field>
        </div>
      </Card>

      {groups.map((g) => {
        const fs = fields.filter((f) => f.st === g);
        if (!fs.length) return null;
        return (
          <Card key={g} title={statement(g)} action={g === 'BS' && Math.abs(c.totalAssets - c.totalLiabilities - c.equity) > Math.max(1, c.totalAssets * 0.02) && c.totalAssets ? <Chip tone="amber">{t('Doesn’t balance')}</Chip> : g === 'BS' && c.totalAssets ? <Chip tone="brand">{t('Balances')}</Chip> : undefined}>
            <table className="w-full table-fixed">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2 pl-5 font-semibold">{t('Line item')}</th>
                  <th className="w-44 px-3 py-2 text-right font-semibold">{ds.current.label}</th>
                  <th className="w-44 px-3 py-2 text-right font-semibold">{ds.prior.label}</th>
                  <th className="w-[30%] py-2 pl-3 pr-5 font-semibold">{t('Source')}</th>
                </tr>
              </thead>
              <tbody>
                {fs.map(row)}
                {computed[g].map((x) => (
                  <tr key={x.label} className="bg-white/40 dark:bg-white/[0.03]">
                    <td className={cx('py-1.5 pl-5 text-[13px]', x.strong ? 'font-semibold' : 'text-slate-600 dark:text-slate-300')}>{t(x.label)}</td>
                    <td className={cx('num px-3 text-right text-[13px]', x.strong && 'font-semibold')}>{money(x.c, undefined, Number.isInteger(x.c) ? 0 : 2)}</td>
                    <td className="num px-3 text-right text-[13px] text-slate-500">{money(x.p, undefined, Number.isInteger(x.p) ? 0 : 2)}</td>
                    <td className="pl-3 pr-5 text-[11px] text-slate-400">{t('calculated')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        );
      })}
    </div>
  );
}
