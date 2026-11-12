param([switch]$NoBrowser, [switch]$CheckOnly)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
Set-Location -LiteralPath $root
$php = Join-Path $PSScriptRoot 'php\php.exe'
$ini = Join-Path $PSScriptRoot 'php\php.ini'
try {
    if (!(Test-Path -LiteralPath $php)) { throw 'Bundled PHP is missing: tools\php\php.exe' }
    & $php -c $ini (Join-Path $PSScriptRoot 'local-init.php')
    if ($LASTEXITCODE -ne 0) { throw 'Local database setup failed.' }
    if ($CheckOnly) { Write-Host 'PHP and local database are ready.'; exit 0 }
    $port = 8080
    while ($port -lt 8180) {
        $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $port)
        try { $listener.Start(); $listener.Stop(); break } catch { $listener.Stop(); $port++ }
    }
    if ($port -ge 8180) { throw 'No free local port (8080-8179).' }
    $url = "http://127.0.0.1:$port/"
    $serverArgs = @('-c', ('"' + $ini + '"'), '-S', "127.0.0.1:$port", '-t', ('"' + $root + '"'), ('"' + (Join-Path $PSScriptRoot 'local-router.php') + '"'))
    $server = Start-Process -FilePath $php -ArgumentList $serverArgs -WorkingDirectory $root -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $root 'data\local-server.log') -RedirectStandardError (Join-Path $root 'data\local-server-error.log')
    try {
        $ready = $false
        for ($i = 0; $i -lt 40; $i++) {
            if ($server.HasExited) { throw 'Server stopped. See data\local-server-error.log' }
            try { $response = Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 2; if ($response.StatusCode -eq 200) { $ready = $true; break } } catch { Start-Sleep -Milliseconds 200 }
        }
        if (!$ready) { throw 'Server did not become ready. See data\local-server-error.log' }
        Write-Host "`nWAKKU HOME is running: $url" -ForegroundColor Cyan
        Write-Host "Administrator: ${url}admin/"
        if (Test-Path 'data\local-admin.txt') { Write-Host (Get-Content 'data\local-admin.txt' -Raw) }
        Write-Host 'Press Enter to stop. Keep this window open while using the site.'
        if (!$NoBrowser) { Start-Process $url }
        Read-Host | Out-Null
    } finally {
        if (!$server.HasExited) { Stop-Process -Id $server.Id }
    }
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
