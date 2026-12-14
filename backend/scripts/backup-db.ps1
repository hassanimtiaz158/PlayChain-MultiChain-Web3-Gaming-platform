param(
  [string]$Container = "playchain-postgres",
  [string]$DbUser = "playchain",
  [string]$DbName = "playchain_dev"
)

$stamp = Get-Date -Format "yyyyMMdd_HHmmss"
$dir = Join-Path $PSScriptRoot "..\backups"
$file = Join-Path $dir "playchain_$stamp.dump"
$tmp = "/tmp/playchain_backup.dump"
New-Item -ItemType Directory -Force -Path $dir | Out-Null

docker exec $Container pg_dump -U $DbUser -d $DbName -Fc -f $tmp
if ($LASTEXITCODE -ne 0) { throw "pg_dump failed" }
docker cp "${Container}:${tmp}" $file
if ($LASTEXITCODE -ne 0) { throw "docker cp failed" }
docker exec $Container rm -f $tmp

Write-Output "Backup written to $file"
