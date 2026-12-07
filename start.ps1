param([switch]$NoBrowser)

$ErrorActionPreference = 'Stop'
$url = 'http://127.0.0.1:8765'
$mutex = New-Object System.Threading.Mutex($false, 'Local\MijiaLabelStudio.Start')
$held = $false
try {
    try { $held = $mutex.WaitOne(60000) }
    catch [System.Threading.AbandonedMutexException] { $held = $true }
    if (-not $held) { throw '另一个启动窗口正在准备程序，请稍后重试。' }

    $running = $null
    try { $running = Invoke-RestMethod -Uri "$url/api/status" -TimeoutSec 2 } catch { }
    if ($running -and $running.model -ne 'MJBQDYJ1-WC') { throw '端口 8765 已被其他程序占用。' }

    if (-not [Environment]::Is64BitOperatingSystem) { throw '此便携版本需要 64 位 Windows 10 或更新系统。' }
    $archive = Join-Path $PSScriptRoot 'runtime-win64.zip'
    $hashFile = Join-Path $PSScriptRoot 'runtime-win64.sha256'
    $portable = Test-Path -LiteralPath $archive
    if ($portable -ne (Test-Path -LiteralPath $hashFile)) {
        throw '便携运行包不完整，请同时复制 runtime-win64.zip 和 runtime-win64.sha256。'
    }
    if ($portable) {
        $expectedHash = (Get-Content -LiteralPath $hashFile -Raw).Trim().ToLowerInvariant()
        if ($expectedHash -notmatch '^[a-f0-9]{64}$') { throw '运行包校验文件无效，请重新复制完整程序目录。' }
        $cacheKey = $expectedHash.Substring(0, 12)
    } else {
        $requirements = Join-Path $PSScriptRoot 'requirements.txt'
        $expectedHash = (Get-FileHash -LiteralPath $requirements -Algorithm SHA256).Hash.ToLowerInvariant()
        $cacheKey = 'source-py312-' + $expectedHash.Substring(0, 12)
    }
    # ponytail: one runtime version per local folder; remove unused versions manually if disk space matters.
    $appRoot = Join-Path $env:LOCALAPPDATA ('MijiaLabelStudio\' + $cacheKey)
    if ($running) {
        # Refresh this runtime's editor assets without interrupting the Bluetooth service.
        if (Test-Path -LiteralPath (Join-Path $appRoot 'static')) {
            Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'static') -Destination $appRoot -Recurse -Force
        }
        if (-not $NoBrowser) { Start-Process $url }
        exit 0
    }
    $runtime = Join-Path $appRoot '.runtime'
    $marker = Join-Path $runtime 'ready.sha256'
    $python = Join-Path $runtime 'python.exe'
    if (-not $portable) { $python = Join-Path $runtime 'Scripts\python.exe' }
    $ready = (Test-Path -LiteralPath $python) -and (Test-Path -LiteralPath $marker)
    if ($ready) { $ready = (Get-Content -LiteralPath $marker -Raw).Trim() -eq $expectedHash }
    if (-not $ready) {
        Write-Host '正在准备本机运行环境，首次启动可能需要一分钟……'
        if ($portable) {
            if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expectedHash) {
                throw '运行包校验失败，文件可能尚未复制完整。请重新复制后再试。'
            }
            New-Item -ItemType Directory -Force -Path $runtime | Out-Null
            Expand-Archive -LiteralPath $archive -DestinationPath $runtime -Force
        } else {
            # Select an installed 64-bit CPython 3.12; ignore Microsoft Store placeholder aliases.
            $basePython = $null
            $probe = 'import sys; assert sys.version_info[:2] == (3, 12) and sys.maxsize > 2**32; print(sys.executable)'
            foreach ($name in 'py.exe', 'python.exe') {
                $cmd = Get-Command $name -CommandType Application -ErrorAction SilentlyContinue
                if (-not $cmd) { continue }
                $argsForPython = @()
                if ($name -eq 'py.exe') { $argsForPython += '-3.12' }
                if ($name -eq 'python.exe' -and $cmd.Source -like '*\Microsoft\WindowsApps\python.exe') { continue }
                $candidate = & $cmd.Source @argsForPython -c $probe
                if ($LASTEXITCODE -eq 0 -and $candidate) { $basePython = $candidate; break }
            }
            if (-not $basePython) { throw '源码版需要 64 位 Python 3.12。请从 python.org 安装，勾选 Add python.exe to PATH，再双击启动。' }
            & $basePython -m venv $runtime
            if ($LASTEXITCODE -ne 0) { throw '创建本机 Python 虚拟环境失败。' }
            Write-Host '正在安装 requirements.txt 中的依赖，首次启动需要联网……'
            & $python -m pip install --disable-pip-version-check --only-binary=:all: -r $requirements
            if ($LASTEXITCODE -ne 0) { throw '安装依赖失败，请检查上述 pip 提示，修复后可重新启动。' }
        }
        Set-Content -LiteralPath $marker -Value $expectedHash -Encoding ASCII
    }

    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'server.py'), (Join-Path $PSScriptRoot 'protocol.py'), (Join-Path $PSScriptRoot 'static') -Destination $appRoot -Recurse -Force
    $logRoot = Join-Path $appRoot '.logs'
    New-Item -ItemType Directory -Force -Path $logRoot | Out-Null
    $errorLog = Join-Path $logRoot 'server-error.log'
    $server = Join-Path $appRoot 'server.py'
    $process = Start-Process -FilePath $python -ArgumentList @('-B', '-u', ('"' + $server + '"')) -WorkingDirectory $appRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logRoot 'server.log') -RedirectStandardError $errorLog -PassThru
    $process.Id | Set-Content -LiteralPath (Join-Path $logRoot 'server.pid')
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        Start-Sleep -Milliseconds 250
        try {
            $running = Invoke-RestMethod -Uri "$url/api/status" -TimeoutSec 1
            if ($running.model -eq 'MJBQDYJ1-WC') {
                if (-not $NoBrowser) { Start-Process $url }
                Write-Host "已启动：$url"
                exit 0
            }
        } catch { }
        if ($process.HasExited) { break }
    }
    Get-Content -LiteralPath $errorLog -Tail 20 -ErrorAction SilentlyContinue
    throw "启动失败，错误日志：$errorLog"
} catch {
    Write-Host ('启动失败：' + $_.Exception.Message) -ForegroundColor Red
    exit 1
} finally {
    if ($held) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
