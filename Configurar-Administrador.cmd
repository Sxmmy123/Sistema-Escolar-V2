@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Instala Node.js 22 o posterior para continuar.
  pause
  exit /b 1
)
if not exist "functions\node_modules\firebase-admin\package.json" (
  call npm.cmd ci --prefix functions --ignore-scripts --no-audit --no-fund
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
node scripts\reiniciar-accesos.mjs --interactivo
set "resultado=%errorlevel%"
pause
exit /b %resultado%
