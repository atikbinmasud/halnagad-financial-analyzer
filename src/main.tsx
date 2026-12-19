import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// When running inside Halnagad.exe (or halnagad.py), keep the local host process alive while this window is open.
// Browsers slow timers in minimised/hidden windows (down to once a minute after ~5 minutes), so the hosts allow
// a long gap before deciding the window is gone, and a beat is sent as soon as the window is shown again.
fetch('api/hello', { cache: 'no-store' })
  .then((r) => (r.ok ? r.json() : null))
  .then((j) => {
    if (!j || j.host !== 'halnagad') return;
    const beat = () => fetch('api/heartbeat', { method: 'POST', cache: 'no-store' }).catch(() => {});
    beat();
    setInterval(beat, 4000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') beat(); });
    window.addEventListener('pageshow', (e) => { if (e.persisted) beat(); });
    window.addEventListener('pagehide', () => navigator.sendBeacon?.('api/bye'));
  })
  .catch(() => {});
