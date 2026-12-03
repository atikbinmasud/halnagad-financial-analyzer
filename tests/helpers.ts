import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { importDocument, ImportRequest } from '../src/import';

export const FX = join(__dirname, 'fixtures');
export const expected = JSON.parse(readFileSync(join(FX, 'expected.json'), 'utf8'));
export function load(name: string): ArrayBuffer {
  const b = readFileSync(join(FX, name));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
}
const STD = join(__dirname, '..', 'node_modules', 'pdfjs-dist', 'standard_fonts') + '/';
const CMAPS = join(__dirname, '..', 'node_modules', 'pdfjs-dist', 'cmaps') + '/';
export async function imp(name: string, extra: Partial<ImportRequest> = {}) {
  return importDocument({ name, data: load(name), ...extra }, { pdfjs: pdfjs as any, pdfExtra: { standardFontDataUrl: STD, cMapUrl: CMAPS, cMapPacked: true } });
}
