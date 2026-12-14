param(
  [Parameter(Mandatory = $true)][string]$BackupFile,
  [string]$Container = "playchain-postgres",
  [string]$DbUser = "playchain",
  [string]$DbName = "playchain_dev"
)

if (-not (Test-Path $BackupFile)) {
  throw "Backup file not found: $BackupFile"
}

$tmp = "/tmp/playchain_restore.dump"
docker cp $BackupFile "${Container}:${tmp}"
if ($LASTEXITCODE -ne 0) { throw "docker cp failed" }
docker exec $Container pg_restore -U $DbUser -d $DbName --clean --if-exists $tmp
$code = $LASTEXITCODE
docker exec $Container rm -f $tmp
if ($code -ne 0) { throw "pg_restore failed" }

Write-Output "Restored $BackupFile into $DbName"
