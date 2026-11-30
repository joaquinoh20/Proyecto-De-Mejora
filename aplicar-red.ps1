# Ejecutar dentro de la carpeta del proyecto (la que contiene artisan), despues de extraer el parche encima.
if (-not (Test-Path artisan)) { Write-Host "Esta no es la carpeta del proyecto (no hay 'artisan')."; exit 1 }
$env:Path += ";C:\xampp\php"
php artisan optimize:clear
npm run build
Write-Host "Listo. Reinicia 'php artisan serve --host=0.0.0.0 --port=8000', recarga con Ctrl+F5 y entra a Estaciones."
