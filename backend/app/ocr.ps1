$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType=WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType=WindowsRuntime] | Out-Null
[Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType=WindowsRuntime] | Out-Null
$async = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation' + [char]96 + '1' } | Select-Object -First 1
function Get-OcrResult($op,$type) {
  $task = $async.MakeGenericMethod($type).Invoke($null,@($op))
  $task.GetAwaiter().GetResult()
}
$stream = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
$inputBytes = [Convert]::FromBase64String([Console]::In.ReadToEnd())
$writer = [Windows.Storage.Streams.DataWriter]::new($stream.GetOutputStreamAt(0))
$writer.WriteBytes($inputBytes)
Get-OcrResult $writer.StoreAsync() ([uint32]) | Out-Null
$stream.Seek(0)
$decoder = Get-OcrResult ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
if ($decoder.PixelWidth * $decoder.PixelHeight -gt 24000000) {throw 'Image too large'}
# Give small text more pixels, while staying within the local OCR engine limit.
$largest = [Math]::Max($decoder.PixelWidth, $decoder.PixelHeight)
$limit = [Windows.Media.Ocr.OcrEngine]::MaxImageDimension
$ratio = [Math]::Min($limit / $largest, [Math]::Max(1.0, [Math]::Min(3.0, 2400.0 / $largest)))
$transform = [Windows.Graphics.Imaging.BitmapTransform]::new()
$transform.ScaledWidth = [Math]::Max(1, [int]($decoder.PixelWidth * $ratio))
$transform.ScaledHeight = [Math]::Max(1, [int]($decoder.PixelHeight * $ratio))
$transform.InterpolationMode = [Windows.Graphics.Imaging.BitmapInterpolationMode]::Cubic
$operation = $decoder.GetSoftwareBitmapAsync(
  [Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8,
  [Windows.Graphics.Imaging.BitmapAlphaMode]::Ignore,
  $transform,
  [Windows.Graphics.Imaging.ExifOrientationMode]::RespectExifOrientation,
  [Windows.Graphics.Imaging.ColorManagementMode]::DoNotColorManage
)
$bitmap = Get-OcrResult $operation ([Windows.Graphics.Imaging.SoftwareBitmap])
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
$result = Get-OcrResult $engine.RecognizeAsync($bitmap) ([Windows.Media.Ocr.OcrResult])
$result.Lines | ForEach-Object { $_.Text -replace '(?<=[\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])','' }
