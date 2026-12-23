// Per-user install, uninstall and automatic updates for Halnagad.exe (C# 5, no extra dependencies).
// Only the installed copy updates itself. The portable exe never goes online.
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace Halnagad
{
    internal static class Installer
    {
        private const string Releases = "https://github.com/atikbinmasud/halnagad-financial-analyzer/releases/";
        private const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Halnagad";
        private const long MaxDownload = 200L * 1024 * 1024;
        private static readonly object UpdateLock = new object();

        /// <summary>Version already swapped in and waiting for the next start, or null.</summary>
        internal static volatile string ReadyVersion;

        internal static string InstallDir
        {
            get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "Halnagad"); }
        }
        internal static string InstalledExe { get { return Path.Combine(InstallDir, "Halnagad.exe"); } }

        internal static bool IsInstalledCopy
        {
            get { return string.Equals(Path.GetFullPath(Assembly.GetExecutingAssembly().Location), Path.GetFullPath(InstalledExe), StringComparison.OrdinalIgnoreCase); }
        }

        /* ---------------------------- install ---------------------------- */

        internal static int Install(bool quiet)
        {
            bool upgrade = File.Exists(InstalledExe);
            if (!quiet)
            {
                string q = upgrade
                    ? "Halnagad is already installed. Replace it with version " + Program.Version + "?\n\nYour saved companies are kept."
                    : "Install Halnagad " + Program.Version + "?\n\nIt is installed for your Windows account only, with a Start menu and desktop shortcut. It updates itself from GitHub. Your financial data stays on this PC.";
                if (MessageBox.Show(q, "Halnagad Setup", MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return 1;
            }
            Directory.CreateDirectory(InstallDir);
            StopOthers();
            string incoming = Path.Combine(InstallDir, "Halnagad.new.exe");
            File.Copy(Assembly.GetExecutingAssembly().Location, incoming, true);
            Swap(incoming);
            Shortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Halnagad.lnk"));
            Shortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Halnagad.lnk"));
            Register();
            Program.Log("Installed " + Program.Version + " to " + InstallDir);
            if (!quiet) Process.Start(new ProcessStartInfo(InstalledExe) { UseShellExecute = false, WorkingDirectory = InstallDir });
            return 0;
        }

        internal static int Uninstall(bool quiet)
        {
            if (!quiet && MessageBox.Show("Remove Halnagad from this PC?\n\nYour saved companies are kept, in case you install it again.",
                "Uninstall Halnagad", MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return 1;
            StopOthers();
            TryDelete(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Halnagad.lnk"));
            TryDelete(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "Halnagad.lnk"));
            try { Registry.CurrentUser.DeleteSubKeyTree(UninstallKey, false); } catch (Exception ex) { Program.Log("Uninstall key: " + ex.Message); }
            // A running exe cannot delete itself, so a short command does it after we exit. Only our own files are named.
            if (Directory.Exists(InstallDir))
            {
                string cmd = "/d /c ping -n 3 127.0.0.1 >nul & del /f /q \"" + InstallDir + "\\Halnagad.exe\" \"" + InstallDir + "\\Halnagad.new.exe\" \"" + InstallDir + "\\Halnagad.old-*.exe\" & rmdir \"" + InstallDir + "\"";
                Process.Start(new ProcessStartInfo("cmd.exe", cmd) { UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = Path.GetTempPath() });
            }
            if (!quiet) MessageBox.Show("Halnagad was removed.", "Uninstall Halnagad", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return 0;
        }

        /// <summary>Runs when the installed copy starts: tidies up after an update and keeps the listed version right.</summary>
        internal static void AfterStart()
        {
            if (!IsInstalledCopy) return;
            try { foreach (string f in Directory.GetFiles(InstallDir, "Halnagad.old-*.exe")) TryDelete(f); } catch { }
            try { Register(); } catch (Exception ex) { Program.Log("Could not refresh the installed-apps entry: " + ex.Message); }
        }

        private static void Register()
        {
            using (var k = Registry.CurrentUser.CreateSubKey(UninstallKey))
            {
                k.SetValue("DisplayName", "Halnagad");
                k.SetValue("DisplayVersion", Program.Version);
                k.SetValue("Publisher", "Atik Bin Masud Sarker");
                k.SetValue("DisplayIcon", InstalledExe);
                k.SetValue("InstallLocation", InstallDir);
                k.SetValue("UninstallString", "\"" + InstalledExe + "\" --uninstall");
                k.SetValue("QuietUninstallString", "\"" + InstalledExe + "\" --uninstall --quiet");
                k.SetValue("EstimatedSize", (int)(new FileInfo(InstalledExe).Length / 1024), RegistryValueKind.DWord);
                k.SetValue("NoModify", 1, RegistryValueKind.DWord);
                k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            }
        }

        private static void Shortcut(string lnk)
        {
            try
            {
                Type t = Type.GetTypeFromProgID("WScript.Shell");
                object shell = Activator.CreateInstance(t);
                object s = t.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { lnk });
                Type st = s.GetType();
                st.InvokeMember("TargetPath", BindingFlags.SetProperty, null, s, new object[] { InstalledExe });
                st.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, s, new object[] { InstallDir });
                st.InvokeMember("Description", BindingFlags.SetProperty, null, s, new object[] { "Financial statement analyzer" });
                st.InvokeMember("Save", BindingFlags.InvokeMethod, null, s, null);
            }
            catch (Exception ex) { Program.Log("Shortcut " + lnk + ": " + ex.Message); }
        }

        private static void StopOthers()
        {
            int me = Process.GetCurrentProcess().Id;
            foreach (var pr in Process.GetProcessesByName("Halnagad"))
            {
                if (pr.Id == me) continue;
                try { pr.Kill(); pr.WaitForExit(5000); }
                catch (Exception ex) { Program.Log("Could not stop pid " + pr.Id + ": " + ex.Message); }
            }
        }

        private static void TryDelete(string f)
        {
            try { if (File.Exists(f)) File.Delete(f); } catch (Exception ex) { Program.Log("Could not delete " + f + ": " + ex.Message); }
        }

        /// <summary>Windows lets a running exe be renamed but not overwritten, so move it aside and move the new one in.</summary>
        private static void Swap(string incoming)
        {
            string old = null;
            if (File.Exists(InstalledExe))
            {
                old = Path.Combine(InstallDir, "Halnagad.old-" + DateTime.UtcNow.Ticks + ".exe");
                File.Move(InstalledExe, old);
            }
            try { File.Move(incoming, InstalledExe); }
            catch { if (old != null) File.Move(old, InstalledExe); throw; }
            if (old != null) { try { File.Delete(old); } catch { /* still running; removed at the next start */ } }
        }

        /* ---------------------------- updates ---------------------------- */

        private static string OffFlag { get { return Path.Combine(Program.DataDir, "updates-off.flag"); } }
        internal static bool AutoUpdate
        {
            get { return !File.Exists(OffFlag); }
            set { if (value) TryDelete(OffFlag); else File.WriteAllText(OffFlag, ""); }
        }

        internal static void StartBackgroundChecks(Action<string> onReady)
        {
            if (!IsInstalledCopy) return;
            var t = new Thread(delegate()
            {
                Thread.Sleep(5000);
                while (true)
                {
                    if (AutoUpdate)
                    {
                        try { if (CheckAndApply()) onReady(ReadyVersion); }
                        catch (Exception ex) { Program.Log("Update check failed: " + ex.Message); } // offline is normal
                    }
                    Thread.Sleep(TimeSpan.FromHours(6));
                }
            }) { IsBackground = true, Name = "updates" };
            t.Start();
        }

        /// <summary>Downloads and swaps in a newer version. Returns true when one was installed; it runs from the next start.</summary>
        internal static bool CheckAndApply()
        {
            lock (UpdateLock)
            {
                // Tests may point this at a server on this PC. Anything else is ignored.
                string test = Environment.GetEnvironmentVariable("HALNAGAD_TEST_UPDATES");
                if (test != null && !test.StartsWith("http://127.0.0.1:", StringComparison.Ordinal)) test = null;
                ServicePointManager.SecurityProtocol |= (SecurityProtocolType)3072; // TLS 1.2

                string manifest = Encoding.UTF8.GetString(Download((test ?? Releases + "latest/download/") + "update.json", 65536));
                Match v = Regex.Match(manifest, "\"version\"\\s*:\\s*\"(\\d+\\.\\d+\\.\\d+)\"");
                Match h = Regex.Match(manifest, "\"sha256\"\\s*:\\s*\"([0-9a-fA-F]{64})\"");
                if (!v.Success || !h.Success) throw new InvalidDataException("update.json is not valid");
                string version = v.Groups[1].Value;
                if (new Version(version) <= new Version(ReadyVersion ?? Program.Version)) { Program.Log("Up to date (latest is " + version + ")"); return false; }

                Program.Log("Downloading version " + version);
                byte[] exe = Download(test != null ? test + "Halnagad.exe" : Releases + "download/v" + version + "/Halnagad.exe", MaxDownload);
                string hash;
                using (var sha = SHA256.Create()) hash = BitConverter.ToString(sha.ComputeHash(exe)).Replace("-", "");
                if (!string.Equals(hash, h.Groups[1].Value, StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException("The download does not match its checksum; it was discarded");

                string incoming = Path.Combine(InstallDir, "Halnagad.new.exe");
                File.WriteAllBytes(incoming, exe);
                var actual = AssemblyName.GetAssemblyName(incoming).Version;
                if (actual.ToString(3) != version) { TryDelete(incoming); throw new InvalidDataException("Expected version " + version + " but the file is " + actual); }
                Swap(incoming);
                ReadyVersion = version;
                Program.Log("Version " + version + " is in place and runs from the next start");
                return true;
            }
        }

        private static byte[] Download(string url, long limit)
        {
            var req = (HttpWebRequest)WebRequest.Create(url);
            req.UserAgent = "Halnagad";
            req.Timeout = 20000;
            req.ReadWriteTimeout = 60000;
            using (var res = req.GetResponse())
            using (var s = res.GetResponseStream())
            using (var ms = new MemoryStream())
            {
                var buf = new byte[81920];
                int n;
                while ((n = s.Read(buf, 0, buf.Length)) > 0)
                {
                    ms.Write(buf, 0, n);
                    if (ms.Length > limit) throw new InvalidDataException("The download is larger than expected");
                }
                return ms.ToArray();
            }
        }
    }
}
