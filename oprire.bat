@echo off
rem Opreste serverul jocului si tunelul cloudflared. Fara diacritice (cmd nu le citeste corect).
echo Se opresc serverul Hexterra si tunelul de internet...
powershell -NoProfile -Command "$p = Get-CimInstance Win32_Process | Where-Object { ($_.Name -eq 'node.exe' -and $_.CommandLine -like '*server.js*') -or ($_.Name -eq 'cloudflared.exe' -and $_.CommandLine -like '*localhost:3000*') }; if (-not $p) { Write-Host 'Nu ruleaza nimic. Totul e deja oprit.' } else { $p | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; Write-Host ('Oprit: ' + $_.Name) } }"
echo.
echo Gata. Poti inchide aceasta fereastra.
pause
