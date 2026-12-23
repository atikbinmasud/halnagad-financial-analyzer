#!/usr/bin/env python3
"""Halnagad for Linux: serves the bundled app on 127.0.0.1 and opens it in an app window.
Needs only Python 3. Uses Chromium / Chrome / Edge / Brave in --app mode if installed, else your default browser."""
import http.server, json, os, shutil, socket, subprocess, sys, threading, time, webbrowser

VERSION = '1.2.0'
# Seconds without a heartbeat before the window counts as closed. Browsers slow timers in minimised windows
# to about once a minute, so this must stay well above 60.
IDLE_LIMIT = 150
HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(HERE, 'app')
DATA = os.path.join(os.environ.get('XDG_DATA_HOME', os.path.expanduser('~/.local/share')), 'halnagad')
state = {'beat': 0.0, 'bye': 0.0, 'got': False, 'port': 0}
TYPES = {'.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.json': 'application/json'}

class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=APP, **k)
    def log_message(self, *a): pass
    def guess_type(self, path):
        return TYPES.get(os.path.splitext(path)[1].lower()) or 'application/octet-stream'
    def _host_ok(self):
        h = (self.headers.get('Host') or '').lower()
        return h in (f"127.0.0.1:{state['port']}", f"localhost:{state['port']}")
    def _api(self):
        p = self.path.split('?')[0]
        if p == '/api/hello':
            b = json.dumps({'host': 'halnagad', 'version': VERSION}).encode()
            self.send_response(200); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b); return True
        if p == '/api/heartbeat':
            state['beat'] = time.time(); state['got'] = True; state['bye'] = 0; self.send_response(204); self.end_headers(); return True
        if p == '/api/bye':
            state['bye'] = time.time(); self.send_response(204); self.end_headers(); return True
        return False
    def do_GET(self):
        if not self._host_ok(): self.send_error(403); return
        if not self._api(): super().do_GET()
    def do_POST(self):
        if not self._host_ok(): self.send_error(403); return
        n = int(self.headers.get('Content-Length') or 0)
        if n: self.rfile.read(min(n, 65536))
        if not self._api(): self.send_error(405)

def free_port(pref=47391):
    for p in range(pref, pref + 25):
        with socket.socket() as s:
            try: s.bind(('127.0.0.1', p)); return p
            except OSError: pass
    return 0

def open_window(url):
    os.makedirs(DATA, exist_ok=True)
    for b in ('chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable', 'microsoft-edge', 'brave-browser'):
        exe = shutil.which(b)
        if exe:
            subprocess.Popen([exe, f'--app={url}', f'--user-data-dir={os.path.join(DATA, "browser-profile")}', '--no-first-run', '--no-default-browser-check', '--window-size=1440,920', '--class=Halnagad',
                              '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return
    webbrowser.open(url)

def main():
    state['port'] = free_port()
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', state['port']), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{state['port']}/"
    print('Halnagad running at', url, '(Ctrl+C to quit)')
    if '--serve-only' not in sys.argv: open_window(url)
    try:
        while True:
            time.sleep(2)
            now = time.time()
            if state['got'] and ((state['bye'] and state['bye'] >= state['beat'] and now - state['bye'] > 6) or now - state['beat'] > IDLE_LIMIT):
                break
    except KeyboardInterrupt:
        pass
    srv.shutdown()

if __name__ == '__main__':
    main()
