# Ejecutar dentro de la carpeta del proyecto (la que contiene artisan), despues de extraer el parche encima.
if (-not (Test-Path artisan)) { Write-Host "Esta no es la carpeta del proyecto (no hay 'artisan')."; exit 1 }
Remove-Item "agent\simulador_flota.py" -ErrorAction SilentlyContinue
$env:Path += ";C:\xampp\php"
php artisan optimize:clear
npm run build
Write-Host ""
Write-Host "Listo. Reinicia 'php artisan serve --host=0.0.0.0 --port=8000' y recarga con Ctrl+F5."
Write-Host "Luego copia agent\agent.py a la carpeta del agente de cada PC (reemplaza el agent.py viejo) y vuelve a abrir iniciar.bat."
