$ErrorActionPreference = 'Stop'

Write-Host "=========================================" -ForegroundColor Cyan
Write-Host " Stopping SNAP_HIRE Infrastructure" -ForegroundColor Cyan
Write-Host "=========================================" -ForegroundColor Cyan

docker compose -f docker-compose.dev.yml stop

Write-Host "`nInfrastructure stopped successfully." -ForegroundColor Green
Write-Host "Note: Data volumes are preserved. To clean all data, run .\scripts\clean-infrastructure.ps1" -ForegroundColor Yellow
