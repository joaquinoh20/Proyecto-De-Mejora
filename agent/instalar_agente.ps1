# AlfaVia - instalador del agente en segundo plano (sin ventana, sin permisos de administrador)
$ErrorActionPreference = 'Stop'
$origen  = Split-Path -Parent $MyInvocation.MyCommand.Path
$destino = Join-Path $env:LOCALAPPDATA 'AlfaVia\Agente'
$tarea   = 'AlfaVia Agente'

Write-Host 'Buscando Python...'
$py = $null
try { $py = (& py -3 -c "import sys;print(sys.executable)" 2>$null | Select-Object -First 1) } catch {}
if (-not $py) { try { $py = (& python -c "import sys;print(sys.executable)" 2>$null | Select-Object -First 1) } catch {} }
if (-not $py -or -not (Test-Path $py)) { Write-Host 'No se encontro Python. Instala Python 3.10+ marcando Add python.exe to PATH.' -ForegroundColor Red; exit 1 }
$pyw = Join-Path (Split-Path $py) 'pythonw.exe'
if (-not (Test-Path $pyw)) { $pyw = $py }

Write-Host 'Instalando librerias...'
& $py -m pip install --quiet -r (Join-Path $origen 'requirements.txt')

# detener agente anterior (tarea o proceso suelto)
try { Stop-ScheduledTask -TaskName $tarea -ErrorAction SilentlyContinue } catch {}
Get-CimInstance Win32_Process -Filter "Name='python.exe' OR Name='pythonw.exe'" |
  Where-Object { $_.CommandLine -like '*agent.py*' } |
  ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force } catch {} }
Start-Sleep -Seconds 1

New-Item -ItemType Directory -Force -Path $destino | Out-Null
foreach ($f in 'agent.py','config.json','requirements.txt') { Copy-Item (Join-Path $origen $f) $destino -Force }
$log = Join-Path $destino 'agent.log'
if (Test-Path $log) { Remove-Item $log -Force }

$accion = New-ScheduledTaskAction -Execute $pyw -Argument ('"{0}" --config "{1}"' -f (Join-Path $destino 'agent.py'), (Join-Path $destino 'config.json')) -WorkingDirectory $destino
$disp   = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$ajust  = New-ScheduledTaskSettingsSet -Hidden -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit (New-TimeSpan -Seconds 0) -MultipleInstances IgnoreNew
$princ  = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $tarea -Action $accion -Trigger $disp -Settings $ajust -Principal $princ -Force | Out-Null
Start-ScheduledTask -TaskName $tarea

Write-Host 'Esperando conexion con el servidor...'
$ok = $false
for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Seconds 1
  if ((Test-Path $log) -and (Select-String -Path $log -Pattern 'Conectado con el servidor' -Quiet)) { $ok = $true; break }
}
if ($ok) {
  Write-Host 'LISTO: el agente corre en segundo plano y se inicia solo al encender la PC.' -ForegroundColor Green
  Write-Host 'Ya puedes cerrar esta ventana. Registro: ' $log
} else {
  Write-Host 'El agente se instalo pero aun no confirma conexion. Revisa el servidor/IP y el archivo:' $log -ForegroundColor Yellow
}
