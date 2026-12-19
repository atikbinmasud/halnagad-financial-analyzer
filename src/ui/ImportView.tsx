import { useCallback, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, Building2, ClipboardPaste, FileUp, Landmark, Loader2, ScanText, Sparkles, Users, Check, FileSpreadsheet, FileText, FileCode2, Lock } from 'lucide-react';
import { Dataset, ENTITY_LABEL, EntityType, FieldKey, fieldsFor, UNITS, UnitKey } from '../engine/fields';
import { SAMPLES } from '../engine/samples';
import { money } from '../engine/format';
import { importPastedText, ImportOutcome, PdfPasswordError, remap } from '../import';
import { importAndMerge, runImport, runOcr } from './importClient';
import { useT } from './i18n';
import { confirmDiscard, type Action, type State } from './store';
import { Button, Card, Chip, cx, Field, inputCls, Modal, Progress, Segmented } from './components';

const ACCEPT = '.pdf,.xlsx,.xlsm,.xlsb,.xls,.ods,.fods,.csv,.tsv,.txt,.prn,.docx,.doc,.rtf,.html,.htm,.xhtml,.xml,.xbrl';
const NATURAL: FieldKey[] = ['netProfitReported', 'equity', 'retainedEarnings', 'ocf', 'otherIncome'];

type EntityChoice = 'auto' | EntityType;

export function ImportView({ state, dispatch, notify }: { state: State; dispatch: (a: Action) => void; notify: (m: string) => void }) {
  const [entity, setEntity] = useState<EntityChoice>('auto');
  const [busy, setBusy] = useState<{ p: number; msg: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [pwd, setPwd] = useState<{ file: File; wrong: boolean } | null>(null);
  const [pwdText, setPwdText] = useState('');
  const [paste, setPaste] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const outcome = state.outcome;
  const { t, entity: entityName } = useT();

  const accept = useCallback((o: ImportOutcome) => {
    dispatch({ type: 'load', ds: o.result.dataset, outcome: o, tab: 'import' });
    notify(`Imported ${o.result.matches.length} line items. Review them below.`);
  }, [dispatch, notify]);

  const handleFile = useCallback(async (file: File, password?: string) => {
    setError(null);
    setBusy({ p: 0.01, msg: `Opening ${file.name}…` });
    try {
      const data = await file.arrayBuffer();
      const o = await runImport({ name: file.name, data, entity: entity === 'auto' ? undefined : entity, password, onProgress: (p, msg) => setBusy({ p, msg }) });
      accept(o);
    } catch (e) {
      if (e instanceof PdfPasswordError) { setPwd({ file, wrong: e.incorrect }); setPwdText(''); }
      else setError((e as Error).message || String(e));
    } finally {
      setBusy(null);
    }
  }, [entity, accept]);

  const handleFiles = useCallback(async (files: File[]) => {
    if (!confirmDiscard(state)) return;
    if (files.length === 1) return handleFile(files[0]);
    setError(null);
    setBusy({ p: 0.01, msg: `Reading ${files.length} reports…` });
    try {
      const { ds, years, outcomes } = await importAndMerge(files, { entity: entity === 'auto' ? undefined : entity, onProgress: (p, msg) => setBusy({ p, msg }) });
      dispatch({ type: 'load', ds, outcome: outcomes[outcomes.length - 1], tab: 'import' });
      notify(`Merged ${files.length} reports into ${years.length} years: ${years.join(', ')}.`);
    } catch (e) {
      setError((e as Error).message || String(e));
    } finally {
      setBusy(null);
    }
  }, [entity, handleFile, dispatch, notify, state]);

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDrag(false);
    const fs = Array.from(e.dataTransfer.files || []);
    if (fs.length) handleFiles(fs);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 lg:p-8" onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-semibold tracking-tight">{t('Import financial statements')}</h1>
          <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">{t('Annual & quarterly reports, bank and MFI accounts, ERP and Excel exports. Files never leave this computer.')}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{t('Entity')}</span>
          <Segmented<EntityChoice> value={entity} onChange={setEntity} options={[{ value: 'auto', label: t('Auto-detect') }, { value: 'corporate', label: t('Company') }, { value: 'bank', label: t('Bank / NBFI') }, { value: 'mfi', label: t('MFI') }]} />
        </div>
      </div>

      <div
        onClick={() => !busy && fileRef.current?.click()}
        className={cx(
          'group relative cursor-pointer overflow-hidden rounded-[22px] border-2 border-dashed px-6 py-10 text-center transition',
          drag ? 'border-brand-500 bg-brand-50/70 dark:bg-brand-500/10' : 'border-slate-400/40 bg-white/35 hover:border-brand-400 hover:bg-brand-50/40 dark:border-white/15 dark:bg-white/[0.03] dark:hover:border-brand-500/60',
        )}
      >
        <input ref={fileRef} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => { const fs = Array.from(e.target.files || []); if (fs.length) handleFiles(fs); e.target.value = ''; }} />
        {busy ? (
          <div className="mx-auto max-w-sm space-y-3">
            <Loader2 className="mx-auto animate-spin text-brand-600" size={28} />
            <div className="text-sm font-medium">{busy.msg}</div>
            <Progress value={busy.p} />
          </div>
        ) : (
          <>
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-brand-700 text-white shadow-lg shadow-brand-900/20 dark:bg-brand-500 dark:text-brand-950"><FileUp size={22} /></div>
            <div className="text-[15px] font-semibold">{t('Drop statements here, or click to browse')}</div>
            <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{t('The figures are found and mapped automatically. You review every number before it is used.')} {t('Select several reports of the same company to build a multi-year history.')}</div>
            <div className="mt-5 flex flex-wrap justify-center gap-1.5">
              {[
                [<FileText size={12} key="a" />, 'PDF · digital, secured or scanned (OCR)'],
                [<FileSpreadsheet size={12} key="b" />, 'Excel .xlsx · .xls (97-2003) · .ods · CSV'],
                [<FileText size={12} key="c" />, 'Word .docx · .doc · RTF · TXT'],
                [<FileCode2 size={12} key="d" />, 'XBRL · iXBRL · HTML · Tally XML'],
              ].map(([i, t]) => <Chip key={String(t)}>{i}{t}</Chip>)}
            </div>
          </>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-[13px] text-rose-800 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-200">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" /> <div><b>Couldn’t read that file.</b> {error}</div>
        </div>
      )}

      {!outcome && (
        <div className="grid gap-4 md:grid-cols-[1fr_1.4fr]">
          <Card title={t('Paste a statement')} subtitle={t('Copy rows from a PDF, web page (DSE, company site) or spreadsheet.')}>
            <div className="p-5"><Button onClick={() => setPaste(true)}><ClipboardPaste size={15} /> {t('Paste statement text')}</Button></div>
          </Card>
          <Card title={t('Try a sample')} subtitle={t('Fictional datasets to explore the analysis.')}>
            <div className="grid gap-2 p-4 sm:grid-cols-3">
              {SAMPLES.map((s) => (
                <button key={s.company} onClick={() => { if (confirmDiscard(state)) dispatch({ type: 'load', ds: structuredClone(s), outcome: null, tab: 'dashboard' }); }} className="glass-field rounded-2xl p-3 text-left transition hover:border-brand-400 hover:bg-[var(--glass-hover)]">
                  <div className="mb-1 text-slate-500">{s.entity === 'bank' ? <Landmark size={16} /> : s.entity === 'mfi' ? <Users size={16} /> : <Building2 size={16} />}</div>
                  <div className="text-[12px] font-semibold leading-snug">{s.company.replace(/ \(sample.*\)/, '')}</div>
                  <div className="text-[11px] text-slate-500">{entityName(s.entity)}</div>
                </button>
              ))}
            </div>
          </Card>
        </div>
      )}

      {outcome && <Review outcome={outcome} ds={state.ds} dirty={state.dirty} dispatch={dispatch} notify={notify} onPaste={() => setPaste(true)} />}

      <Modal open={!!pwd} onClose={() => setPwd(null)} title={<span className="flex items-center gap-2"><Lock size={15} /> Password required</span>}>
        <form onSubmit={(e) => { e.preventDefault(); if (pwd) { const f = pwd.file; setPwd(null); handleFile(f, pwdText); } }} className="space-y-4">
          <p className="text-[13px] text-slate-600 dark:text-slate-300">{pwd?.wrong ? 'That password didn’t work. Try again.' : `“${pwd?.file.name}” is protected with an open password.`} The password is only used to open the file on this computer.</p>
          <input autoFocus type="password" className={inputCls} value={pwdText} onChange={(e) => setPwdText(e.target.value)} placeholder="PDF password" />
          <div className="flex justify-end gap-2"><Button onClick={() => setPwd(null)}>Cancel</Button><Button type="submit" variant="primary">Open</Button></div>
        </form>
      </Modal>

      <Modal open={paste} onClose={() => setPaste(false)} title={t('Paste statement text')} width="max-w-3xl">
        <div className="space-y-3">
          <textarea autoFocus value={pasteText} onChange={(e) => setPasteText(e.target.value)} rows={14} className={cx(inputCls, 'h-auto py-2 font-mono text-xs')} placeholder={'Statement of Profit or Loss for the year ended 30 June 2025\nParticulars          Notes   2024-25        2023-24\nRevenue               21    56,40,00,000   48,20,00,000\nCost of sales         22   (41,20,00,000) (35,90,00,000)\n…'} />
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-slate-500">Bengali digits, lakh grouping, brackets and “-” for nil are understood.</span>
            <div className="flex gap-2"><Button onClick={() => setPaste(false)}>Cancel</Button><Button variant="primary" disabled={!pasteText.trim()} onClick={() => { if (!confirmDiscard(state)) return; const o = importPastedText(pasteText, entity === 'auto' ? undefined : entity); setPaste(false); accept(o); }}>Analyze text</Button></div>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function parsePages(s: string, max: number): number[] {
  const out = new Set<number>();
  for (const part of s.split(/[,\s]+/).filter(Boolean)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part);
    if (!m) continue;
    const a = Number(m[1]), b = Number(m[2] ?? m[1]);
    for (let p = Math.min(a, b); p <= Math.max(a, b) && p <= max; p++) if (p >= 1) out.add(p);
  }
  return [...out].sort((x, y) => x - y);
}
function compressPages(p: number[]): string {
  const out: string[] = [];
  for (let i = 0; i < p.length; i++) {
    let j = i;
    while (j + 1 < p.length && p[j + 1] === p[j] + 1) j++;
    out.push(i === j ? `${p[i]}` : `${p[i]}-${p[j]}`);
    i = j;
  }
  return out.join(', ');
}

function Review({ outcome, ds, dirty, dispatch, notify, onPaste }: { outcome: ImportOutcome; ds: Dataset; dirty: boolean; dispatch: (a: Action) => void; notify: (m: string) => void; onPaste: () => void }) {
  const r = outcome.result;
  const meta = r.meta;
  const cand = outcome.ocrCandidates || [];
  const [ocrPages, setOcrPages] = useState(() => compressPages(cand.slice(0, 40)));
  const [bangla, setBangla] = useState(false);
  const [ocr, setOcr] = useState<{ done: number; total: number; msg: string } | null>(null);
  const stopRef = useRef(false);
  const [showAllUnmatched, setShowAllUnmatched] = useState(false);
  const { t, field, entity: entityName } = useT();
  const yearRef = useRef<HTMLInputElement>(null);
  const [adding, setAdding] = useState(false);
  const addYears = async (files: File[]) => {
    setAdding(true);
    try {
      const { ds: merged, years } = await importAndMerge(files, { base: ds });
      dispatch({ type: 'load', ds: merged, keepDirty: true });
      notify(`${years.length} years: ${years.join(', ')}. See Trends.`);
    } catch (e) { notify(`Couldn’t add: ${(e as Error).message}`); } finally { setAdding(false); }
  };

  const changeEntity = (e: EntityType) => {
    if (!confirmDiscard({ dirty, ds })) return;
    const o = remap(outcome, e, undefined, ds.unit);
    dispatch({ type: 'load', ds: o.result.dataset, outcome: o });
    notify(`${entityName(e)} ✓`);
  };

  const doOcr = async () => {
    const pages = parsePages(ocrPages, meta.pages || 9999);
    if (!pages.length) return;
    if (!confirmDiscard({ dirty, ds })) return;
    stopRef.current = false;
    setOcr({ done: 0, total: pages.length, msg: 'Starting…' });
    try {
      const rows = await runOcr(outcome, pages, bangla ? ['eng', 'ben'] : ['eng'], (done, total, msg) => setOcr({ done, total, msg }), () => stopRef.current);
      const o = remap(outcome, ds.entity, rows, ds.unit);
      o.result.meta.ocrPages = pages;
      o.ocrCandidates = cand.filter((p) => !pages.includes(p));
      dispatch({ type: 'load', ds: o.result.dataset, outcome: o });
      notify(`OCR read ${rows.length} lines from ${pages.length} page(s). ${o.result.matches.length} line items mapped.`);
    } catch (e) {
      notify(`OCR failed: ${(e as Error).message}`);
    } finally {
      setOcr(null);
    }
  };

  const assign = (rowIdx: number, key: FieldKey) => {
    const row = r.unmatched.find((u) => u.idx === rowIdx);
    if (!row) return;
    let [c, p] = [row.values[0] ?? 0, row.values[1] ?? 0];
    if (meta.reversedColumns && row.values.length >= 2) [c, p] = [p, c];
    if (!NATURAL.includes(key)) { c = Math.abs(c); p = Math.abs(p); }
    dispatch({ type: 'assign', key, cur: c, pri: p, source: { text: row.label, page: row.page, how: 'manual' } });
    notify(`“${field(key, ds.entity)}” ← “${row.label}”`);
  };

  const matchedKeys = new Set(Object.keys(ds.sources || {}));
  const unmatched = showAllUnmatched ? r.unmatched : r.unmatched.slice(0, 25);
  const fieldOptions = fieldsFor(ds.entity);

  return (
    <div className="space-y-5">
      <Card>
        <div className="grid gap-5 p-5 md:grid-cols-[1.3fr_1fr]">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Check size={18} className="text-brand-600" />
              <h2 className="text-[15px] font-semibold">{meta.fileName || 'Pasted text'}</h2>
              <Chip>{meta.format}</Chip>
              {meta.pages ? <Chip>{meta.pages} pages</Chip> : null}
              {meta.ocrPages?.length ? <Chip tone="sky"><ScanText size={11} /> OCR on {meta.ocrPages.length} page(s)</Chip> : null}
            </div>
            <p className="mt-2 text-[13px] text-slate-600 dark:text-slate-300">
              <b className="text-slate-900 dark:text-white">{r.matches.length}</b> line items mapped
              {meta.sectionsFound.length ? <> from {meta.sectionsFound.filter((s) => ['BS', 'IS', 'CF'].includes(s)).map((s) => ({ BS: 'balance sheet', IS: 'income statement', CF: 'cash flow' }[s as 'BS'])).join(', ') || 'the document'}</> : null}.
              {meta.company ? <> Company: <b>{meta.company}</b>.</> : null}
            </p>
            {r.warnings.length > 0 && (
              <ul className="mt-3 space-y-1.5">
                {r.warnings.map((w) => <li key={w} className="flex gap-2 text-[12px] text-amber-800 dark:text-amber-200"><AlertTriangle size={13} className="mt-0.5 shrink-0" />{w}</li>)}
              </ul>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('Entity type')}>
              <select className={inputCls} value={ds.entity} onChange={(e) => changeEntity(e.target.value as EntityType)}>
                {(['corporate', 'bank', 'mfi'] as EntityType[]).map((e) => <option key={e} value={e}>{entityName(e)}{meta.entityAuto && meta.entity === e ? ' ✓' : ''}</option>)}
              </select>
            </Field>
            <Field label={t('Figures are in')}>
              <select className={inputCls} value={ds.unit} onChange={(e) => dispatch({ type: 'meta', patch: { unit: e.target.value as UnitKey } })}>
                {(Object.keys(UNITS) as UnitKey[]).map((u) => <option key={u} value={u}>{UNITS[u].label}{meta.unit === u && meta.unitEvidence ? ' (detected)' : ''}</option>)}
              </select>
            </Field>
            <Field label={t('Current period')}><input className={inputCls} value={ds.current.label} onChange={(e) => dispatch({ type: 'label', period: 'current', label: e.target.value })} /></Field>
            <Field label={t('Prior period')}><input className={inputCls} value={ds.prior.label} onChange={(e) => dispatch({ type: 'label', period: 'prior', label: e.target.value })} /></Field>
            <div className="col-span-2 flex flex-wrap gap-2 pt-1">
              <Button variant="primary" onClick={() => dispatch({ type: 'tab', tab: 'dashboard' })}>{t('View analysis')} <ArrowRight size={14} /></Button>
              <Button onClick={() => dispatch({ type: 'tab', tab: 'statements' })}>{t('Edit statements')}</Button>
              <Button variant="ghost" onClick={() => dispatch({ type: 'swap' })} title="Use if current and prior columns came out the wrong way round">{t('Swap periods')}</Button>
              <input ref={yearRef} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => { const fs = Array.from(e.target.files || []); if (fs.length) addYears(fs); e.target.value = ''; }} />
              <Button variant="ghost" disabled={adding} onClick={() => yearRef.current?.click()} title="Import older reports of the same company to build a multi-year history">{adding ? <Loader2 size={14} className="animate-spin" /> : null}{t('Add another year')}</Button>
            </div>
          </div>
        </div>
      </Card>

      {cand.length > 0 && (
        <Card title={<span className="flex items-center gap-2"><ScanText size={15} /> {t('Scanned pages found')}</span>} subtitle={`${cand.length} page(s) have no text layer. OCR reads them with the built-in offline engine (≈2–5 s per page).`}>
          <div className="flex flex-wrap items-end gap-3 p-5">
            <div className="min-w-[220px] flex-1"><Field label={t('Pages to read')} hint={`Candidates: ${compressPages(cand)}`}><input className={inputCls} value={ocrPages} onChange={(e) => setOcrPages(e.target.value)} disabled={!!ocr} /></Field></div>
            <label className="flex h-9 items-center gap-2 text-[13px]"><input type="checkbox" checked={bangla} onChange={(e) => setBangla(e.target.checked)} disabled={!!ocr} /> {t('Include Bangla text')}</label>
            {ocr ? (
              <div className="flex min-w-[260px] flex-1 items-center gap-3">
                <div className="flex-1"><div className="mb-1 text-xs">{ocr.msg}</div><Progress value={ocr.total ? ocr.done / ocr.total : 0} /></div>
                <Button size="sm" onClick={() => { stopRef.current = true; }}>{t('Stop')}</Button>
              </div>
            ) : (
              <Button variant="primary" onClick={doOcr}><Sparkles size={14} /> {t('Run OCR')}</Button>
            )}
          </div>
        </Card>
      )}

      <Card title={t('Mapped line items')} subtitle="Every number below came from the document. Click “Edit statements” to change any of them.">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-slate-900/[0.06] text-left text-[11px] uppercase tracking-wider text-slate-500 dark:border-white/[0.06]">
                <th className="px-5 py-2 font-semibold">{t('Halnagad field')}</th>
                <th className="px-3 py-2 text-right font-semibold">{ds.current.label}</th>
                <th className="px-3 py-2 text-right font-semibold">{ds.prior.label}</th>
                <th className="px-5 py-2 font-semibold">{t('Found as')}</th>
              </tr>
            </thead>
            <tbody>
              {fieldOptions.filter((f) => matchedKeys.has(f.key)).map((f) => {
                const src = ds.sources?.[f.key];
                return (
                  <tr key={f.key} className="border-b border-slate-900/[0.04] last:border-0 hover:bg-white/40 dark:border-white/[0.03] dark:hover:bg-white/[0.02]">
                    <td className="px-5 py-2">{field(f.key, ds.entity)}</td>
                    <td className="num px-3 py-2 text-right">{money(ds.current.v[f.key] ?? null)}</td>
                    <td className="num px-3 py-2 text-right text-slate-500">{money(ds.prior.v[f.key] ?? null)}</td>
                    <td className="px-5 py-2 text-[12px] text-slate-500 dark:text-slate-400">
                      <span className="mr-1.5"><Chip tone={src?.how === 'derived' ? 'amber' : src?.how === 'manual' ? 'sky' : src?.how === 'sum' ? 'brand' : 'slate'}>{src?.how === 'sum' ? 'sum' : src?.how === 'derived' ? 'derived' : src?.how === 'manual' ? 'manual' : src?.how === 'xbrl' ? 'XBRL tag' : 'line'}</Chip></span>
                      <span title={src?.parts?.join('\n')}>{src?.parts && src.parts.length > 1 ? src.parts.join(' + ') : src?.text}</span>
                      {src?.page ? <span className="ml-1 text-slate-400">· p.{src.page}</span> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {r.unmatched.length > 0 && (
        <Card title={t('Lines not used')} subtitle="Lines with numbers that weren’t mapped. Assign any that matter: the value is applied to both periods." action={r.unmatched.length > 25 ? <Button size="sm" variant="ghost" onClick={() => setShowAllUnmatched(!showAllUnmatched)}>{showAllUnmatched ? 'Show fewer' : `Show all ${r.unmatched.length}`}</Button> : undefined}>
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full text-[13px]">
              <tbody>
                {unmatched.map((u) => (
                  <tr key={u.idx} className="border-b border-slate-900/[0.04] last:border-0 dark:border-white/[0.03]">
                    <td className="px-5 py-1.5">{u.label}{u.page ? <span className="ml-1 text-[11px] text-slate-400">p.{u.page}</span> : null}</td>
                    <td className="num px-3 py-1.5 text-right text-slate-600 dark:text-slate-300">{u.values.slice(0, 2).map((v) => money(v)).join('   ·   ')}</td>
                    <td className="px-5 py-1.5 text-right">
                      <select className={cx(inputCls, 'h-8 w-56 text-xs')} defaultValue="" onChange={(e) => { if (e.target.value) assign(u.idx, e.target.value as FieldKey); e.target.value = ''; }}>
                        <option value="">{t('Assign to…')}</option>
                        {fieldOptions.map((f) => <option key={f.key} value={f.key}>{field(f.key, ds.entity)}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <div className="flex justify-center gap-2 pb-4 text-[12px] text-slate-500">
        <span>Wrong file?</span>
        <button className="font-medium text-brand-700 hover:underline dark:text-brand-400" onClick={() => dispatch({ type: 'outcome', outcome: null })}>{t('Import another')}</button>
        <span>·</span>
        <button className="font-medium text-brand-700 hover:underline dark:text-brand-400" onClick={onPaste}>{t('Paste text instead')}</button>
      </div>
    </div>
  );
}
