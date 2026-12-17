$ErrorActionPreference = 'Stop'
$projectRoot = $PSScriptRoot | Split-Path -Parent
$pidsDir = Join-Path $projectRoot ".pids"

Write-Host "=========================================" -ForegroundColor Cyan
Write-Host " SNAP_HIRE GRACEFUL SHUTDOWN" -ForegroundColor Cyan
Write-Host "=========================================" -ForegroundColor Cyan

if (-not (Test-Path $pidsDir)) {
    Write-Host "No .pids directory found. Assuming services are already stopped." -ForegroundColor Yellow
    exit 0
}

$files = Get-ChildItem -Path $pidsDir -Filter "*.pid"
$stoppedCount = 0

foreach ($file in $files) {
    $pidStr = Get-Content $file.FullName
    $serviceName = $file.BaseName
    
    if ([int]::TryParse($pidStr, [ref]$null)) {
        $process = Get-Process -Id $pidStr -ErrorAction SilentlyContinue
        if ($process) {
            Write-Host "Stopping $serviceName (PID: $pidStr)..." -ForegroundColor Yellow
            
            # Use Stop-Process to terminate cleanly
            Stop-Process -Id $pidStr -Force
            Write-Host "  -> Stopped." -ForegroundColor Green
            $stoppedCount++
        } else {
            Write-Host "Process for $serviceName (PID: $pidStr) is not running." -ForegroundColor DarkGray
        }
    }
    
    # Remove PID file
    Remove-Item -Path $file.FullName -Force
}

Write-Host "`n$stoppedCount services stopped successfully." -ForegroundColor Cyan
