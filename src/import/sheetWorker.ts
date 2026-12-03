// Spreadsheet parsing runs in its own worker so a malformed or hostile file can't touch the UI thread.
import { readSpreadsheet } from './sheet';

self.onmessage = (e: MessageEvent<ArrayBuffer>) => {
  try {
    const out = readSpreadsheet(e.data);
    (self as unknown as Worker).postMessage({ ok: true, out });
  } catch (err) {
    (self as unknown as Worker).postMessage({ ok: false, error: String((err as Error)?.message || err) });
  }
};
