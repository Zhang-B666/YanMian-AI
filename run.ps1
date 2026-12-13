param([switch]$NoBrowser,[switch]$Stop,[switch]$Demo)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$env:NEXT_TELEMETRY_DISABLED = '1'
$env:PYTHONUTF8 = '1'
$dir = Join-Path $PSScriptRoot 'output'
New-Item -ItemType Directory -Path $dir -Force | Out-Null
$web = 'http://127.0.0.1:3000'
$api = 'http://127.0.0.1:8000'

function Test-YanService([string]$Address) {
    try { return (Invoke-RestMethod -Uri "$Address/api/health" -TimeoutSec 2).service -eq 'yanmian' }
    catch { return $false }
}
function Wait-YanService($Process,[string]$Address) {
    for ($i=0;$i -lt 45;$i++) {
        if ($Process.HasExited) { break }
        if (Test-YanService $Address) { return }
        Start-Sleep -Milliseconds 400
    }
    throw "Service unavailable at $Address. Check the logs in output."
}
function Save-YanProcess($Process,[string]$Name) {
    "$($Process.Id) $($Process.StartTime.ToFileTimeUtc())" | Set-Content "$dir\$Name.pid" -Encoding ascii
}
if ($Stop) {
    foreach ($name in 'demo','web','server') {
        $path = "$dir\$name.pid"
        if (Test-Path -LiteralPath $path) {
            $fields = (Get-Content -LiteralPath $path -Raw).Trim().Split(' ')
            $process = Get-Process -Id ([int]$fields[0]) -ErrorAction SilentlyContinue
            if ($process -and $process.StartTime.ToFileTimeUtc() -eq [long]$fields[1]) {
                $children = Get-CimInstance Win32_Process -Filter "ParentProcessId = $($process.Id)"
                foreach ($child in $children) {
                    if ($child.CommandLine -like '*uvicorn app.main:app*') {
                        Stop-Process -Id $child.ProcessId -ErrorAction SilentlyContinue
                    }
                }
                Stop-Process -Id $process.Id -ErrorAction SilentlyContinue
            }
        }
    }
    exit 0
}

$python = "$PSScriptRoot\.venv\Scripts\python.exe"
if (!(Test-Path -LiteralPath $python)) {
    py -3.12 -m venv .venv
    if ($LASTEXITCODE) { throw 'Install Python 3.12 before running setup.' }
}
if (!(Test-Path -LiteralPath '.venv\Lib\site-packages\defusedxml') -or !(Test-Path -LiteralPath '.venv\Lib\site-packages\sherpa_onnx')) {
    & $python -m pip install -r backend/requirements-lock.txt
    if ($LASTEXITCODE) { throw 'Python package installation failed.' }
}
if (!(Test-Path -LiteralPath 'frontend\node_modules\next')) {
    npm.cmd --prefix frontend ci
    if ($LASTEXITCODE) { throw 'Node package installation failed.' }
}
if (!$Demo -and !(Test-Path -LiteralPath 'frontend\.next\BUILD_ID')) {
    npm.cmd --prefix frontend run build
    if ($LASTEXITCODE) { throw 'Web build failed.' }
}
if (!(Test-YanService $api)) {
    $server = Start-Process -FilePath $python -ArgumentList '-m','uvicorn','app.main:app','--host','127.0.0.1','--port','8000','--no-access-log' -WorkingDirectory "$PSScriptRoot\backend" -WindowStyle Hidden -RedirectStandardOutput "$dir\server.log" -RedirectStandardError "$dir\servererr.log" -PassThru
    Save-YanProcess $server 'server'
    Wait-YanService $server $api
}
if ($Demo) {
    $web = 'http://127.0.0.1:3001'
    if (!(Test-Path -LiteralPath 'frontend/preview/.next/BUILD_ID')) {
        npm.cmd --prefix frontend run build:demo
        if ($LASTEXITCODE) { throw 'Demo build failed.' }
    }
    if (!(Test-YanService $web)) {
        $preview = Start-Process -FilePath (Get-Command node.exe).Source -ArgumentList 'node_modules/next/dist/bin/next','start','preview','--hostname','127.0.0.1','--port','3001' -WorkingDirectory "$PSScriptRoot/frontend" -WindowStyle Hidden -RedirectStandardOutput "$dir/demo.log" -RedirectStandardError "$dir/demoerr.log" -PassThru
        Save-YanProcess $preview 'demo'
        Wait-YanService $preview $web
    }
} elseif (!(Test-YanService $web)) {
    $frontend = Start-Process -FilePath (Get-Command node.exe).Source -ArgumentList 'node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3000' -WorkingDirectory "$PSScriptRoot\frontend" -WindowStyle Hidden -RedirectStandardOutput "$dir\web.log" -RedirectStandardError "$dir\weberr.log" -PassThru
    Save-YanProcess $frontend 'web'
    Wait-YanService $frontend $web
}
Write-Output "YanMian AI is ready at $web"
if (!$NoBrowser) { [Diagnostics.Process]::Start($web) | Out-Null }
