import { useMemo, useState } from 'react';
import { Calculator, Info } from 'lucide-react';
import { dcf, defaultDcf, DcfInputs, pbValue, sensitivity, justifiedPB } from '../engine/valuation';
import { compact, currencyTag, nfmt } from '../engine/format';
import { unitMult } from '../engine/derive';
import { val } from '../engine/fields';
import type { State } from './store';
import { Card, cx, Empty, Field, inputCls } from './components';
import { useT } from './i18n';

function PctInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="relative">
      <input type="number" step="0.5" className={`${inputCls} pr-7`} value={Math.round(value * 1000) / 10} onChange={(e) => onChange(Number(e.target.value) / 100)} />
      <span className="absolute right-3 top-2 text-[13px] text-slate-400">%</span>
    </div>
  );
}

export function ValuationView({ state }: { state: State }) {
  const ds = state.ds;
  const { t } = useT();
  const [inp, setInp] = useState<DcfInputs>(() => defaultDcf(ds));
  const [pb, setPb] = useState({ coe: 0.14, g: 0.05 });
  const set = (p: Partial<DcfInputs>) => setInp({ ...inp, ...p });
  const r = useMemo(() => dcf(ds, inp), [ds, inp]);
  const pbv = useMemo(() => pbValue(ds, pb.coe, pb.g), [ds, pb]);
  const cur = ds.currency;
  const fmtPs = (v: number | null) => (v === null || !isFinite(v) ? '—' : `${cur} ${nfmt.nf2.format(v)}`);
  const shares = val(ds.current, 'sharesOutstanding');

  if (ds.entity === 'mfi') {
    return <div className="mx-auto max-w-4xl p-8"><Card><Empty icon={<Info size={20} />} title={t('Valuation')}>Microfinance NGOs have no listed shares, so equity valuation does not apply. Use the sustainability (OSS) and asset-quality ratios instead.</Empty></Card></div>;
  }

  const waccs = [-0.02, -0.01, 0, 0.01, 0.02].map((d) => Math.round((inp.costOfEquity + d) * 1000) / 1000);
  const gs = [-0.01, -0.005, 0, 0.005, 0.01].map((d) => Math.round((inp.terminalGrowth + d) * 1000) / 1000);
  const grid = sensitivity(waccs, gs, (rr, gg) => dcf(ds, { ...inp, costOfEquity: rr, terminalGrowth: gg }).perShare);
  const coes = [-0.02, -0.01, 0, 0.01, 0.02].map((d) => Math.round((pb.coe + d) * 1000) / 1000);
  const pgs = [-0.02, -0.01, 0, 0.01, 0.02].map((d) => Math.round((pb.g + d) * 1000) / 1000);
  const pbGrid = sensitivity(coes, pgs, (c, g) => { const x = justifiedPB(pbv.roe, c, g); return x !== null && pbv.navps !== null ? x * pbv.navps : null; });
  const tone = (v: number | null, price: number) => (v === null || !price ? '' : v >= price ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400');

  const SensTable = ({ rows, cols, data, rowLabel, colLabel, price }: { rows: number[]; cols: number[]; data: (number | null)[][]; rowLabel: string; colLabel: string; price: number }) => (
    <div className="overflow-x-auto">
      <table className="w-full text-[12.5px]">
        <thead>
          <tr className="text-[11px] text-slate-500"><th className="px-4 py-2 text-left font-semibold">{rowLabel} ↓ · {colLabel} →</th>{cols.map((c) => <th key={c} className="num px-3 py-2 text-right font-semibold">{(c * 100).toFixed(1)}%</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((rv, i) => (
            <tr key={rv} className="border-t border-slate-900/[0.06] dark:border-white/[0.05]">
              <td className="num px-4 py-1.5 font-semibold text-slate-500">{(rv * 100).toFixed(1)}%</td>
              {cols.map((c, j) => <td key={c} className={cx('num px-3 py-1.5 text-right', tone(data[i][j], price), i === 2 && j === 2 && 'bg-brand-50 font-semibold dark:bg-brand-400/10')}>{data[i][j] === null ? '—' : nfmt.nf2.format(data[i][j]!)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="mx-auto max-w-[1300px] space-y-5 p-6 lg:p-8">
      <div>
        <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight">{t('Valuation')}</h1>
        <p className="mt-1 text-[13px] text-slate-500">{ds.company} · {currencyTag(ds)} · intrinsic value estimates for discussion, not investment advice.</p>
      </div>
      {!shares && <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[13px] text-amber-800 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-200"><Info size={15} /> Enter the number of shares (and optionally the market price) in Statements → Market data to get per-share values.</div>}

      {ds.entity === 'corporate' && (
        <Card title={<span className="flex items-center gap-2"><Calculator size={15} /> {t('Discounted cash flow (equity)')}</span>} subtitle="Free cash flow to equity ≈ operating cash flow − capex (already after interest & tax), discounted at the cost of equity.">
          <div className="grid gap-5 p-5 lg:grid-cols-[320px_1fr]">
            <div className="space-y-3">
              <Field label={`${t('Base cash flow (OCF − CapEx)')} · ${currencyTag(ds)}`}><input type="number" className={inputCls} value={inp.baseCashFlow} onChange={(e) => set({ baseCashFlow: Number(e.target.value) })} /></Field>
              <Field label={t('Growth, years 1–5')}><PctInput value={inp.growth} onChange={(v) => set({ growth: v })} /></Field>
              <Field label={t('Terminal growth')}><PctInput value={inp.terminalGrowth} onChange={(v) => set({ terminalGrowth: v })} /></Field>
              <Field label={t('Cost of equity')} hint="Risk-free (BD treasury) + equity risk premium."><PctInput value={inp.costOfEquity} onChange={(v) => set({ costOfEquity: v })} /></Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label={t('Shares outstanding')}><input type="number" className={inputCls} value={inp.shares} onChange={(e) => set({ shares: Number(e.target.value) })} /></Field>
                <Field label={`${t('Market price')} (${cur})`}><input type="number" className={inputCls} value={inp.price} onChange={(e) => set({ price: Number(e.target.value) })} /></Field>
              </div>
            </div>
            <div className="space-y-4">
              {r.error ? <div className="rounded-lg bg-rose-50 p-3 text-[13px] text-rose-700 dark:bg-rose-400/10 dark:text-rose-300">{r.error}</div> : (
                <div className="grid gap-3 sm:grid-cols-4">
                  {[[t('Equity value'), compact(r.equityValue, ds)], [t('Value per share'), fmtPs(r.perShare)], [r.upside !== null && r.upside < 0 ? t('Downside') : t('Upside'), r.upside === null ? '—' : `${r.upside >= 0 ? '+' : '−'}${(Math.abs(r.upside) * 100).toFixed(1)}%`], [t('Terminal value share'), `${(r.terminalShare * 100).toFixed(0)}%`]].map(([l, v]) => (
                    <div key={l} className="glass-field rounded-2xl p-3"><div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">{l}</div><div className="num mt-1 text-[18px] font-semibold">{v}</div></div>
                  ))}
                </div>
              )}
              {!r.error && (
                <table className="w-full text-[12.5px]">
                  <thead><tr className="text-[11px] text-slate-500"><th className="py-1 text-left">Year</th>{r.flows.map((f) => <th key={f.year} className="num py-1 text-right">{f.year}</th>)}<th className="py-1 text-right">Terminal</th></tr></thead>
                  <tbody>
                    <tr><td className="py-1 text-slate-500">Cash flow</td>{r.flows.map((f) => <td key={f.year} className="num py-1 text-right">{nfmt.nf0.format(f.cf)}</td>)}<td className="num py-1 text-right">{nfmt.nf0.format(r.terminalValue)}</td></tr>
                    <tr><td className="py-1 text-slate-500">Present value</td>{r.flows.map((f) => <td key={f.year} className="num py-1 text-right">{nfmt.nf0.format(f.pv)}</td>)}<td className="num py-1 text-right">{nfmt.nf0.format(r.pvTerminal)}</td></tr>
                  </tbody>
                </table>
              )}
              {inp.shares > 0 && !r.error && (
                <div><div className="mb-1 text-[12px] font-semibold">{t('Sensitivity: value per share')} ({cur})</div><SensTable rows={waccs} cols={gs} data={grid} rowLabel={t('Cost of equity')} colLabel={t('Terminal growth')} price={inp.price} /></div>
              )}
              {r.terminalShare > 0.75 && !r.error && <p className="text-[11.5px] text-amber-700 dark:text-amber-300">Over 75% of value comes from the terminal value; the result is very sensitive to long-run assumptions.</p>}
            </div>
          </div>
        </Card>
      )}

      <Card title={t('Justified price-to-book')} subtitle={ds.entity === 'bank' ? 'The standard valuation for banks: P/B = (ROE − g) / (cost of equity − g), applied to NAV per share.' : 'Cross-check: P/B = (ROE − g) / (cost of equity − g), applied to NAV per share.'}>
        <div className="grid gap-5 p-5 lg:grid-cols-[320px_1fr]">
          <div className="space-y-3">
            <Field label={t('Cost of equity')}><PctInput value={pb.coe} onChange={(v) => setPb({ ...pb, coe: v })} /></Field>
            <Field label={t('Terminal growth')}><PctInput value={pb.g} onChange={(v) => setPb({ ...pb, g: v })} /></Field>
            <div className="text-[12px] text-slate-500">{t('Return on equity (ROE)')}: <b className="num text-slate-800 dark:text-slate-100">{(pbv.roe * 100).toFixed(2)}%</b> · {t('NAV per share')}: <b className="num text-slate-800 dark:text-slate-100">{fmtPs(pbv.navps)}</b></div>
          </div>
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              {[[t('Justified P/B'), pbv.pb === null ? '—' : `${pbv.pb.toFixed(2)}x`], [t('Value per share'), fmtPs(pbv.perShare)], [pbv.upside !== null && pbv.upside < 0 ? t('Downside') : t('Upside'), pbv.upside === null ? '—' : `${pbv.upside >= 0 ? '+' : '−'}${(Math.abs(pbv.upside) * 100).toFixed(1)}%`]].map(([l, v]) => (
                <div key={l} className="glass-field rounded-2xl p-3"><div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">{l}</div><div className="num mt-1 text-[18px] font-semibold">{v}</div></div>
              ))}
            </div>
            {pbv.navps !== null && <div><div className="mb-1 text-[12px] font-semibold">{t('Sensitivity: value per share')} ({cur})</div><SensTable rows={coes} cols={pgs} data={pbGrid} rowLabel={t('Cost of equity')} colLabel={t('Terminal growth')} price={pbv.price} /></div>}
            {pbv.roe <= pb.g && <p className="text-[11.5px] text-amber-700 dark:text-amber-300">ROE is at or below the growth rate, so the model implies value below book.</p>}
          </div>
        </div>
      </Card>
      <p className="text-[11px] text-slate-400">Per-share values use {ds.unit === '1' ? 'actual amounts' : `figures × ${unitMult(ds).toLocaleString()}`} ÷ shares outstanding.</p>
    </div>
  );
}
