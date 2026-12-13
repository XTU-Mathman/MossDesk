@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

if not exist "node_modules\electron\dist\electron.exe" (
  echo [MossDesk] 未检测到 Electron 运行时，请先运行 npm install。
  pause
  exit /b 1
)

if not exist "dist\index.html" (
  echo [MossDesk] 正在首次编译前端资源...
  call npm.cmd run build
)

start "" "node_modules\electron\dist\electron.exe" .
exit /b 0
