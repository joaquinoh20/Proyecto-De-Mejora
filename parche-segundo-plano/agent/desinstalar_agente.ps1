# AlfaVia - quita el agente de esta PC
$tarea = 'AlfaVia Agente'
try { Stop-ScheduledTask -TaskName $tarea -ErrorAction SilentlyContinue } catch {}
try { Unregister-ScheduledTask -TaskName $tarea -Confirm:$false -ErrorAction SilentlyContinue } catch {}
Get-CimInstance Win32_Process -Filter "Name='python.exe' OR Name='pythonw.exe'" |
  Where-Object { $_.CommandLine -like '*agent.py*' } |
  ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force } catch {} }
Remove-Item -Recurse -Force (Join-Path $env:LOCALAPPDATA 'AlfaVia\Agente') -ErrorAction SilentlyContinue
Write-Host 'Agente desinstalado.'
