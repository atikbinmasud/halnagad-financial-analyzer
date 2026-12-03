import { useMemo } from 'react';
import { Dataset } from '../engine/fields';
import { analyze, Analysis } from '../engine/ratios';
import { applyBenchmarks, BenchMode, peerBenchmarks, peerStats, samePeerGroup, sectorBenchmarks } from '../engine/benchmarks';
import { fmtRatio } from '../engine/format';
import { readLibrary } from './store';
import { useSettings } from './i18n';

export interface Benchmarked { a: Analysis; mode: BenchMode; note: string; peers: Dataset[] }

export function peersFor(ds: Dataset): Dataset[] {
  return readLibrary().map((e) => e.ds).filter((d) => samePeerGroup(d, ds) && !(d.company === ds.company && d.current.label === ds.current.label));
}

export function analyzeWith(ds: Dataset, mode: BenchMode): Benchmarked {
  const base = analyze(ds);
  const peers = peersFor(ds);
  if (mode === 'peers') {
    if (peers.length >= 3) {
      const stats = peerStats(peers.map((p) => analyze(p)));
      const unitOf = (id: string) => base.ratios.find((r) => r.id === id)?.unit ?? 'num';
      const set = peerBenchmarks(stats, (id, v) => fmtRatio(v, unitOf(id), ds));
      return { a: applyBenchmarks(base, set), mode, note: `Rated against the median of ${peers.length} saved ${ds.sector ? ds.sector + ' ' : ''}peers.`, peers };
    }
    const sec = sectorBenchmarks(ds.sector);
    return { a: applyBenchmarks(base, sec), mode, note: `Peer medians need at least 3 saved companies of the same type${ds.sector ? ' and sector' : ''} (you have ${peers.length}). ${Object.keys(sec).length ? 'Using indicative sector thresholds.' : 'Using general thresholds.'}`, peers };
  }
  if (mode === 'sector') {
    const sec = sectorBenchmarks(ds.sector);
    if (!Object.keys(sec).length) return { a: base, mode, note: ds.sector ? `No sector thresholds for ${ds.sector}; using general thresholds.` : 'Choose a sector in Statements to use sector thresholds.', peers };
    return { a: applyBenchmarks(base, sec), mode, note: `Indicative ${ds.sector} thresholds (rules of thumb, not computed DSE medians).`, peers };
  }
  return { a: base, mode, note: 'General rules of thumb.', peers };
}

export function useAnalysis(ds: Dataset): Benchmarked {
  const { benchMode } = useSettings();
  return useMemo(() => analyzeWith(ds, benchMode), [ds, benchMode]);
}
