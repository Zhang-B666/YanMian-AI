$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
$data= [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd())) | ConvertFrom-Json
if ($data.english) {
  Add-Type -AssemblyName System.Speech
  $voice=New-Object System.Speech.Synthesis.SpeechSynthesizer
  $voice.SelectVoiceByHints([System.Speech.Synthesis.VoiceGender]::Male,[System.Speech.Synthesis.VoiceAge]::Adult,0,[Globalization.CultureInfo]'en-US')
  $stream=New-Object System.IO.MemoryStream
  $voice.SetOutputToWaveStream($stream)
  $voice.Speak($data.text)
  $voice.SetOutputToNull()
  $bytes=$stream.ToArray()
  $voice.Dispose()
} else {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null=[Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]
  $null=[Windows.Storage.Streams.DataReader, Windows.Foundation,ContentType=WindowsRuntime]
  $async=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation'+[char]96+'1' } | Select-Object -First 1
  function Get-VoiceResult($op,$type) {
    $task=$async.MakeGenericMethod($type).Invoke($null,@($op))
    $task.GetAwaiter().GetResult()
  }
  $synth=[Windows.Media.SpeechSynthesis.SpeechSynthesizer]::new()
  $voice=[Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object DisplayName -eq $data.name | Select-Object -First 1
  if($voice){ $synth.Voice=$voice }
  $synth.Options.AudioPitch=$data.pitch
  $synth.Options.SpeakingRate=$data.rate
  $stream=Get-VoiceResult $synth.SynthesizeTextToStreamAsync($data.text) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
  $reader=[Windows.Storage.Streams.DataReader]::new($stream)
  $null=Get-VoiceResult $reader.LoadAsync([uint32]$stream.Size) ([uint32])
  $bytes=[byte[]]::new($stream.Size)
  $reader.ReadBytes($bytes)
  $reader.Dispose()
  $synth.Dispose()
}
[Console]::OpenStandardOutput().Write($bytes,0,$bytes.Length)
