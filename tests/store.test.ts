import { beforeEach, describe, expect, it } from 'vitest';
import { emptyDataset, type Dataset } from '../src/engine/fields';

class MemStorage {
  m = new Map<string, string>();
  limit = Infinity;
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) {
    if (v.length > this.limit) throw new DOMException('quota', 'QuotaExceededError');
    this.m.set(k, v);
  }
  removeItem(k: string) { this.m.delete(k); }
}
const mem = new MemStorage();
(globalThis as unknown as { localStorage: MemStorage }).localStorage = mem;
const store = await import('../src/ui/store');

const ds = (company: string, label = 'FY2025'): Dataset => {
  const d = emptyDataset();
  d.company = company;
  d.current.label = label;
  return d;
};

describe('saved companies library', () => {
  beforeEach(() => { mem.m.clear(); mem.limit = Infinity; });

  it('saves, then updates the same company and period instead of duplicating', () => {
    const a = store.saveToLibrary(ds('Padma'));
    expect(a).toMatchObject({ ok: true, replaced: false });
    const b = store.saveToLibrary(ds('PADMA'));
    expect(b).toMatchObject({ ok: true, replaced: true });
    expect(b.lib).toHaveLength(1);
    expect(store.readLibrary()).toHaveLength(1);
  });

  it('reports a failed write instead of claiming success', () => {
    store.saveToLibrary(ds('Padma'));
    mem.limit = 10;
    const r = store.saveToLibrary(ds('Meghna'));
    expect(r.ok).toBe(false);
    expect(r.lib.map((e) => e.ds.company)).toEqual(['Padma']);
  });

  it('tells which entry was dropped at the limit', () => {
    for (let i = 0; i < store.LIBRARY_LIMIT; i++) store.saveToLibrary(ds(`Co ${i}`));
    const r = store.saveToLibrary(ds('Newest'));
    expect(r.lib).toHaveLength(store.LIBRARY_LIMIT);
    expect(r.dropped.map((e) => e.ds.company)).toEqual(['Co 0']);
  });

  it('ignores corrupt library data', () => {
    mem.setItem('halnagad.library.v2', '{"not":"a list"}');
    expect(store.readLibrary()).toEqual([]);
    mem.setItem('halnagad.library.v2', JSON.stringify([{ id: 'x', ds: { company: 'broken' } }, null]));
    expect(store.readLibrary()).toEqual([]);
  });

  it('removes an entry', () => {
    const { lib } = store.saveToLibrary(ds('Padma'));
    expect(store.removeFromLibrary(lib[0].id)).toEqual([]);
  });
});
