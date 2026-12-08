param([Parameter(Mandatory = $true)][string]$Root, [Parameter(Mandatory = $true)][string]$Out)
# Writes "<sha256>  <relative path>  <bytes>" for every file under $Root, sorted by path.
$rootFull = (Resolve-Path -LiteralPath $Root).Path.TrimEnd('\')
$lines = Get-ChildItem -LiteralPath $rootFull -Recurse -File | Sort-Object FullName | ForEach-Object {
  $h = Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256
  $rel = $_.FullName.Substring($rootFull.Length + 1)
  "{0}  {1}  {2}" -f $h.Hash, $rel, $_.Length
}
$dir = Split-Path -Parent $Out
if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }
Set-Content -LiteralPath $Out -Value $lines -Encoding UTF8
Write-Output ("{0} files hashed -> {1}" -f $lines.Count, $Out)
