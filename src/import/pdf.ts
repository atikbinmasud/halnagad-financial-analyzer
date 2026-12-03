import type { RawRow } from './rows';
import { itemsToRows, TextItem } from './layout';

// Minimal structural typing so the same code works with the browser build and the Node "legacy" build.
/* eslint-disable @typescript-eslint/no-explicit-any */
export type PdfJs = { getDocument: (src: any) => { promise: Promise<any>; destroy?: () => void } };

export class PdfPasswordError extends Error {
  constructor(public incorrect: boolean) {
    super(incorrect ? 'Incorrect PDF password' : 'This PDF needs a password to open');
    this.name = 'PdfPasswordError';
  }
}

export interface PdfText {
  rows: RawRow[];
  text: string;
  pages: number;
  /** pages with (almost) no extractable text: scanned images */
  emptyPages: number[];
  doc: any;
}

export async function openPdf(pdfjs: PdfJs, data: ArrayBuffer, password?: string, extra: Record<string, unknown> = {}): Promise<any> {
  const task = pdfjs.getDocument({ data: new Uint8Array(data.slice(0)), password, isEvalSupported: false, disableFontFace: true, useSystemFonts: false, ...extra });
  try {
    return await task.promise;
  } catch (e: any) {
    if (e && (e.name === 'PasswordException' || /password/i.test(String(e.message)))) {
      throw new PdfPasswordError(e.code === 2);
    }
    throw e;
  }
}

export async function extractPdfText(pdfjs: PdfJs, data: ArrayBuffer, opts: { password?: string; onProgress?: (p: number, msg: string) => void; maxPages?: number; extra?: Record<string, unknown> } = {}): Promise<PdfText> {
  const doc = await openPdf(pdfjs, data, opts.password, opts.extra);
  const n = Math.min(doc.numPages, opts.maxPages ?? 600);
  const rows: RawRow[] = [];
  const lines: string[] = [];
  const emptyPages: number[] = [];
  for (let p = 1; p <= n; p++) {
    opts.onProgress?.(p / n, `Reading page ${p} of ${n}`);
    const page = await doc.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent({ includeMarkedContent: false, disableNormalization: false });
    const items: TextItem[] = [];
    let chars = 0;
    for (const raw of tc.items as any[]) {
      if (!raw || typeof raw.str !== 'string') continue;
      const t = raw.transform as number[];
      // direction of the text baseline in viewport space
      const m = vp.transform as number[];
      const dx = t[0] * m[0] + t[1] * m[2];
      const dy = t[0] * m[1] + t[1] * m[3];
      if (Math.abs(dy) > Math.abs(dx) * 1.5) continue; // vertical text (side captions)
      const [vx, vy] = vp.convertToViewportPoint(t[4], t[5]);
      const fs = Math.hypot(t[2], t[3]) || raw.height || 10;
      chars += raw.str.trim().length;
      items.push({ x: vx, y: vy, w: Math.abs(raw.width ?? 0), h: fs, str: raw.str });
    }
    if (chars < 25) emptyPages.push(p);
    const pr = itemsToRows(items, p);
    rows.push(...pr);
    for (const r of pr) lines.push(r.cells.join('  '));
    page.cleanup?.();
  }
  return { rows, text: lines.join('\n'), pages: doc.numPages, emptyPages, doc };
}
