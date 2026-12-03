import { test, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
const hasTools = spawnSync('pdftoppm', ['-v']).status === 0 && spawnSync('python3', ['-c', 'import PIL']).status === 0;
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { createOcrEngine, collectWords, wordsToRows } from '../src/import/ocr';
import { parseRow } from '../src/import/rows';
import { mapRows } from '../src/import/mapper';
import { FX, expected } from './helpers';

// Renders the balance sheet + income statement pages to images, blurs and skews them like a scan, then OCRs.
test.skipIf(!hasTools)('scanned statements are read by OCR (blurred, rotated 0.6°)', async () => {
  const tmp = '/tmp/halnagad-ocr';
  mkdirSync(tmp, { recursive: true });
  execFileSync('pdftoppm', ['-r', '200', '-f', '5', '-l', '6', '-png', join(FX, 'rupali_annual_report.pdf'), join(tmp, 'p')]);
  execFileSync('python3', ['-c', `from PIL import Image, ImageFilter\nfor n in ['${tmp}/p-05.png','${tmp}/p-06.png']:\n  Image.open(n).convert('L').rotate(0.6, fillcolor=255).filter(ImageFilter.GaussianBlur(0.6)).save(n)`]);
  const langDir = join(tmp, 'tess');
  mkdirSync(langDir, { recursive: true });
  if (!existsSync(join(langDir, 'eng.traineddata.gz'))) copyFileSync(join(__dirname, '..', 'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'), join(langDir, 'eng.traineddata.gz'));
  const eng = await createOcrEngine({ langs: ['eng'], langPath: langDir });
  const rows = [];
  for (const [i, f] of ['p-05.png', 'p-06.png'].entries()) rows.push(...wordsToRows(collectWords(await eng.recognize(join(tmp, f))), 5 + i));
  await eng.terminate();
  const res = mapRows(rows.map((r, i) => parseRow(r, i)), { format: 'ocr' });
  const exp = { ...expected.corporate };
  delete exp.ocf; delete exp.capex; // cash-flow page not scanned here
  const bad = Object.entries(exp).filter(([k, e]) => Math.abs((res.dataset.current.v as any)[k] - (e as number)) > 1).map(([k, e]) => `${k}: ${e} vs ${(res.dataset.current.v as any)[k]}`);
  expect(bad).toEqual([]);
}, 300000);
