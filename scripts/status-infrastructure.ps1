$ErrorActionPreference = 'Continue'

Write-Host "=========================================" -ForegroundColor Cyan
Write-Host " SNAP_HIRE Infrastructure Status" -ForegroundColor Cyan
Write-Host "=========================================" -ForegroundColor Cyan

function Get-ContainerStatus {
    param([string]$ContainerName)
    $state = docker inspect --format '{{.State.Status}}' $ContainerName 2>$null
    if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($state)) {
        return "NOT RUNNING"
    }
    
    $health = docker inspect --format '{{.State.Health.Status}}' $ContainerName 2>$null
    if ($health -eq "healthy") {
        return "READY"
    } elseif ($health -eq "unhealthy") {
        return "UNHEALTHY"
    } else {
        return "RUNNING (health: $health)"
    }
}

$redisStatus = Get-ContainerStatus "snaphire-redis"
Write-Host "Redis:"
if ($redisStatus -eq "READY") { Write-Host "  Status: $redisStatus" -ForegroundColor Green }
elseif ($redisStatus -eq "NOT RUNNING") { Write-Host "  Status: $redisStatus" -ForegroundColor Gray }
else { Write-Host "  Status: $redisStatus" -ForegroundColor Yellow }

$rmqStatus = Get-ContainerStatus "snaphire-rabbitmq"
Write-Host "`nRabbitMQ:"
if ($rmqStatus -eq "READY") { Write-Host "  Status: $rmqStatus" -ForegroundColor Green }
elseif ($rmqStatus -eq "NOT RUNNING") { Write-Host "  Status: $rmqStatus" -ForegroundColor Gray }
else { Write-Host "  Status: $rmqStatus" -ForegroundColor Yellow }

Write-Host "`nRabbitMQ Management:"
if ($rmqStatus -eq "READY") { Write-Host "  Status: $rmqStatus" -ForegroundColor Green }
elseif ($rmqStatus -eq "NOT RUNNING") { Write-Host "  Status: $rmqStatus" -ForegroundColor Gray }
else { Write-Host "  Status: $rmqStatus" -ForegroundColor Yellow }

Write-Host "`n-----------------------------------------"
