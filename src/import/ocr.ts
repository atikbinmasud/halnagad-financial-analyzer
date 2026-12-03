import type { RawRow } from './rows';
import { itemsToRows, TextItem } from './layout';

/* eslint-disable @typescript-eslint/no-explicit-any */

/** Fix classic OCR confusions inside numeric tokens: O→0, l/I→1, S→5, B→8. */
export function cleanOcrToken(t: string): string {
  if (/^[\d,.()OolISB\-–]+$/.test(t) && (t.match(/\d/g) || []).length >= 2) {
    return t.replace(/[Oo]/g, '0').replace(/[lI]/g, '1').replace(/S/g, '5').replace(/B/g, '8');
  }
  return t;
}

type Word = { text: string; bbox: { x0: number; y0: number; x1: number; y1: number }; line?: number };

/** Median baseline slope of Tesseract's own lines, used to deskew before rebuilding rows. */
export function estimateSkew(words: Word[]): number {
  const byLine = new Map<number, Word[]>();
  for (const w of words) if (w.line !== undefined) { const l = byLine.get(w.line) || []; l.push(w); byLine.set(w.line, l); }
  const slopes: number[] = [];
  for (const ws of byLine.values()) {
    if (ws.length < 2) continue;
    ws.sort((a, b) => a.bbox.x0 - b.bbox.x0);
    const a = ws[0], b = ws[ws.length - 1];
    const dx = b.bbox.x0 - a.bbox.x0;
    if (dx > 150) slopes.push((b.bbox.y1 - a.bbox.y1) / dx);
  }
  if (slopes.length < 3) return 0;
  slopes.sort((x, y) => x - y);
  const m = slopes[Math.floor(slopes.length / 2)];
  return Math.abs(m) < 0.08 ? m : 0;
}

export function wordsToRows(words: Word[], page: number): RawRow[] {
  const skew = estimateSkew(words);
  const items: TextItem[] = words
    .filter((w) => w.text && w.text.trim())
    .map((w) => ({ x: w.bbox.x0, y: w.bbox.y1 - skew * w.bbox.x0, w: w.bbox.x1 - w.bbox.x0, h: Math.max(6, w.bbox.y1 - w.bbox.y0), str: cleanOcrToken(w.text.trim()) }));
  return itemsToRows(items, page);
}

export function collectWords(data: any): Word[] {
  const out: Word[] = [];
  let li = 0;
  for (const b of data?.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) { for (const w of l.words || []) out.push({ text: w.text, bbox: w.bbox, line: li }); li++; }
  if (!out.length && Array.isArray(data?.words)) return data.words;
  return out;
}

export interface OcrEngine {
  recognize(image: any): Promise<any>;
  terminate(): Promise<void>;
}

/** Create a Tesseract worker that loads everything from local assets (works offline). */
export async function createOcrEngine(opts: { langs: string[]; workerPath?: string; corePath?: string; langPath?: string; logger?: (m: any) => void }): Promise<OcrEngine> {
  const T: any = await import('tesseract.js');
  const createWorker = T.createWorker || T.default?.createWorker;
  const o: Record<string, unknown> = { gzip: true, cacheMethod: 'none' };
  if (opts.workerPath) o.workerPath = opts.workerPath;
  if (opts.corePath) o.corePath = opts.corePath;
  if (opts.langPath) o.langPath = opts.langPath;
  if (opts.logger) o.logger = opts.logger;
  const worker = await createWorker(opts.langs, 1, o);
  await worker.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
  return {
    recognize: async (image: any) => (await worker.recognize(image, {}, { blocks: true, text: false })).data,
    terminate: () => worker.terminate(),
  };
}

/** Browser: render the given PDF pages and OCR them. */
export async function ocrPdfPages(
  pdfDoc: any,
  pages: number[],
  engine: OcrEngine,
  onProgress?: (done: number, total: number) => void,
  shouldStop?: () => boolean,
): Promise<RawRow[]> {
  const rows: RawRow[] = [];
  for (let i = 0; i < pages.length; i++) {
    if (shouldStop?.()) break;
    onProgress?.(i, pages.length);
    const page = await pdfDoc.getPage(pages[i]);
    const vp1 = page.getViewport({ scale: 1 });
    const scale = Math.min(3, 2400 / Math.max(vp1.width, vp1.height));
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
    const data = await engine.recognize(canvas);
    rows.push(...wordsToRows(collectWords(data), pages[i]));
    canvas.width = canvas.height = 0;
  }
  onProgress?.(pages.length, pages.length);
  return rows;
}
