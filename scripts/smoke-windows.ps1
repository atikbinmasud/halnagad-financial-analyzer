# Installs, runs, updates and uninstalls the freshly built app on Windows. Run after build.ps1.
# It uses the real per-user install location, so run it on a build machine, not on a PC where you use Halnagad.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$rel = "$root\release"
$dir = "$env:LOCALAPPDATA\Programs\Halnagad"
$exe = "$dir\Halnagad.exe"
$key = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Halnagad"
$data = "$env:LOCALAPPDATA\Halnagad"
$version = (Get-Content "$root\package.json" -Raw | ConvertFrom-Json).version
if ((Test-Path $dir) -and -not $env:CI) { throw "Halnagad is installed on this PC; not touching it." }

function Check($ok, $what) { if (-not $ok) { if (Test-Path "$data\halnagad.log") { Get-Content "$data\halnagad.log" -Tail 60 }; throw "FAILED: $what" }; Write-Host "ok  $what" }
function Run($file, $arguments) { $p = Start-Process $file $arguments -PassThru; if (-not $p.WaitForExit(90000)) { $p.Kill(); throw "$file $arguments did not finish" }; $p.ExitCode }
function Hello { for ($i = 0; $i -lt 40; $i++) { try { $port = Get-Content "$data\port.txt"; return Invoke-RestMethod "http://127.0.0.1:$port/api/hello" -TimeoutSec 2 } catch { Start-Sleep -Milliseconds 500 } }; return $null }
function Installed { (Get-Item $exe).VersionInfo.FileVersion }

Check ((Run "$rel\Halnagad-Setup.exe" "--install --quiet") -eq 0) "setup finishes"
Check ((Installed) -eq "$version.0") "version $version is installed"
Check (Test-Path "$([Environment]::GetFolderPath('Programs'))\Halnagad.lnk") "Start menu shortcut"
Check (Test-Path "$([Environment]::GetFolderPath('DesktopDirectory'))\Halnagad.lnk") "desktop shortcut"
Check ((Get-ItemProperty $key).DisplayVersion -eq $version) "listed in installed apps"

Remove-Item "$data\port.txt" -ErrorAction SilentlyContinue
$app = Start-Process $exe "--serve-only" -PassThru
Check ((Hello).version -eq $version) "installed app runs"

# A newer build, offered by a local server, first with a wrong checksum.
$new = "$rel\smoke"; New-Item -ItemType Directory -Force $new | Out-Null
$cs = [IO.File]::ReadAllText("$root\launcher\Halnagad.cs").Replace("$version.0", "99.0.0.0").Replace("Version = `"$version`"", "Version = `"99.0.0`"")
[IO.File]::WriteAllText("$new\Halnagad.cs", $cs)
$csc = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
& $csc /nologo /target:winexe /out:"$new\Halnagad.exe" /resource:"$root\launcher\app.zip,app.zip" /reference:System.IO.Compression.dll /reference:System.Windows.Forms.dll /reference:System.Drawing.dll "$new\Halnagad.cs" "$root\launcher\Installer.cs"
Check ($LASTEXITCODE -eq 0) "test update compiles"
$server = Start-Process node "-e `"require('http').createServer((q,r)=>{try{r.end(require('fs').readFileSync('.'+q.url))}catch(e){r.statusCode=404;r.end()}}).listen(47999,'127.0.0.1')`"" -WorkingDirectory $new -PassThru -WindowStyle Hidden
Start-Sleep 2
$env:HALNAGAD_TEST_UPDATES = "http://127.0.0.1:47999/"
try {
    [IO.File]::WriteAllText("$new\update.json", "{`"version`":`"99.0.0`",`"sha256`":`"$('0' * 64)`"}")
    Check ((Run $exe "--update-now --quiet") -eq 2) "a download with a wrong checksum is refused"
    Check ((Installed) -eq "$version.0") "the installed version is untouched"
    $sha = (Get-FileHash "$new\Halnagad.exe" -Algorithm SHA256).Hash
    [IO.File]::WriteAllText("$new\update.json", "{`"version`":`"99.0.0`",`"sha256`":`"$sha`"}")
    Check (-not $app.HasExited) "the old version is still running"
    Check ((Run $exe "--update-now --quiet") -eq 10) "updates while the app is running"
    Check ((Installed) -eq "99.0.0.0") "the new version is in place"
    Check ((Run $exe "--update-now --quiet") -eq 0) "does nothing when up to date"
} finally { $server.Kill(); $env:HALNAGAD_TEST_UPDATES = $null }
$app.Kill(); $app.WaitForExit()

Remove-Item "$data\port.txt" -ErrorAction SilentlyContinue
$app = Start-Process $exe -PassThru
Check ((Hello).version -eq "99.0.0") "the updated app opens"
Start-Sleep 3
Check (-not (Get-ChildItem "$dir\Halnagad.old-*.exe")) "the old version is cleaned up"
Check ((Get-ItemProperty $key).DisplayVersion -eq "99.0.0") "installed apps shows the new version"

Check ((Run $exe "--uninstall --quiet") -eq 0) "uninstall finishes"
for ($i = 0; $i -lt 20 -and (Test-Path $dir); $i++) { Start-Sleep 1 }
Check (-not (Test-Path $dir)) "program files are removed"
Check (-not (Test-Path $key)) "no longer listed in installed apps"
Check (Test-Path "$data\halnagad.log") "saved data is kept"
Remove-Item $new -Recurse -Force
Write-Host "All Windows checks passed" -ForegroundColor Green
