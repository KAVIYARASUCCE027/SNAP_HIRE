$ErrorActionPreference = 'Stop'

Write-Host "=========================================" -ForegroundColor Red
Write-Host " CLEANING SNAP_HIRE INFRASTRUCTURE" -ForegroundColor Red
Write-Host "=========================================" -ForegroundColor Red

Write-Host "WARNING: This will destroy all development data in Redis and RabbitMQ." -ForegroundColor Yellow
$confirmation = Read-Host "Are you sure you want to proceed? (y/N)"

if ($confirmation -ne 'y' -and $confirmation -ne 'Y') {
    Write-Host "Operation cancelled." -ForegroundColor Cyan
    exit 0
}

Write-Host "`nRemoving containers and volumes..." -ForegroundColor Yellow
docker compose -f docker-compose.dev.yml down -v

Write-Host "`nCleanup complete." -ForegroundColor Green
