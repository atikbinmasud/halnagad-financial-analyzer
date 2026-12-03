# Builds release\Halnagad.exe (portable, single file) on Windows.
# Needs: Node.js 20+ (only to build), and the .NET Framework 4.x compiler that ships with Windows.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Push-Location $root
try {
    if (-not (Test-Path "node_modules")) { npm ci; if ($LASTEXITCODE -ne 0) { throw "npm ci failed" } }
    npm test;      if ($LASTEXITCODE -ne 0) { throw "Tests failed" }
    npm run build; if ($LASTEXITCODE -ne 0) { throw "Web build failed" }

    $zip = Join-Path $root "launcher\app.zip"
    if (Test-Path $zip) { Remove-Item $zip -Force }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [System.IO.Compression.ZipFile]::CreateFromDirectory((Join-Path $root "dist"), $zip, [System.IO.Compression.CompressionLevel]::Optimal, $false)

    $csc = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
    if (-not (Test-Path $csc)) { $csc = Join-Path $env:WINDIR "Microsoft.NET\Framework\v4.0.30319\csc.exe" }
    if (-not (Test-Path $csc)) { throw "csc.exe (.NET Framework 4.x) not found" }
    New-Item -ItemType Directory -Force -Path (Join-Path $root "release") | Out-Null
    & $csc /nologo /optimize+ /target:winexe /platform:anycpu `
        /out:"$root\release\Halnagad.exe" `
        /win32icon:"$root\launcher\halnagad.ico" `
        /resource:"$zip,app.zip" `
        /reference:System.IO.Compression.dll /reference:System.Windows.Forms.dll /reference:System.Drawing.dll `
        "$root\launcher\Halnagad.cs"
    if ($LASTEXITCODE -ne 0) { throw "Launcher build failed" }
    Write-Host "Built release\Halnagad.exe" -ForegroundColor Green
} finally { Pop-Location }
