@echo off
setlocal
cd /d "%~dp0"
echo Sistema Escolar V2 - Proyecto sistema-escolar-1415f
echo Se verificara la aplicacion, se publicaran las reglas de Firestore
echo y se configurara el acceso por correo. No se activara facturacion.
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)" 2>nul
if errorlevel 1 (
  echo Instala Node.js 22 o posterior para continuar.
  goto error
)
if not exist "functions\node_modules\firebase-admin\package.json" (
  call npm.cmd ci --prefix functions --ignore-scripts --no-audit --no-fund
  if errorlevel 1 goto error
)
if not exist "node_modules\firebase\package.json" (
  call npm.cmd ci --ignore-scripts --no-audit --no-fund
  if errorlevel 1 goto error
)
node scripts\configurar-firebase.mjs --herramientas
if errorlevel 1 (
  call npm.cmd install --prefix ".firebase\herramientas" --no-audit --no-fund --ignore-scripts firebase-tools@15.29.0
  if errorlevel 1 goto error
)
node scripts\configurar-firebase.mjs --configurar
if errorlevel 1 goto error
pause
exit /b 0
:error
echo No se completo la configuracion. No compartas contrasenas ni tokens.
pause
exit /b 1
