@echo off
rem Atentie: fisierul trebuie sa ramana fara diacritice (cmd nu le citeste corect).
cd /d "%~dp0"
set "PATH=%ProgramFiles%\nodejs;%PATH%"

where node >nul 2>nul
if errorlevel 1 goto nonode

if not exist node_modules (
  echo Se instaleaza componentele necesare...
  call npm install --no-fund --no-audit
)

netstat -ano | findstr /r /c:":3000 .*LISTENING" >nul
if not errorlevel 1 (
  echo Serverul ruleaza deja. Se deschide jocul in browser.
  start "" http://localhost:3000
  pause
  exit /b
)

start "" http://localhost:3000
node server.js
pause
exit /b

:nonode
echo Node.js nu este instalat. Descarca-l de la https://nodejs.org (versiunea LTS).
pause
exit /b 1
