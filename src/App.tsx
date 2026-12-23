import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Calculator, FileInput, FileText, LayoutDashboard, Library, LineChart, Monitor, Moon, Sun, Table2, Users, Zap } from 'lucide-react';
import { applyTheme, readTheme, Tab, ThemeChoice, useStore } from './ui/store';
import { ImportView } from './ui/ImportView';
import { StatementsView } from './ui/StatementsView';
import { DashboardView } from './ui/DashboardView';
import { ChartsView } from './ui/ChartsView';
import { LibraryView, ReportView } from './ui/ReportView';
import { cx } from './ui/components';
import { TrendsView } from './ui/TrendsView';
import { CompareView } from './ui/CompareView';
import { ValuationView } from './ui/ValuationView';
import { StressView } from './ui/StressView';
import { SettingsProvider, useSettings, useT } from './ui/i18n';

const NAV: { tab: Tab; label: string; icon: typeof FileInput }[] = [
  { tab: 'import', label: 'Import', icon: FileInput },
  { tab: 'statements', label: 'Statements', icon: Table2 },
  { tab: 'dashboard', label: 'Analysis', icon: LayoutDashboard },
  { tab: 'trends', label: 'Trends', icon: LineChart },
  { tab: 'compare', label: 'Compare', icon: Users },
  { tab: 'charts', label: 'Charts', icon: BarChart3 },
  { tab: 'stress', label: 'Stress test', icon: Zap },
  { tab: 'valuation', label: 'Valuation', icon: Calculator },
  { tab: 'report', label: 'Report & export', icon: FileText },
  { tab: 'library', label: 'Saved companies', icon: Library },
];

export default function App() {
  return (
    <SettingsProvider>
      <Shell />
    </SettingsProvider>
  );
}

function Shell() {
  const { state, dispatch } = useStore();
  const { t, entity } = useT();
  const { lang, setLang } = useSettings();
  const [theme, setTheme] = useState<ThemeChoice>(readTheme);
  const [toast, setToast] = useState<string | null>(null);
  const [update, setUpdate] = useState('');

  // The installed Windows app reports when a newer version has been downloaded.
  useEffect(() => {
    const ask = () => fetch('api/hello', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.update) setUpdate(String(j.update)); }).catch(() => {});
    ask();
    const id = window.setInterval(ask, 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    applyTheme(theme);
    if (theme !== 'auto') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const f = () => applyTheme('auto');
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, [theme]);

  const notify = useCallback((m: string) => {
    setToast(m);
    window.clearTimeout((notify as unknown as { t?: number }).t);
    (notify as unknown as { t?: number }).t = window.setTimeout(() => setToast(null), 3800);
  }, []);

  return (
    <div className="flex h-full">
      <div className="wallpaper" aria-hidden />
      <aside className="glass no-print my-3 ml-3 flex w-[236px] shrink-0 flex-col rounded-[28px]">
        <div className="flex items-center gap-2.5 px-5 pb-5 pt-6">
          <div className="btn-tint flex h-9 w-9 items-center justify-center rounded-[12px] text-white">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M5 18v-6M10 18V8M15 18v-8M20 18V5" /></svg>
          </div>
          <div>
            <div className="font-[family-name:var(--font-display)] text-[15px] font-semibold leading-tight">Halnagad</div>
            <div className="text-[11px] leading-tight text-slate-500">হালনাগাদ · {t('Financial analyzer')}</div>
          </div>
        </div>
        <nav className="flex-1 space-y-0.5 px-3">
          {NAV.map(({ tab, label, icon: Icon }) => (
            <button
              key={tab}
              aria-current={state.tab === tab ? 'page' : undefined}
              onClick={() => dispatch({ type: 'tab', tab })}
              className={cx(
                'flex w-full items-center gap-2.5 rounded-full px-3.5 py-2 text-[13px] font-medium transition-all',
                state.tab === tab ? 'pill-active text-brand-800 dark:text-brand-300' : 'text-slate-600 hover:bg-[var(--glass-hover)] hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100',
              )}
            >
              <Icon size={16} strokeWidth={2} /> {t(label)}
            </button>
          ))}
        </nav>
        {update && (
          <div role="status" className="mx-3 mb-2 rounded-2xl bg-brand-50 p-3 text-[12px] leading-snug text-brand-900 dark:bg-brand-400/10 dark:text-brand-200">
            <b>{t('Update ready')}: {update}</b><br />{t('Close Halnagad and open it again to use it.')}
          </div>
        )}
        <div className="glass-field mx-3 mb-3 rounded-2xl p-3">
          <div className="truncate text-[12px] font-semibold" title={state.ds.company}>{state.ds.company}</div>
          <div className="truncate text-[11px] text-slate-500">{entity(state.ds.entity)}</div>
          {state.ds.history?.length ? <div className="truncate text-[11px] text-brand-700 dark:text-brand-400">{state.ds.history.length + 2} years</div> : null}
          <div className="truncate text-[11px] text-slate-500">{state.ds.current.label} · {state.ds.prior.label}</div>
        </div>
        <div className="glass-divider flex items-center justify-between border-t px-4 pb-2 pt-3">
          <div className="glass-field flex rounded-full p-0.5">
            {([['auto', Monitor, 'Match Windows'], ['light', Sun, 'Light'], ['dark', Moon, 'Dark']] as const).map(([th, Icon, title]) => (
              <button key={th} title={t(title)} onClick={() => setTheme(th)} className={cx('rounded-full p-1.5 transition-all', theme === th ? 'pill-active text-slate-900 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200')}>
                <Icon size={13} />
              </button>
            ))}
          </div>
          <div className="glass-field flex rounded-full p-0.5 text-[11px] font-semibold">
            {([['en', 'EN'], ['bn', 'বাং']] as const).map(([l, label]) => (
              <button key={l} onClick={() => setLang(l)} className={cx('rounded-full px-2 py-1 transition-all', lang === l ? 'pill-active text-slate-900 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200')}>{label}</button>
            ))}
          </div>
        </div>
        <div className="px-4 pb-3 text-[10.5px] text-slate-500 dark:text-slate-400">{t('Made by')} Atik Bin Masud Sarker · v{__APP_VERSION__}</div>
      </aside>

      <main className="min-w-0 flex-1 overflow-y-auto">
        {state.tab === 'import' && <ImportView state={state} dispatch={dispatch} notify={notify} />}
        {state.tab === 'statements' && <StatementsView state={state} dispatch={dispatch} />}
        {state.tab === 'dashboard' && <DashboardView state={state} dispatch={dispatch} />}
        {state.tab === 'trends' && <TrendsView state={state} dispatch={dispatch} notify={notify} />}
        {state.tab === 'compare' && <CompareView key={state.ds.company + state.ds.current.label} state={state} dispatch={dispatch} />}
        {state.tab === 'charts' && <ChartsView state={state} />}
        {state.tab === 'stress' && <StressView key={state.ds.entity + state.ds.company + state.ds.current.label} state={state} />}
        {state.tab === 'valuation' && <ValuationView key={state.ds.company + state.ds.current.label + state.ds.unit} state={state} />}
        {state.tab === 'report' && <ReportView state={state} notify={notify} />}
        {state.tab === 'library' && <LibraryView state={state} dispatch={dispatch} notify={notify} />}
      </main>

      {toast && (
        <div className="glass-strong no-print fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full px-5 py-2.5 text-[13px] font-medium text-slate-900 dark:text-white">{toast}</div>
      )}
    </div>
  );
}
