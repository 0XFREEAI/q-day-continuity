# Disposable drill only. No formatting, overwrites or mounted production keys.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet('prepare','verify')][string]$Mode,
    [Parameter(Mandatory)][ValidatePattern('^[A-Za-z]$')][string]$MediaDrive,
    [Parameter(Mandatory)][guid]$Drill
)
$ErrorActionPreference = 'Stop'
$media = Get-Volume -DriveLetter $MediaDrive
if ($media.DriveType -ne 'Removable') { throw 'A removable volume is required' }
$base = [IO.Path]::GetFullPath($env:LOCALAPPDATA)
if ($base -notmatch '^[a-zA-Z]:\\') { throw 'Local station required' }
$station = Get-Volume -DriveLetter $base[0]
if ($station.DriveType -ne 'Fixed') { throw 'Station must use a fixed volume' }
$disk = Get-Partition -DriveLetter $MediaDrive
if ($disk.DiskNumber -eq (Get-Partition -DriveLetter $base[0]).DiskNumber) { throw 'Separate disk required' }
$name = "QdayFixture-$Drill"
$localDir = Join-Path $base $name
$mediaDir = Join-Path ("{0}:\" -f $MediaDrive) $name
$beforeLocal = $env:QDAY_DRILL_DIR
$beforeBackup = $env:QDAY_BACKUP_DIR
try {
    $env:QDAY_DRILL_DIR = $localDir
    $env:QDAY_BACKUP_DIR = $mediaDir
    if ($Mode -eq 'prepare') {
        if ((Test-Path -LiteralPath $localDir) -or (Test-Path -LiteralPath $mediaDir)) { throw 'Use a fresh drill ID' }
        New-Item -ItemType Directory -Path $localDir,$mediaDir | Out-Null
    }
    foreach ($folder in @($localDir,$mediaDir)) {
        $item = Get-Item -LiteralPath $folder -Force
        if (!$item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Unexpected directory' }
        foreach ($entry in Get-ChildItem -LiteralPath $folder -Force) {
            if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Links prohibited' }
        }
    }
    $proof = Join-Path $localDir 'media.sha256'
    $blob = Join-Path $mediaDir 'test-only.aes'
    if ($Mode -eq 'verify') {
        if ((Get-FileHash -LiteralPath $blob).Hash -cne (Get-Content -LiteralPath $proof -Raw).Trim()) { throw 'Backup mismatch' }
    }
    $timer = [Diagnostics.Stopwatch]::StartNew()
    node (Join-Path $PSScriptRoot '..\validator\restore.mjs') $Mode
    if ($LASTEXITCODE -ne 0) { throw 'Fixture operation failed' }
    if ($Mode -eq 'prepare') {
        (Get-FileHash -LiteralPath $blob).Hash | Out-File -FilePath $proof -Encoding ascii -NoClobber
    }
    [pscustomobject]@{Drill=$Drill; Action=$Mode; DurationMs=$timer.ElapsedMilliseconds; UTC=[DateTime]::UtcNow.ToString('o')}
} finally {
    $env:QDAY_DRILL_DIR = $beforeLocal
    $env:QDAY_BACKUP_DIR = $beforeBackup
}
