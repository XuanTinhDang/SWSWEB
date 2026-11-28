# Plate recognition host for the API (services/anprService.js): keeps the AI.ANPR V5 SDK of AItech loaded (COM
# "AItech.ClsAiAnprX64V5", installed and activated with the desktop application) and answers one request per line.
# Methods as the SDK document (AIAnpr-Document.pdf, "AI.ANPR V5 SDK"):
#   setDifficultyLevel(level)                       2 = trạm cân, bãi xe, cổng ra vào (single plates, ordinary cameras)
#   getNumberPlate(imageBase64, ref plateImage)     plate number + picture of the plate
#   getNumberPlateWithArea(imageBase64, ref original, ref plateImage, top, bottom, left, right)
#                                                   same, ignoring the margins (pixels) where no plate can be
# Older installs only have numberPlateFromStringBase64 (the call of the desktop): used when getNumberPlate is missing.
#   stdin : <id> TAB <top,bottom,left,right or empty> TAB <JPEG in base64>
#   stdout: {"id":..,"plate":"51C12345","image":"<plate picture in base64>"} or {"id":..,"error":".."}
# The first line sent is {"id":"0","ready":true} once the library is loaded (the first recognition loads the model).
param([string]$ProgId = 'AItech.ClsAiAnprX64V5', [int]$Level = 2)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8

function Send($value) {
  [Console]::Out.WriteLine(($value | ConvertTo-Json -Compress))
  [Console]::Out.Flush()
}

try {
  $anpr = New-Object -ComObject $ProgId
} catch {
  Send @{ id = '0'; ready = $false; error = "Không tải được thư viện nhận diện biển số $($ProgId): $($_.Exception.Message)" }
  exit 1
}
$methods = @($anpr | Get-Member -MemberType Method | ForEach-Object { $_.Name })
$hasV5 = $methods -contains 'getNumberPlate'
$hasArea = $methods -contains 'getNumberPlateWithArea'
if ($Level -ge 1 -and $Level -le 4 -and ($methods -contains 'setDifficultyLevel')) {
  try { $anpr.setDifficultyLevel($Level) } catch { }
}

function Read-Plate([string]$image, [string]$area) {
  $plateImage = ''
  if ($area -and $hasArea) {
    $m = [int[]]($area.Split(','))
    $original = ''
    $plate = $anpr.getNumberPlateWithArea($image, [ref]$original, [ref]$plateImage, $m[0], $m[1], $m[2], $m[3])
  } elseif ($hasV5) {
    $plate = $anpr.getNumberPlate($image, [ref]$plateImage)
  } else {
    $plate = $anpr.numberPlateFromStringBase64($image, [ref]$plateImage)
  }
  return @{ plate = [string]$plate; image = [string]$plateImage }
}

# Warm-up: the model is loaded by the first recognition (a few seconds), not by the first weighing.
try {
  Add-Type -AssemblyName System.Drawing
  $bmp = New-Object System.Drawing.Bitmap 320, 240
  $g = [System.Drawing.Graphics]::FromImage($bmp); $g.Clear([System.Drawing.Color]::Gray); $g.Dispose()
  $stream = New-Object System.IO.MemoryStream
  $bmp.Save($stream, [System.Drawing.Imaging.ImageFormat]::Jpeg); $bmp.Dispose()
  [void](Read-Plate ([Convert]::ToBase64String($stream.ToArray())) '')
} catch { }
Send @{ id = '0'; ready = $true; method = $(if ($hasV5) { 'getNumberPlate' } else { 'numberPlateFromStringBase64' }); level = $Level }

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  $parts = $line.Split("`t")
  if ($parts.Length -lt 3) { continue }
  try {
    $result = Read-Plate $parts[2] $parts[1]
    Send @{ id = $parts[0]; plate = $result.plate; image = $result.image }
  } catch {
    Send @{ id = $parts[0]; error = $_.Exception.Message }
  }
}
try { $anpr.dispose() } catch { }
