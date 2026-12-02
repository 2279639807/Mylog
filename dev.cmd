@echo off
chcp 65001 >nul
echo 正在启动 welog 本地开发环境...
echo   api  -> http://127.0.0.1:8080
echo   web  -> http://127.0.0.1:5173
echo.
start "welog-api" cmd /k "cd /d %~dp0api && npm run dev"
timeout /t 2 >nul
start "welog-web" cmd /k "cd /d %~dp0web && npm run dev"
echo 两个窗口已打开，关闭窗口即停止对应服务。
