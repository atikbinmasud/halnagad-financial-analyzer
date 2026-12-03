import * as pdfjs from 'pdfjs-dist';
import pdfWorkerCode from 'pdfjs-dist/build/pdf.worker.min.mjs?raw';
import type { RawRow } from '../import/rows';
import SheetWorker from '../import/sheetWorker.ts?worker&inline';
import { importDocument, ImportDeps, ImportOutcome, ImportRequest } from '../import';
import { createOcrEngine, ocrPdfPages, OcrEngine } from '../import/ocr';

// The PDF worker ships inside the main bundle and starts from an in-memory blob, so it never
// needs a separate network request (that request failed on some Windows PCs).
pdfjs.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([pdfWorkerCode], { type: 'text/javascript' }));

const base = new URL('./', document.baseURI).href;
export const ASSETS = {
  cmaps: base + 'pdfjs/cmaps/',
  fonts: base + 'pdfjs/standard_fonts/',
  tessWorker: base + 'tesseract/worker.min.js',
  tessCore: base + 'tesseract/',
  tessLang: base + 'tessdata',
};

function readSheetInWorker(buf: ArrayBuffer): Promise<{ rows: RawRow[]; text: string; sheets: string[] }> {
  return new Promise((resolve, reject) => {
    const w = new SheetWorker();
    const timer = setTimeout(() => { w.terminate(); reject(new Error('Spreadsheet took too long to read.')); }, 120000);
    w.onmessage = (e) => {
      clearTimeout(timer);
      w.terminate();
      if (e.data.ok) resolve(e.data.out); else reject(new Error(e.data.error));
    };
    w.onerror = (e) => { clearTimeout(timer); w.terminate(); reject(new Error(e.message || 'Spreadsheet worker failed')); };
    w.postMessage(buf, [buf]);
  });
}

export const deps: ImportDeps = {
  pdfjs: pdfjs as unknown as ImportDeps['pdfjs'],
  pdfExtra: { cMapUrl: ASSETS.cmaps, cMapPacked: true, standardFontDataUrl: ASSETS.fonts },
  readSheet: (buf) => readSheetInWorker(buf.slice(0)),
};

export function runImport(req: ImportRequest): Promise<ImportOutcome> {
  return importDocument(req, deps);
}

let engine: { langs: string; e: OcrEngine } | null = null;
export async function runOcr(outcome: ImportOutcome, pages: number[], langs: string[], onProgress: (done: number, total: number, msg: string) => void, shouldStop: () => boolean): Promise<RawRow[]> {
  const key = langs.join('+');
  if (!engine || engine.langs !== key) {
    if (engine) await engine.e.terminate();
    onProgress(0, pages.length, 'Loading OCR engine…');
    engine = { langs: key, e: await createOcrEngine({ langs, workerPath: ASSETS.tessWorker, corePath: ASSETS.tessCore, langPath: ASSETS.tessLang }) };
  }
  return ocrPdfPages(outcome.pdfDoc, pages, engine.e, (d, t) => onProgress(d, t, `OCR page ${Math.min(d + 1, t)} of ${t}`), shouldStop);
}

import type { Dataset, EntityType } from '../engine/fields';
import { mergeDatasets } from '../engine/trends';

/** Import several reports and merge them (plus an optional existing dataset) into one multi-year dataset. */
export async function importAndMerge(files: File[], opts: { base?: Dataset; entity?: EntityType; onProgress?: (p: number, msg: string) => void }) {
  const outcomes: ImportOutcome[] = [];
  let entity = opts.entity ?? opts.base?.entity;
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const o = await runImport({ name: f.name, data: await f.arrayBuffer(), entity, onProgress: (p, m) => opts.onProgress?.((i + p) / files.length, `${f.name}: ${m}`) });
    entity = entity ?? o.result.dataset.entity;
    outcomes.push(o);
  }
  const list = [...(opts.base ? [opts.base] : []), ...outcomes.map((o) => o.result.dataset)];
  const { ds, years } = mergeDatasets(list);
  if (opts.base) { ds.company = opts.base.company; ds.sector = opts.base.sector; ds.industry = opts.base.industry; }
  return { ds, years, outcomes };
}
