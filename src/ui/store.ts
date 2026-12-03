import { useEffect, useMemo, useReducer } from 'react';
import { Dataset, EntityType, FieldKey, SourceRef, UnitKey, emptyDataset } from '../engine/fields';
import type { ImportOutcome } from '../import';

export type Tab = 'import' | 'statements' | 'dashboard' | 'trends' | 'compare' | 'charts' | 'valuation' | 'report' | 'library';

export interface State {
  ds: Dataset;
  tab: Tab;
  outcome: ImportOutcome | null;
  dirty: boolean;
}

export type Action =
  | { type: 'load'; ds: Dataset; outcome?: ImportOutcome | null; tab?: Tab }
  | { type: 'tab'; tab: Tab }
  | { type: 'set'; period: 'current' | 'prior'; key: FieldKey; value: number | undefined }
  | { type: 'meta'; patch: Partial<Pick<Dataset, 'company' | 'industry' | 'currency' | 'unit' | 'periodMonths' | 'entity' | 'sector'>> }
  | { type: 'label'; period: 'current' | 'prior'; label: string }
  | { type: 'assign'; key: FieldKey; cur: number; pri: number; source: SourceRef }
  | { type: 'swap' }
  | { type: 'outcome'; outcome: ImportOutcome | null };

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'load':
      return { ...s, ds: a.ds, outcome: a.outcome === undefined ? s.outcome : a.outcome, tab: a.tab ?? s.tab, dirty: false };
    case 'tab':
      return { ...s, tab: a.tab };
    case 'set': {
      const ds = structuredClone(s.ds);
      if (a.value === undefined || Number.isNaN(a.value)) delete ds[a.period].v[a.key];
      else ds[a.period].v[a.key] = a.value;
      ds.sources = { ...(ds.sources || {}), [a.key]: { ...(ds.sources?.[a.key] || { text: 'Typed in' }), how: 'manual' } };
      return { ...s, ds, dirty: true };
    }
    case 'meta':
      return { ...s, ds: { ...s.ds, ...a.patch }, dirty: true };
    case 'label': {
      const ds = structuredClone(s.ds);
      ds[a.period].label = a.label;
      return { ...s, ds, dirty: true };
    }
    case 'assign': {
      const ds = structuredClone(s.ds);
      ds.current.v[a.key] = a.cur;
      ds.prior.v[a.key] = a.pri;
      ds.sources = { ...(ds.sources || {}), [a.key]: a.source };
      return { ...s, ds, dirty: true };
    }
    case 'swap': {
      const ds = structuredClone(s.ds);
      [ds.current, ds.prior] = [ds.prior, ds.current];
      return { ...s, ds, dirty: true };
    }
    case 'outcome':
      return { ...s, outcome: a.outcome };
  }
}

const KEY = 'halnagad.case.v2';
const LIB = 'halnagad.library.v2';

function loadInitial(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const ds = JSON.parse(raw) as Dataset;
      if (ds && ds.current && ds.prior) return { ds, tab: 'dashboard', outcome: null, dirty: false };
    }
  } catch { /* storage unavailable */ }
  return { ds: emptyDataset(), tab: 'import', outcome: null, dirty: false };
}

export function useStore() {
  const [state, dispatch] = useReducer(reducer, undefined, loadInitial);
  useEffect(() => {
    const t = setTimeout(() => {
      try { localStorage.setItem(KEY, JSON.stringify(state.ds)); } catch { /* ignore */ }
    }, 300);
    return () => clearTimeout(t);
  }, [state.ds]);
  return useMemo(() => ({ state, dispatch }), [state]);
}

export interface LibraryEntry { id: string; savedAt: string; ds: Dataset }

export function readLibrary(): LibraryEntry[] {
  try { return JSON.parse(localStorage.getItem(LIB) || '[]'); } catch { return []; }
}
export function saveToLibrary(ds: Dataset): LibraryEntry[] {
  const lib = readLibrary();
  const id = `${ds.company}|${ds.current.label}`.toLowerCase();
  const next = [{ id, savedAt: new Date().toISOString(), ds }, ...lib.filter((e) => e.id !== id)].slice(0, 50);
  try { localStorage.setItem(LIB, JSON.stringify(next)); } catch { /* ignore */ }
  return next;
}
export function removeFromLibrary(id: string): LibraryEntry[] {
  const next = readLibrary().filter((e) => e.id !== id);
  try { localStorage.setItem(LIB, JSON.stringify(next)); } catch { /* ignore */ }
  return next;
}

export type ThemeChoice = 'auto' | 'light' | 'dark';
export function applyTheme(t: ThemeChoice) {
  try { localStorage.setItem('halnagad.theme', t); } catch { /* ignore */ }
  const dark = t === 'dark' || (t === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
}
export function readTheme(): ThemeChoice {
  try { return (localStorage.getItem('halnagad.theme') as ThemeChoice) || 'auto'; } catch { return 'auto'; }
}

export type { EntityType, UnitKey };
