Add-Type -AssemblyName System.Drawing

$brand = $PSScriptRoot
$root = Split-Path -Parent $brand
$ErrorActionPreference = "Stop"

function New-RoundedPath([double]$size, [double]$radius) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = [float]($radius * 2)
  $s = [float]$size
  $path.AddArc([float]0, [float]0, $d, $d, [float]180, [float]90)
  $path.AddArc([float]($s - $d), [float]0, $d, $d, [float]270, [float]90)
  $path.AddArc([float]($s - $d), [float]($s - $d), $d, $d, [float]0, [float]90)
  $path.AddArc([float]0, [float]($s - $d), $d, $d, [float]90, [float]90)
  $path.CloseFigure()
  return $path
}

function Draw-OrbtMark($g, [double]$s, $fg = [System.Drawing.Color]::White, $bg = [System.Drawing.Color]::Black) {
  $cx = [float]($s * 0.5)
  $cy = [float]($s * 0.5)
  $pr = [float]($s * 0.219)
  $rx = [float]($s * 0.371)
  $ry = [float]($s * 0.121)
  $penWidth = [float]([Math]::Max(1.0, $s * 0.0137))
  $bgBrush = New-Object System.Drawing.SolidBrush -ArgumentList $fg
  $pen = New-Object System.Drawing.Pen -ArgumentList $fg, $penWidth
  $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $rect = New-Object System.Drawing.RectangleF -ArgumentList ([float](-$rx)), ([float](-$ry)), ([float]($rx * 2)), ([float]($ry * 2))

  $state = $g.Save()
  $g.TranslateTransform($cx, $cy)
  $g.RotateTransform([float]-20)
  $g.DrawEllipse($pen, $rect)
  $g.Restore($state)

  $g.FillEllipse($bgBrush, [float]($cx - $pr), [float]($cy - $pr), [float]($pr * 2), [float]($pr * 2))

  $clip = New-Object System.Drawing.Drawing2D.GraphicsPath
  $clip.AddEllipse([float]($cx - $pr), [float]($cy - $pr), [float]($pr * 2), [float]($pr * 2))
  $state = $g.Save()
  $g.SetClip($clip)
  $g.TranslateTransform($cx, $cy)
  $g.RotateTransform([float]-20)
  $cutPen = New-Object System.Drawing.Pen -ArgumentList $bg, ([float]($penWidth * 1.8))
  $g.DrawArc($cutPen, $rect, [float]0, [float]180)
  $g.Restore($state)
  $cutPen.Dispose()
  $clip.Dispose()

  $state = $g.Save()
  $g.TranslateTransform($cx, $cy)
  $g.RotateTransform([float]-20)
  $angle = -48 * [Math]::PI / 180
  $dx = [float]([Math]::Cos($angle) * $rx)
  $dy = [float]([Math]::Sin($angle) * $ry)
  $dr = [float]($s * 0.027)
  $g.FillEllipse($bgBrush, [float]($dx - $dr), [float]($dy - $dr), [float]($dr * 2), [float]($dr * 2))
  $g.Restore($state)

  $bgBrush.Dispose()
  $pen.Dispose()
}

function New-IconBitmap([int]$size, [bool]$background) {
  $bmp = New-Object System.Drawing.Bitmap -ArgumentList $size, $size, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)
  if ($background) {
    $shape = New-RoundedPath ([double]$size) ([double]$size * 0.22)
    $g.FillPath([System.Drawing.Brushes]::Black, $shape)
    $shape.Dispose()
  }
  Draw-OrbtMark $g ([double]$size)
  $g.Dispose()
  return $bmp
}

function Save-Png($bmp, [string]$path) {
  $dir = Split-Path -Parent $path
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
}

function Save-Icon([int]$size, [string]$path, [bool]$background = $true) {
  $bmp = New-IconBitmap $size $background
  Save-Png $bmp $path
  $bmp.Dispose()
}

function Save-Identity([int]$size, [string]$path, [bool]$light = $false) {
  $bmp = New-Object System.Drawing.Bitmap -ArgumentList $size, $size, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $bg = if ($light) { [System.Drawing.Color]::FromArgb(253, 252, 252) } else { [System.Drawing.Color]::FromArgb(19, 16, 16) }
  $fg = if ($light) { [System.Drawing.Color]::FromArgb(23, 24, 28) } else { [System.Drawing.Color]::White }
  $g.Clear($bg)
  Draw-OrbtMark $g ([double]$size) $fg $bg
  $g.Dispose()
  Save-Png $bmp $path
  $bmp.Dispose()
}

function Save-Ico([string]$path, [int[]]$sizes, [bool]$background = $true) {
  $images = @()
  foreach ($size in $sizes) {
    $bmp = New-IconBitmap $size $background
    $stream = New-Object System.IO.MemoryStream
    $bmp.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
    $images += ,$stream.ToArray()
    $stream.Dispose()
    $bmp.Dispose()
  }

  $out = New-Object System.IO.MemoryStream
  $writer = New-Object System.IO.BinaryWriter($out)
  $writer.Write([UInt16]0)
  $writer.Write([UInt16]1)
  $writer.Write([UInt16]$sizes.Count)
  $offset = 6 + 16 * $sizes.Count
  for ($i = 0; $i -lt $sizes.Count; $i++) {
    $size = $sizes[$i]
    $dimension = if ($size -ge 256) { 0 } else { $size }
    $data = $images[$i]
    $writer.Write([byte]$dimension)
    $writer.Write([byte]$dimension)
    $writer.Write([byte]0)
    $writer.Write([byte]0)
    $writer.Write([UInt16]1)
    $writer.Write([UInt16]32)
    $writer.Write([UInt32]$data.Length)
    $writer.Write([UInt32]$offset)
    $offset += $data.Length
  }
  foreach ($data in $images) { $writer.Write($data) }
  $writer.Flush()
  [System.IO.File]::WriteAllBytes($path, $out.ToArray())
  $writer.Dispose()
  $out.Dispose()
}

function ConvertTo-BigEndian([UInt32]$value) {
  $bytes = [System.BitConverter]::GetBytes($value)
  [Array]::Reverse($bytes)
  return [byte[]]$bytes
}

function Save-Icns([string]$path) {
  $entries = @(
    @{ Type = "icp4"; Size = 16 },
    @{ Type = "icp5"; Size = 32 },
    @{ Type = "icp6"; Size = 64 },
    @{ Type = "ic07"; Size = 128 },
    @{ Type = "ic08"; Size = 256 },
    @{ Type = "ic09"; Size = 512 },
    @{ Type = "ic10"; Size = 1024 }
  )
  $chunks = @()
  $total = 8
  foreach ($entry in $entries) {
    $bmp = New-IconBitmap $entry.Size $true
    $stream = New-Object System.IO.MemoryStream
    $bmp.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
    $data = $stream.ToArray()
    $chunks += ,@{ Type = $entry.Type; Data = $data }
    $total += 8 + $data.Length
    $stream.Dispose()
    $bmp.Dispose()
  }

  $out = New-Object System.IO.MemoryStream
  $writer = New-Object System.IO.BinaryWriter($out)
  $writer.Write([System.Text.Encoding]::ASCII.GetBytes("icns"))
  $writer.Write((ConvertTo-BigEndian ([UInt32]$total)))
  foreach ($chunk in $chunks) {
    $writer.Write([System.Text.Encoding]::ASCII.GetBytes($chunk.Type))
    $writer.Write((ConvertTo-BigEndian ([UInt32](8 + $chunk.Data.Length))))
    $writer.Write($chunk.Data)
  }
  $writer.Flush()
  [System.IO.File]::WriteAllBytes($path, $out.ToArray())
  $writer.Dispose()
  $out.Dispose()
}

function Save-FaviconSvg([string]$path) {
  $svg = @'
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512" role="img" aria-label="Orbt">
<rect width="512" height="512" fill="#131010"/>
<g fill="none" stroke="#ffffff" stroke-width="21"><g transform="rotate(-20 256 256)"><ellipse cx="256" cy="256" rx="190" ry="62"/></g></g>
<circle cx="256" cy="256" r="112" fill="#ffffff"/>
<clipPath id="orbt-favicon"><circle cx="256" cy="256" r="112"/></clipPath>
<g clip-path="url(#orbt-favicon)"><g transform="rotate(-20 256 256)" fill="none" stroke="#131010" stroke-width="38"><path d="M446 256A190 62 0 0 1 66 256"/></g></g>
<g transform="rotate(-20 256 256)" fill="#ffffff"><circle cx="383" cy="210" r="17"/></g>
</svg>
'@
  [System.IO.File]::WriteAllText($path, $svg)
}

function Save-Lockup([string]$path) {
  $width = 1600
  $height = 900
  $bmp = New-Object System.Drawing.Bitmap -ArgumentList $width, $height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $g.Clear([System.Drawing.Color]::Black)
  $mark = New-IconBitmap 512 $false
  # The mark is centred in its own box, so the box sits where the old 0.449/0.559 artwork put it.
  $g.DrawImage($mark, [float]57.5, [float]207.5, [float]640, [float]640)
  $mark.Dispose()
  $font = New-Object System.Drawing.Font -ArgumentList "Arial Black", ([float]250), ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
  $g.DrawString("ORBT", $font, [System.Drawing.Brushes]::White, [float]740, [float]290)
  $font.Dispose()
  $g.Dispose()
  Save-Png $bmp $path
  $bmp.Dispose()
}

Save-Icon 1024 (Join-Path $brand "orbt-mark.png") $false
Save-Icon 1024 (Join-Path $brand "orbt-app-icon.png") $true
Save-Lockup (Join-Path $brand "orbt-lockup.png")

$identity = Join-Path $root "packages/identity"
Save-Identity 512 (Join-Path $identity "mark-512x512.png")
Save-Identity 512 (Join-Path $identity "mark-512x512-light.png") $true
Save-Identity 192 (Join-Path $identity "mark-192x192.png")
Save-Identity 96 (Join-Path $identity "mark-96x96.png")

foreach ($channel in @("prod", "dev", "beta")) {
  $dir = Join-Path $root "packages/desktop/icons/$channel"
  Save-Icon 1024 (Join-Path $dir "icon.png") $true
  foreach ($entry in @(
      @(32, "32x32.png"),
      @(64, "64x64.png"),
      @(128, "128x128.png"),
      @(256, "128x128@2x.png"),
      @(256, "dock.png"),
      @(30, "Square30x30Logo.png"),
      @(44, "Square44x44Logo.png"),
      @(71, "Square71x71Logo.png"),
      @(89, "Square89x89Logo.png"),
      @(107, "Square107x107Logo.png"),
      @(142, "Square142x142Logo.png"),
      @(150, "Square150x150Logo.png"),
      @(284, "Square284x284Logo.png"),
      @(310, "Square310x310Logo.png"),
      @(50, "StoreLogo.png")
    )) {
    Save-Icon ([int]$entry[0]) (Join-Path $dir $entry[1]) $true
  }
  Save-Ico (Join-Path $dir "icon.ico") @(16, 32, 48, 64, 128, 256) $true
  Save-Icns (Join-Path $dir "icon.icns")
}

# The macOS 26 Icon Composer asset is one full-bleed square; the system applies its own mask.
Save-Identity 1024 (Join-Path $root "packages/desktop/icons/prod/icon.icon/Assets/icon.png")

$public = Join-Path $root "packages/ui/src/assets/favicon"
Save-Icon 96 (Join-Path $public "favicon-96x96.png") $true
Save-Icon 96 (Join-Path $public "favicon-96x96-v3.png") $true
Save-Icon 180 (Join-Path $public "apple-touch-icon.png") $true
Save-Icon 180 (Join-Path $public "apple-touch-icon-v3.png") $true
Save-Icon 192 (Join-Path $public "web-app-manifest-192x192.png") $true
Save-Icon 512 (Join-Path $public "web-app-manifest-512x512.png") $true
Save-Ico (Join-Path $public "favicon.ico") @(16, 32, 48, 64) $true
Save-Ico (Join-Path $public "favicon-v3.ico") @(16, 32, 48, 64) $true
Save-FaviconSvg (Join-Path $public "favicon.svg")
Save-FaviconSvg (Join-Path $public "favicon-v3.svg")

Write-Output "Orbt icons generated."
