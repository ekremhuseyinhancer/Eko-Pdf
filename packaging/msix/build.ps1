$ErrorActionPreference = 'Stop'
$source = Join-Path $PSScriptRoot '..\..'
$stage = Join-Path $env:RUNNER_TEMP 'eko-pdf-msix-stage'
# The Store only offers an update when this version is higher than the published one,
# so it always follows src-tauri/tauri.conf.json (MSIX needs four parts; the Store requires the last to be 0).
$version = (Get-Content (Join-Path $source 'src-tauri\tauri.conf.json') -Raw | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw "Unexpected app version: $version" }
$out = Join-Path $source "EKO_PDF_${version}_x64.msix"
New-Item -ItemType Directory -Force -Path (Join-Path $stage 'Assets') | Out-Null
$manifest = Get-Content (Join-Path $PSScriptRoot 'AppxManifest.xml') -Raw
$manifest = $manifest -replace '(<Identity [^>]*Version=")[^"]+(")', "`${1}$version.0`${2}"
Set-Content -Path (Join-Path $stage 'AppxManifest.xml') -Value $manifest -Encoding UTF8
$binary = Join-Path $source 'src-tauri\target\release\eko-pdf.exe'
if (-not (Test-Path $binary)) { throw "Tauri binary missing: $binary" }
Copy-Item $binary (Join-Path $stage 'EkoPdf.exe')
$icon = Join-Path $source 'src-tauri\icons\icon.png'
Add-Type -AssemblyName System.Drawing
foreach ($asset in @(@('StoreLogo',50), @('Square150x150Logo',150), @('Square44x44Logo',44))) {
  $image = [System.Drawing.Image]::FromFile($icon)
  try {
    $bitmap = New-Object System.Drawing.Bitmap($asset[1], $asset[1])
    try {
      $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
      try {
        $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $graphics.DrawImage($image, 0, 0, $asset[1], $asset[1])
      } finally { $graphics.Dispose() }
      $bitmap.Save((Join-Path $stage "Assets\$($asset[0]).png"), [System.Drawing.Imaging.ImageFormat]::Png)
    } finally { $bitmap.Dispose() }
  } finally { $image.Dispose() }
}
$kit = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\bin'
$makeappx = Get-ChildItem $kit -Filter makeappx.exe -Recurse | Where-Object FullName -Match '\\x64\\' | Sort-Object FullName -Descending | Select-Object -First 1
if (-not $makeappx) { throw 'Windows SDK MakeAppx.exe not found' }
& $makeappx.FullName pack /d $stage /p $out /o
if ($LASTEXITCODE -ne 0) { throw "MakeAppx failed: $LASTEXITCODE" }
Write-Host "Created $out"
