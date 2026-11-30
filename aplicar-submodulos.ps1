# Ejecutar desde la carpeta del proyecto (servidor)
$o = Split-Path -Parent $MyInvocation.MyCommand.Path
$p = (Get-Location).Path
if ($o -ne $p) {
  Get-ChildItem $o -Recurse -File | Where-Object { $_.Extension -ne '.ps1' } | ForEach-Object {
    $rel = $_.FullName.Substring($o.Length).TrimStart('\')
    $dest = Join-Path $p $rel
    New-Item -ItemType Directory -Force -Path (Split-Path $dest) | Out-Null
    Copy-Item $_.FullName $dest -Force
  }
}
npm.cmd run build
php artisan optimize:clear
Write-Host "Listo. Recarga el navegador con Ctrl+F5."
