// Halnagad portable launcher (.NET Framework 4.x, C# 5 — builds with the csc.exe that ships with Windows).
// Serves the embedded web app on 127.0.0.1 only and opens it in a chromeless Edge/Chrome "app" window.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Halnagad")]
[assembly: AssemblyDescription("Halnagad - financial statement & ratio analyzer (portable)")]
[assembly: AssemblyProduct("Halnagad")]
[assembly: AssemblyCompany("Atik Bin Masud Sarker")]
[assembly: AssemblyCopyright("Copyright © 2026 Atik Bin Masud Sarker")]
[assembly: AssemblyVersion("1.3.0.0")]
[assembly: AssemblyFileVersion("1.3.0.0")]

namespace Halnagad
{
    internal static class Program
    {
        private const int PreferredPort = 47391;
        private static readonly Dictionary<string, byte[]> Files = new Dictionary<string, byte[]>(StringComparer.Ordinal);
        private static TcpListener _listener;
        private static int _port;
        private static long _lastBeatTicks;
        private static long _byeTicks;
        private static bool _gotBeat;
        private static DateTime _started = DateTime.UtcNow;
        private static string _dataDir;
        private static NotifyIcon _tray;
        private static bool _headless;
        private static volatile bool _stopping;
        private static readonly object LogLock = new object();
        private static string _logPath;
        private static int _requestsLogged;
        internal const string Version = "1.3.0";
        internal static string DataDir { get { return _dataDir; } }
        // Seconds without a heartbeat before the window counts as closed. Browsers slow timers in minimised
        // windows to about once a minute, so this must stay well above 60.
        private const int IdleLimitSeconds = 150;

        [STAThread]
        private static int Main(string[] args)
        {
            _headless = Array.IndexOf(args, "--serve-only") >= 0;
            AppDomain.CurrentDomain.UnhandledException += delegate(object sender, UnhandledExceptionEventArgs e) { Fatal("Unhandled error", e.ExceptionObject as Exception); };
            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
            Application.ThreadException += delegate(object sender, ThreadExceptionEventArgs e) { Fatal("Unhandled UI error", e.Exception); };

            try { _dataDir = ResolveDataDir(); }
            catch (Exception ex)
            {
                _dataDir = Path.Combine(Path.GetTempPath(), "Halnagad");
                try { Directory.CreateDirectory(_dataDir); } catch { }
                Log("Data folder fallback to temp: " + ex.Message);
            }
            _logPath = Path.Combine(_dataDir, "halnagad.log");
            RotateLog();
            Log("---- Halnagad " + Version + " starting (pid " + Process.GetCurrentProcess().Id + ")");
            Log("exe: " + Assembly.GetExecutingAssembly().Location);
            Log("os: " + Environment.OSVersion + ", clr " + Environment.Version + ", 64-bit process: " + Environment.Is64BitProcess);
            string portFile = Path.Combine(_dataDir, "port.txt");

            // Halnagad-Setup.exe is this same program under another name.
            bool quiet = Array.IndexOf(args, "--quiet") >= 0;
            string self = Path.GetFileNameWithoutExtension(Assembly.GetExecutingAssembly().Location);
            bool setup = Array.IndexOf(args, "--install") >= 0 || (args.Length == 0 && self.IndexOf("setup", StringComparison.OrdinalIgnoreCase) >= 0);
            try
            {
                if (setup) return Installer.Install(quiet);
                if (Array.IndexOf(args, "--uninstall") >= 0) return Installer.Uninstall(quiet);
                if (Array.IndexOf(args, "--update-now") >= 0) return Installer.IsInstalledCopy && Installer.CheckAndApply() ? 10 : 0;
            }
            catch (Exception ex)
            {
                if (quiet) { Log("FATAL " + ex); return 2; }
                Fatal("Halnagad Setup did not finish", ex);
                return 2;
            }

            var mutex = new Mutex(false, "Halnagad.Portable.Desktop");
            bool owned = TryTakeMutex(mutex, 0);
            if (!owned && !_headless)
            {
                // Another copy holds the lock. Reuse it only if its server really answers.
                int p = ReadPort(portFile);
                Log("Another instance holds the lock; port.txt says " + p);
                if (p > 0 && Request(p, "/api/open", 2500) == 200)
                {
                    Log("Existing instance answered; it opened a window. Exiting.");
                    return 0;
                }
                Log("Existing instance is not answering; waiting for it to exit");
                owned = TryTakeMutex(mutex, 10000);
                if (!owned)
                {
                    var answer = MessageBox.Show(
                        "Another copy of Halnagad is already running but is not answering (it may be stuck or an older version).\n\nClose it and start this one?",
                        "Halnagad", MessageBoxButtons.YesNo, MessageBoxIcon.Warning);
                    if (answer != DialogResult.Yes) return 1;
                    KillOtherInstances();
                    owned = TryTakeMutex(mutex, 8000);
                    if (!owned)
                    {
                        Fatal("Could not take over from the earlier copy of Halnagad. Restart Windows and try again.", null);
                        return 1;
                    }
                }
                Log("Lock acquired; starting fresh");
            }

            try
            {
                LoadApp();
                Log("Embedded app loaded: " + Files.Count + " files");
                StartServer();
                Log("Listening on 127.0.0.1:" + _port);
                if (!SelfTest())
                {
                    Log("Self-test failed on port " + _port + "; retrying on a random port");
                    try { _listener.Stop(); } catch { }
                    StartServer(true);
                    Log("Listening on 127.0.0.1:" + _port);
                    if (!SelfTest()) throw new InvalidOperationException("The built-in server started but does not answer on 127.0.0.1:" + _port + ". Security software may be blocking Halnagad.exe.");
                }
                Log("Self-test OK");
                File.WriteAllText(portFile, _port.ToString());
            }
            catch (Exception ex)
            {
                if (_headless) { Console.Error.WriteLine(ex); return 1; }
                Fatal("Halnagad could not start", ex);
                return 1;
            }

            if (_headless)
            {
                Console.WriteLine("Serving on http://127.0.0.1:" + _port + "/  (Ctrl+C to stop)");
                Thread.Sleep(Timeout.Infinite);
                return 0;
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Installer.AfterStart();
            SetupTray();
            OpenWindow(_port);
            Installer.StartBackgroundChecks(delegate(string v) { NotifyUpdate(v); });

            var timer = new System.Windows.Forms.Timer { Interval = 2000 };
            timer.Tick += delegate { CheckLifetime(); };
            timer.Start();
            Application.Run();
            _stopping = true;
            Log("Exiting");
            try { _listener.Stop(); } catch { }
            try { if (ReadPort(portFile) == _port) File.Delete(portFile); } catch { }
            _tray.Visible = false;
            try { mutex.ReleaseMutex(); } catch { }
            GC.KeepAlive(mutex);
            return 0;
        }

        private static bool TryTakeMutex(Mutex m, int ms)
        {
            try { return m.WaitOne(ms); }
            catch (AbandonedMutexException) { Log("Previous instance ended without releasing the lock (crashed?)"); return true; }
        }

        private static int ReadPort(string portFile)
        {
            try
            {
                int p;
                if (File.Exists(portFile) && int.TryParse(File.ReadAllText(portFile).Trim(), out p)) return p;
            }
            catch { }
            return 0;
        }

        private static void KillOtherInstances()
        {
            var me = Process.GetCurrentProcess();
            foreach (var pr in Process.GetProcessesByName(me.ProcessName))
            {
                if (pr.Id == me.Id) continue;
                try { Log("Stopping stuck instance pid " + pr.Id); pr.Kill(); pr.WaitForExit(5000); }
                catch (Exception ex) { Log("Could not stop pid " + pr.Id + ": " + ex.Message); }
            }
        }

        // Minimal HTTP GET against our own server. Returns the status code, or -1 on failure.
        private static int Request(int port, string path, int timeoutMs)
        {
            try
            {
                using (var c = new TcpClient())
                {
                    var ar = c.BeginConnect(IPAddress.Loopback, port, null, null);
                    if (!ar.AsyncWaitHandle.WaitOne(timeoutMs)) return -1;
                    c.EndConnect(ar);
                    c.ReceiveTimeout = timeoutMs;
                    c.SendTimeout = timeoutMs;
                    var ns = c.GetStream();
                    byte[] req = Encoding.ASCII.GetBytes("GET " + path + " HTTP/1.1\r\nHost: 127.0.0.1:" + port + "\r\nConnection: close\r\n\r\n");
                    ns.Write(req, 0, req.Length);
                    string head = ReadHead(ns);
                    if (head == null) return -1;
                    string[] first = head.Split(new[] { "\r\n" }, StringSplitOptions.None)[0].Split(new[] { ' ' });
                    int code;
                    return first.Length >= 2 && int.TryParse(first[1], out code) ? code : -1;
                }
            }
            catch (Exception ex) { Log("Request " + path + " on port " + port + " failed: " + ex.Message); return -1; }
        }

        private static bool SelfTest()
        {
            for (int i = 0; i < 3; i++)
            {
                if (Request(_port, "/api/hello", 3000) == 200) return true;
                Thread.Sleep(300);
            }
            return false;
        }

        private static void RotateLog()
        {
            try
            {
                var fi = new FileInfo(_logPath);
                if (fi.Exists && fi.Length > 512 * 1024)
                {
                    string old = _logPath + ".1";
                    if (File.Exists(old)) File.Delete(old);
                    File.Move(_logPath, old);
                }
            }
            catch { }
        }

        internal static void Log(string msg)
        {
            if (_logPath == null) return;
            try
            {
                lock (LogLock) File.AppendAllText(_logPath, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss.fff") + "  " + msg + Environment.NewLine);
            }
            catch { }
        }

        private static void Fatal(string what, Exception ex)
        {
            Log("FATAL " + what + (ex != null ? ": " + ex : ""));
            if (_headless) { Console.Error.WriteLine(what + (ex != null ? ": " + ex : "")); return; }
            try
            {
                MessageBox.Show(what + (ex != null ? ":\n\n" + ex.Message : "") + "\n\nDetails were written to:\n" + _logPath,
                    "Halnagad", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
            catch { }
        }

        private static string ResolveDataDir()
        {
            string exeDir = AppDomain.CurrentDomain.BaseDirectory;
            bool portable = File.Exists(Path.Combine(exeDir, "portable.flag"));
            try
            {
                var drive = new DriveInfo(Path.GetPathRoot(exeDir));
                if (drive.DriveType == DriveType.Removable) portable = true;
            }
            catch { }
            string dir = portable
                ? Path.Combine(exeDir, "HalnagadData")
                : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Halnagad");
            Directory.CreateDirectory(dir);
            return dir;
        }

        private static void LoadApp()
        {
            var asm = Assembly.GetExecutingAssembly();
            using (var s = asm.GetManifestResourceStream("app.zip"))
            {
                if (s == null) throw new InvalidOperationException("Embedded app is missing (app.zip resource).");
                using (var zip = new ZipArchive(s, ZipArchiveMode.Read))
                {
                    foreach (var e in zip.Entries)
                    {
                        if (e.FullName.EndsWith("/")) continue;
                        using (var es = e.Open())
                        using (var ms = new MemoryStream())
                        {
                            es.CopyTo(ms);
                            Files["/" + e.FullName.Replace('\\', '/')] = ms.ToArray();
                        }
                    }
                }
            }
        }

        private static void StartServer(bool random = false)
        {
            _listener = null;
            for (int i = 0; i < 25 && !random; i++)
            {
                try
                {
                    _listener = new TcpListener(IPAddress.Loopback, PreferredPort + i);
                    _listener.Start();
                    _port = PreferredPort + i;
                    break;
                }
                catch (SocketException ex) { Log("Port " + (PreferredPort + i) + " unavailable: " + ex.SocketErrorCode); _listener = null; }
            }
            if (_listener == null)
            {
                _listener = new TcpListener(IPAddress.Loopback, 0);
                _listener.Start();
                _port = ((IPEndPoint)_listener.LocalEndpoint).Port;
            }
            var t = new Thread(AcceptLoop) { IsBackground = true, Name = "http" };
            t.Start();
        }

        private static void AcceptLoop()
        {
            var listener = _listener;
            int failures = 0;
            while (!_stopping && listener == _listener)
            {
                TcpClient c;
                try { c = listener.AcceptTcpClient(); failures = 0; }
                catch (Exception ex)
                {
                    if (_stopping || listener != _listener) return;
                    Log("Accept failed: " + ex.Message);
                    if (++failures > 50) { Log("Too many accept failures; server thread stopping"); return; }
                    Thread.Sleep(100);
                    continue;
                }
                ThreadPool.QueueUserWorkItem(delegate { Handle(c); });
            }
        }

        private static void Handle(TcpClient client)
        {
            using (client)
            {
                try
                {
                    client.ReceiveTimeout = 15000;
                    var ns = client.GetStream();
                    string head = ReadHead(ns);
                    if (head == null) return;
                    string[] lines = head.Split(new[] { "\r\n" }, StringSplitOptions.None);
                    string[] req = lines[0].Split(new[] { ' ' });
                    if (req.Length < 2) return;
                    string method = req[0];
                    string target = req[1];
                    string host = "";
                    long contentLength = 0;
                    for (int i = 1; i < lines.Length; i++)
                    {
                        int k = lines[i].IndexOf(':');
                        if (k <= 0) continue;
                        string name = lines[i].Substring(0, k).Trim().ToLowerInvariant();
                        string val = lines[i].Substring(k + 1).Trim();
                        if (name == "host") host = val.ToLowerInvariant();
                        else if (name == "content-length") long.TryParse(val, out contentLength);
                    }
                    // Only answer requests addressed to this loopback origin (blocks DNS-rebinding).
                    if (host != "127.0.0.1:" + _port && host != "localhost:" + _port)
                    {
                        Send(ns, 403, "text/plain; charset=utf-8", Encoding.UTF8.GetBytes("Forbidden"), method == "HEAD");
                        return;
                    }
                    if (contentLength > 0 && contentLength < 65536) { var skip = new byte[contentLength]; int read = 0; while (read < contentLength) { int n = ns.Read(skip, read, (int)contentLength - read); if (n <= 0) break; read += n; } }

                    string path = target;
                    int q = path.IndexOf('?');
                    if (q >= 0) path = path.Substring(0, q);
                    path = Uri.UnescapeDataString(path);

                    if (Interlocked.Increment(ref _requestsLogged) <= 15) Log("Request: " + method + " " + path);
                    if (path == "/api/open")
                    {
                        // A second launch asked for a window: keep this instance alive and open one.
                        Interlocked.Exchange(ref _byeTicks, 0);
                        Interlocked.Exchange(ref _lastBeatTicks, DateTime.UtcNow.Ticks);
                        Send(ns, 200, "application/json", Encoding.UTF8.GetBytes("{\"ok\":true}"), false);
                        ThreadPool.QueueUserWorkItem(delegate { OpenWindow(_port); });
                        return;
                    }
                    if (path == "/api/hello") { Send(ns, 200, "application/json", Encoding.UTF8.GetBytes("{\"host\":\"halnagad\",\"version\":\"" + Version + "\",\"update\":\"" + (Installer.ReadyVersion ?? "") + "\"}"), false); return; }
                    if (path == "/api/heartbeat") { Interlocked.Exchange(ref _lastBeatTicks, DateTime.UtcNow.Ticks); _gotBeat = true; Interlocked.Exchange(ref _byeTicks, 0); Send(ns, 204, "text/plain", new byte[0], false); return; }
                    if (path == "/api/bye") { Interlocked.Exchange(ref _byeTicks, DateTime.UtcNow.Ticks); Send(ns, 204, "text/plain", new byte[0], false); return; }
                    if (method != "GET" && method != "HEAD") { Send(ns, 405, "text/plain", new byte[0], false); return; }

                    if (path == "/" || path == "") path = "/index.html";
                    byte[] body;
                    if (path.Contains("..") || !Files.TryGetValue(path, out body))
                    {
                        Send(ns, 404, "text/plain; charset=utf-8", Encoding.UTF8.GetBytes("Not found"), method == "HEAD");
                        return;
                    }
                    Send(ns, 200, Mime(path), body, method == "HEAD");
                }
                catch (Exception ex) { Log("Request error: " + ex.Message); }
            }
        }

        private static string ReadHead(NetworkStream ns)
        {
            var buf = new List<byte>(1024);
            int b;
            while ((b = ns.ReadByte()) >= 0)
            {
                buf.Add((byte)b);
                int n = buf.Count;
                if (n >= 4 && buf[n - 4] == 13 && buf[n - 3] == 10 && buf[n - 2] == 13 && buf[n - 1] == 10)
                    return Encoding.ASCII.GetString(buf.ToArray(), 0, n - 4);
                if (n > 32768) return null;
            }
            return null;
        }

        private static void Send(NetworkStream ns, int code, string type, byte[] body, bool headOnly)
        {
            string reason = code == 200 ? "OK" : code == 204 ? "No Content" : code == 403 ? "Forbidden" : code == 404 ? "Not Found" : "Method Not Allowed";
            var sb = new StringBuilder();
            sb.Append("HTTP/1.1 ").Append(code).Append(' ').Append(reason).Append("\r\n");
            sb.Append("Content-Type: ").Append(type).Append("\r\n");
            sb.Append("Content-Length: ").Append(body.Length).Append("\r\n");
            sb.Append("Cache-Control: no-cache\r\n");
            sb.Append("X-Content-Type-Options: nosniff\r\n");
            sb.Append("Cross-Origin-Resource-Policy: same-origin\r\n");
            sb.Append("Connection: close\r\n\r\n");
            byte[] h = Encoding.ASCII.GetBytes(sb.ToString());
            ns.Write(h, 0, h.Length);
            if (!headOnly && body.Length > 0) ns.Write(body, 0, body.Length);
            ns.Flush();
        }

        private static string Mime(string p)
        {
            string e = Path.GetExtension(p).ToLowerInvariant();
            switch (e)
            {
                case ".html": return "text/html; charset=utf-8";
                case ".js": case ".mjs": return "text/javascript; charset=utf-8";
                case ".css": return "text/css; charset=utf-8";
                case ".json": return "application/json";
                case ".svg": return "image/svg+xml";
                case ".png": return "image/png";
                case ".ico": return "image/x-icon";
                case ".wasm": return "application/wasm";
                case ".woff2": return "font/woff2";
                case ".bcmap": return "application/octet-stream";
                case ".pfb": return "application/octet-stream";
                case ".gz": return "application/octet-stream";
                default: return "application/octet-stream";
            }
        }

        private static readonly string[] Browsers =
        {
            @"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe",
            @"%ProgramFiles%\Microsoft\Edge\Application\msedge.exe",
            @"%LocalAppData%\Microsoft\Edge\Application\msedge.exe",
            @"%ProgramFiles%\Google\Chrome\Application\chrome.exe",
            @"%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe",
            @"%LocalAppData%\Google\Chrome\Application\chrome.exe",
            @"%ProgramFiles%\BraveSoftware\Brave-Browser\Application\brave.exe",
        };

        private static void OpenWindow(int port)
        {
            string url = "http://127.0.0.1:" + port + "/";
            string profile = Path.Combine(_dataDir ?? ResolveDataDir(), "BrowserProfile");
            foreach (string b in Browsers)
            {
                string exe = Environment.ExpandEnvironmentVariables(b);
                if (!File.Exists(exe)) continue;
                try
                {
                    var psi = new ProcessStartInfo(exe,
                        "--app=\"" + url + "\" --user-data-dir=\"" + profile + "\" --no-first-run --no-default-browser-check " +
                        "--disable-features=Translate,msEdgeTranslate --window-size=1440,920 --class=Halnagad " +
                        "--disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows")
                    { UseShellExecute = false };
                    Process.Start(psi);
                    Log("Opened window with " + exe + " -> " + url);
                    return;
                }
                catch (Exception ex) { Log("Could not start " + exe + ": " + ex.Message); }
            }
            Log("No Edge/Chrome/Brave found; opening default browser");
            try { Process.Start(url); } catch (Exception ex) { Log("Default browser failed: " + ex.Message); }
        }

        private static void SetupTray()
        {
            Icon icon = null;
            try { icon = Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location); } catch { }
            var menu = new ContextMenuStrip();
            menu.Items.Add("Open Halnagad window", null, delegate { OpenWindow(_port); });
            menu.Items.Add("Open in default browser", null, delegate { try { Process.Start("http://127.0.0.1:" + _port + "/"); } catch { } });
            if (Installer.IsInstalledCopy)
            {
                var auto = new ToolStripMenuItem("Update automatically") { CheckOnClick = true, Checked = Installer.AutoUpdate };
                auto.CheckedChanged += delegate { try { Installer.AutoUpdate = auto.Checked; } catch (Exception ex) { Log("Update setting: " + ex.Message); } };
                menu.Items.Add(auto);
                menu.Items.Add("Check for updates now", null, delegate { ThreadPool.QueueUserWorkItem(delegate { CheckNow(); }); });
            }
            menu.Items.Add("Open log folder", null, delegate { try { Process.Start("explorer.exe", "\"" + _dataDir + "\""); } catch { } });
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Exit Halnagad", null, delegate { Application.Exit(); });
            _tray = new NotifyIcon
            {
                Icon = icon ?? SystemIcons.Application,
                Text = "Halnagad (running on this PC only)",
                Visible = true,
                ContextMenuStrip = menu,
            };
            _tray.DoubleClick += delegate { OpenWindow(_port); };
        }

        private static void NotifyUpdate(string v)
        {
            try { _tray.ShowBalloonTip(8000, "Halnagad " + v + " is ready", "Close Halnagad and open it again to use the new version.", ToolTipIcon.Info); } catch { }
        }

        private static void CheckNow()
        {
            string msg;
            try
            {
                if (Installer.CheckAndApply() || Installer.ReadyVersion != null) { NotifyUpdate(Installer.ReadyVersion); return; }
                msg = "You have the latest version (" + Version + ").";
            }
            catch (Exception ex) { Log("Update check failed: " + ex.Message); msg = "Could not check for updates. Check your internet connection and try again."; }
            try { _tray.ShowBalloonTip(6000, "Halnagad", msg, ToolTipIcon.Info); } catch { }
        }

        private static void CheckLifetime()
        {
            var now = DateTime.UtcNow;
            long last = Interlocked.Read(ref _lastBeatTicks);
            long bye = Interlocked.Read(ref _byeTicks);
            if (_gotBeat)
            {
                // window closed: a goodbye with no heartbeat after it, or heartbeats stopped
                if (bye > 0 && bye >= last && (now - new DateTime(bye, DateTimeKind.Utc)).TotalSeconds > 6) { Log("Window closed; shutting down"); Application.Exit(); }
                else if ((now - new DateTime(last, DateTimeKind.Utc)).TotalSeconds > IdleLimitSeconds) { Log("No heartbeat for " + IdleLimitSeconds + " s; shutting down"); Application.Exit(); }
            }
            else if ((now - _started).TotalSeconds > 45)
            {
                // never connected (no supported browser?) - keep running in the tray, tell the user once
                _started = DateTime.MaxValue.AddDays(-1);
                Log("No window has connected yet (requests so far: " + _requestsLogged + ")");
                _tray.ShowBalloonTip(8000, "Halnagad is running", "Open it from the tray icon or visit http://127.0.0.1:" + _port + "/", ToolTipIcon.Info);
            }
        }
    }
}
