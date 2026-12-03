import type { RawRow } from './rows';

/** A positioned run of text: x/y in page units, y grows downward. */
export interface TextItem {
  x: number;
  y: number;
  w: number;
  h: number; // font size / box height
  str: string;
}

/**
 * Rebuild table rows from positioned text: cluster by baseline, then split cells on wide gaps.
 * This is what makes statement tables readable (labels and numbers land in the same row).
 */
export function itemsToRows(items: TextItem[], page?: number): RawRow[] {
  const it = items.filter((i) => i.str && i.str.trim()).sort((a, b) => a.y - b.y || a.x - b.x);
  if (!it.length) return [];
  const heights = it.map((i) => i.h).filter((h) => h > 0).sort((a, b) => a - b);
  const medH = heights[Math.floor(heights.length / 2)] || 10;

  const lines: TextItem[][] = [];
  let cur: TextItem[] = [];
  let curY = -Infinity;
  for (const i of it) {
    const tol = Math.max(2, Math.min(i.h || medH, medH * 1.5) * 0.55);
    if (cur.length && Math.abs(i.y - curY) <= tol) {
      cur.push(i);
      curY = (curY * (cur.length - 1) + i.y) / cur.length;
    } else {
      if (cur.length) lines.push(cur);
      cur = [i];
      curY = i.y;
    }
  }
  if (cur.length) lines.push(cur);

  const rows: RawRow[] = [];
  for (const line of lines) {
    line.sort((a, b) => a.x - b.x);
    const cells: string[] = [];
    let cell = '';
    let end = -Infinity;
    for (const i of line) {
      const fs = i.h || medH;
      const gap = i.x - end;
      if (cell && gap > Math.max(fs * 0.9, 3.5)) {
        cells.push(cell.trim());
        cell = i.str;
      } else if (cell && gap > fs * 0.1 && !cell.endsWith(' ') && !i.str.startsWith(' ')) {
        cell += ' ' + i.str;
      } else {
        cell += i.str;
      }
      end = Math.max(end, i.x + i.w);
    }
    if (cell.trim()) cells.push(cell.trim());
    rows.push({ cells, page });
  }
  return rows;
}
