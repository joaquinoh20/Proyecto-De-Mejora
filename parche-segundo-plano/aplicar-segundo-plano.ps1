# Ejecutar en la carpeta del proyecto (servidor): copia los archivos y limpia cache
$o = Split-Path -Parent $MyInvocation.MyCommand.Path
Copy-Item "$o\agent\*" ".\agent\" -Force
Copy-Item "$o\app\Http\Controllers\Api\EstacionController.php" ".\app\Http\Controllers\Api\" -Force
php artisan optimize:clear
Write-Host "Listo. Reinicia 'php artisan serve --host=0.0.0.0 --port=8000' y vuelve a descargar el agente desde Sincronizar equipo."
