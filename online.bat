@echo off
rem Atentie: fisierul trebuie sa ramana fara diacritice (cmd nu le citeste corect).
cd /d "%~dp0"
set "PATH=%ProgramFiles%\nodejs;%ProgramFiles(x86)%\cloudflared;%ProgramFiles%\cloudflared;%PATH%"

where node >nul 2>nul
if errorlevel 1 goto nonode
where cloudflared >nul 2>nul
if errorlevel 1 goto nocf

if not exist node_modules call npm install --no-fund --no-audit

netstat -ano | findstr /r /c:":3000 .*LISTENING" >nul
if errorlevel 1 (
  start "Hexterra - server" cmd /k node server.js
  timeout /t 2 >nul
) else (
  echo Serverul ruleaza deja pe portul 3000.
)

echo.
echo  ===================================================================
echo   Peste cateva secunde apare mai jos un link de forma
echo       https://ceva-ceva.trycloudflare.com
echo   Deschide-l tu si trimite-l prietenilor.
echo   NU inchide aceasta fereastra cat timp jucati.
echo  ===================================================================
echo.
cloudflared tunnel --url http://localhost:3000
pause
exit /b

:nonode
echo Node.js nu este instalat. Descarca-l de la https://nodejs.org (versiunea LTS).
pause
exit /b 1

:nocf
echo Lipseste cloudflared. Instaleaza-l o singura data cu comanda:
echo     winget install -e --id Cloudflare.cloudflared
echo apoi ruleaza din nou acest fisier.
pause
exit /b 1
