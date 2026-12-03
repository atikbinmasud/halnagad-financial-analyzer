import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// When running inside Halnagad.exe, keep the local host process alive while this window is open.
fetch('api/hello', { cache: 'no-store' })
  .then((r) => (r.ok ? r.json() : null))
  .then((j) => {
    if (!j || j.host !== 'halnagad') return;
    const beat = () => fetch('api/heartbeat', { method: 'POST', cache: 'no-store' }).catch(() => {});
    beat();
    setInterval(beat, 4000);
    window.addEventListener('pagehide', () => navigator.sendBeacon?.('api/bye'));
  })
  .catch(() => {});
