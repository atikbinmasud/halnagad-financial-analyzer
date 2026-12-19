import { useMemo, useRef } from 'react';
import { FileJson, FileSpreadsheet, FileText, FolderOpen, Printer, Save, Trash2, FileDown } from 'lucide-react';
import { Dataset, ENTITY_LABEL } from '../engine/fields';
import { analyze } from '../engine/ratios';
import { runChecks } from '../engine/checks';
import { buildSummary } from '../engine/summary';
import { currencyTag } from '../engine/format';
import { download, excelWorkbook, htmlReport, ratiosCsv, slug } from '../export/exporters';
import { confirmDiscard, LIBRARY_LIMIT, readLibrary, removeFromLibrary, saveToLibrary, type Action, type State } from './store';
import { Button, Card, Chip, Empty } from './components';
import { useState } from 'react';
import { useT } from './i18n';
import { useAnalysis } from './useAnalysis';

export function ReportView({ state, notify }: { state: State; notify: (m: string) => void }) {
  const ds = state.ds;
  const { t, entity } = useT();
  const { a } = useAnalysis(ds);
  const checks = useMemo(() => runChecks(ds), [ds]);
  const blocks = useMemo(() => buildSummary(ds, a, checks), [ds, a, checks]);

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-6 lg:p-8">
      <div className="no-print flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight">{t('Report & export')}</h1>
          <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">{t('Executive brief generated from the current figures.')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => window.print()}><Printer size={14} /> {t('Print / Save as PDF')}</Button>
          <Button onClick={async () => { download(`${slug(ds)}_analysis.xlsx`, await excelWorkbook(ds, a), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); notify('Excel workbook saved to Downloads.'); }}><FileSpreadsheet size={14} /> Excel</Button>
          <Button onClick={() => { download(`${slug(ds)}_report.html`, htmlReport(ds, a), 'text/html'); notify('HTML report saved to Downloads.'); }}><FileText size={14} /> HTML</Button>
          <Button onClick={() => { download(`${slug(ds)}_ratios.csv`, ratiosCsv(ds, a), 'text/csv'); notify('CSV saved to Downloads.'); }}><FileDown size={14} /> CSV</Button>
        </div>
      </div>

      <Card>
        <div className="space-y-6 p-7">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.15em] text-brand-700 dark:text-brand-400">{t('Executive financial brief')}</div>
            <h2 className="mt-1 font-[family-name:var(--font-display)] text-xl font-semibold">{ds.company}</h2>
            <div className="mt-1 text-[13px] text-slate-500">{entity(ds.entity)} · {ds.current.label} vs {ds.prior.label} · {currencyTag(ds)}</div>
          </div>
          {blocks.map((b) => (
            <section key={b.heading}>
              <h3 className="mb-1.5 text-[13px] font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">{b.heading}</h3>
              <ul className="list-disc space-y-1 pl-5 text-[13.5px] leading-relaxed text-slate-700 dark:text-slate-300">
                {b.body.map((l) => <li key={l}>{l}</li>)}
              </ul>
            </section>
          ))}
        </div>
      </Card>
    </div>
  );
}

export function LibraryView({ state, dispatch, notify }: { state: State; dispatch: (a: Action) => void; notify: (m: string) => void }) {
  const { t, entity } = useT();
  const [lib, setLib] = useState(readLibrary);
  const fileRef = useRef<HTMLInputElement>(null);
  const open = (ds: Dataset) => { if (confirmDiscard(state)) dispatch({ type: 'load', ds: structuredClone(ds), outcome: null, tab: 'dashboard' }); };
  const save = () => {
    const r = saveToLibrary(state.ds);
    if (!r.ok) { notify('Couldn’t save: storage on this PC is full. Remove some saved companies or export a case file.'); return; }
    setLib(r.lib);
    dispatch({ type: 'clean' });
    const extra = r.dropped.length ? ` Oldest entry “${r.dropped[0].ds.company}” was removed (limit ${LIBRARY_LIMIT}).` : '';
    notify(`${r.replaced ? 'Updated' : 'Saved'} “${state.ds.company}”.${extra}`);
  };
  const remove = (id: string, name: string) => {
    if (window.confirm(`Remove “${name}” from saved companies? This cannot be undone.`)) setLib(removeFromLibrary(id));
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-6 lg:p-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight">{t('Saved companies')}</h1>
          <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">{t('Saved on this computer. Export a case file (.json) to share it or move it to another PC.')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={save}><Save size={14} /> {t('Save current')}</Button>
          <Button onClick={() => { download(`${slug(state.ds)}.halnagad.json`, JSON.stringify({ app: 'halnagad', version: 1, dataset: state.ds }, null, 1), 'application/json'); dispatch({ type: 'clean' }); }}><FileJson size={14} /> {t('Export case file')}</Button>
          <Button onClick={() => fileRef.current?.click()}><FolderOpen size={14} /> {t('Open case file')}</Button>
          <input ref={fileRef} type="file" accept=".json" className="hidden" onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            try {
              const j = JSON.parse(await f.text());
              const ds: Dataset = j?.dataset ?? j;
              const ok = (p: unknown) => !!p && typeof p === 'object' && typeof (p as { v?: unknown }).v === 'object' && (p as { v?: unknown }).v !== null;
              if (!ds || !ok(ds.current) || !ok(ds.prior)) throw new Error('this is not a Halnagad case file');
              ds.company = ds.company || f.name.replace(/\.halnagad\.json$|\.json$/i, '');
              ds.current.label = ds.current.label || 'Current';
              ds.prior.label = ds.prior.label || 'Prior';
              ds.entity = ds.entity || 'corporate';
              ds.unit = ds.unit || '1';
              ds.periodMonths = ds.periodMonths || 12;
              open(ds);
            } catch (err) { notify(`Couldn’t open: ${(err as Error).message}`); }
          }} />
        </div>
      </div>
      <Card>
        {lib.length === 0 ? (
          <Empty icon={<Save size={20} />} title={t('Nothing saved yet')}>Analyse a company and press “Save current” to keep it here.</Empty>
        ) : (
          <ul className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.05]">
            {lib.map((e) => {
              const sc = analyze(e.ds).healthScore;
              return (
                <li key={e.id} className="flex items-center gap-4 px-5 py-3">
                  <button className="min-w-0 flex-1 text-left" onClick={() => open(e.ds)}>
                    <div className="truncate text-[13.5px] font-medium hover:text-brand-700 dark:hover:text-brand-400">{e.ds.company}</div>
                    <div className="text-[12px] text-slate-500">{entity(e.ds.entity)}{e.ds.sector ? ` · ${e.ds.sector}` : ''} · {e.ds.current.label} vs {e.ds.prior.label} · saved {new Date(e.savedAt).toLocaleDateString()}</div>
                  </button>
                  {sc !== null && <Chip tone={sc >= 70 ? 'brand' : sc >= 45 ? 'amber' : 'rose'}>Health {sc}</Chip>}
                  <Button size="sm" variant="danger" onClick={() => remove(e.id, e.ds.company)} title="Remove"><Trash2 size={13} /></Button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
