$ErrorActionPreference = 'Stop'
$source = Join-Path $PSScriptRoot '..\..'
$stage = Join-Path $env:RUNNER_TEMP 'eko-pdf-msix-stage'
$out = Join-Path $source 'EKO_PDF_0.1.2_x64.msix'
New-Item -ItemType Directory -Force -Path (Join-Path $stage 'Assets') | Out-Null
Copy-Item (Join-Path $PSScriptRoot 'AppxManifest.xml') (Join-Path $stage 'AppxManifest.xml')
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
