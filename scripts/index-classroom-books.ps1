# Run with Windows PowerShell 5.1. The private index stays next to the classroom database.
$ErrorActionPreference = 'Stop'
$portalRoot = Split-Path $PSScriptRoot -Parent
$stateDir = if ($env:CLASSROOM_DATA) { $env:CLASSROOM_DATA } elseif ($env:AI_OFFICE_PROJECTS) { Join-Path $env:AI_OFFICE_PROJECTS 'classroom' } else { Join-Path $portalRoot 'server\projects\classroom' }
[void][IO.Directory]::CreateDirectory($stateDir)
$pdfTool = (Get-Command pdftoppm -ErrorAction SilentlyContinue).Source
if (!$pdfTool) {
  $pdfTool = Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\native\poppler\Library\bin\pdftoppm.exe'
}
if (!(Test-Path -LiteralPath $pdfTool)) { throw 'Install Poppler (pdftoppm) to index scanned books.' }
$inputs = @{
  english = if ($env:CLASSROOM_ENGLISH_FILE) { $env:CLASSROOM_ENGLISH_FILE } else { Join-Path ([Environment]::GetFolderPath('Desktop')) "english file\English File 5th Elementary - Student's Book.pdf" }
  words = if ($env:CLASSROOM_WORD_SKILLS) { $env:CLASSROOM_WORD_SKILLS } else { Join-Path $env:USERPROFILE 'Downloads\Oxford_Word_Skills_Elementary.pdf' }
}
Push-Location -LiteralPath $portalRoot
try {
  $spec = (& node --input-type=module -e "import { BOOKS, LESSONS } from './src/classroom/course.js'; console.log(JSON.stringify(Object.fromEntries(Object.entries(BOOKS).map(([key,b])=>[key,{offset:b.offset,pages:[...new Set(LESSONS.flatMap(l=>[l[key].page,l[key].page+1]))].sort((a,b)=>a-b)}]))));") | ConvertFrom-Json
  if ($LASTEXITCODE -ne 0) { throw 'Cannot read course page numbers.' }
} finally { Pop-Location }
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
[void][Windows.Graphics.Imaging.SoftwareBitmap,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
[void][Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
[void][Windows.Media.Ocr.OcrResult,Windows.Foundation,ContentType=WindowsRuntime]
[void][Windows.Globalization.Language,Windows.Globalization,ContentType=WindowsRuntime]
$toTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetGenericArguments().Count -eq 1 -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation*'
} | Select-Object -First 1
function Wait-Operation($operation, $type) {
  $task = $toTask.MakeGenericMethod($type).Invoke($null,@($operation))
  try { $task.Wait() } catch { throw "$($type.FullName): $($_.Exception.GetBaseException().Message)" }
  return $task.Result
}
$ocr = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('en-US'))
if (!$ocr) { throw 'Install the English OCR language pack for Windows.' }
$index = @{}
$prefix = Join-Path $stateDir ("ocr-page-" + $PID)
$png = $prefix + '.png'
$target = Join-Path $stateDir 'book-pages.json'
try {
  foreach ($key in @('english','words')) {
    $path = $inputs[$key]
    if (!(Test-Path -LiteralPath $path)) { Write-Warning "Missing book: $key"; continue }
    $indexedPages = @{}
    $settings = $spec.$key
    foreach ($printed in $settings.pages) {
      $physical = [int]$printed + [int]$settings.offset
      & $pdfTool -f $physical -l $physical -singlefile -scale-to 1550 -png $path $prefix
      if ($LASTEXITCODE -ne 0) { throw "Cannot render $key page $printed" }
      $memory = [IO.MemoryStream]::new([IO.File]::ReadAllBytes($png))
      $stream = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($memory)
      try {
        $decoder = Wait-Operation ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
        $bitmap = Wait-Operation ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
        try {
          $recognized = Wait-Operation ($ocr.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
          $lines = @($recognized.Lines | ForEach-Object { $_.Text })
          $indexedPages[[string]$printed] = $lines -join [Environment]::NewLine
        } finally { $bitmap.Dispose() }
      } finally { $stream.Dispose(); $memory.Dispose() }
    }
    $index[$key] = @{ size=(Get-Item -LiteralPath $path).Length; sha256=(Get-FileHash -Algorithm SHA256 -LiteralPath $path).Hash.ToLowerInvariant(); pages=$indexedPages }
    Write-Output "$key indexed: $($indexedPages.Count) pages"
  }
  $next = "$target.$PID.tmp"
  [IO.File]::WriteAllText($next,($index | ConvertTo-Json -Depth 5 -Compress),[Text.UTF8Encoding]::new($false))
  if ([IO.File]::Exists($target)) { [IO.File]::Replace($next,$target,$null) } else { [IO.File]::Move($next,$target) }
} finally {
  if ([IO.File]::Exists($png)) { [IO.File]::Delete($png) }
}
