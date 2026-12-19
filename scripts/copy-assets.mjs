// Copies the offline engines (PDF cmaps/fonts, Tesseract worker/core, language data) into public/.
import { cpSync, mkdirSync, existsSync, copyFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const nm = join(root, 'node_modules');
const pub = join(root, 'public');
const cp = (from, to) => { mkdirSync(join(to, '..'), { recursive: true }); cpSync(from, to, { recursive: true }); };
cp(join(nm, 'pdfjs-dist/cmaps'), join(pub, 'pdfjs/cmaps'));
cp(join(nm, 'pdfjs-dist/standard_fonts'), join(pub, 'pdfjs/standard_fonts'));
mkdirSync(join(pub, 'tesseract'), { recursive: true });
copyFileSync(join(nm, 'tesseract.js/dist/worker.min.js'), join(pub, 'tesseract/worker.min.js'));
for (const f of readdirSync(join(nm, 'tesseract.js-core'))) {
  // ship the LSTM builds only (the engine we use), SIMD + non-SIMD fallback
  if (/^tesseract-core(-simd|-relaxedsimd)?-lstm\.wasm\.js$/.test(f)) copyFileSync(join(nm, 'tesseract.js-core', f), join(pub, 'tesseract', f));
}
mkdirSync(join(pub, 'tessdata'), { recursive: true });
copyFileSync(join(nm, '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'), join(pub, 'tessdata/eng.traineddata.gz'));
if (existsSync(join(nm, '@tesseract.js-data/ben'))) copyFileSync(join(nm, '@tesseract.js-data/ben/4.0.0_best_int/ben.traineddata.gz'), join(pub, 'tessdata/ben.traineddata.gz'));
console.log('offline assets copied to public/');
