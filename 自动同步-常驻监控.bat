@echo off
chcp 65001 >nul
title 我的地下城 - 自动同步监控
cd /d "%~dp0"
echo ============================================
echo   我的地下城 - 自动同步监控（保持本窗口开启）
echo   检测到本地改动后约 20 秒内自动同步到网站
echo   https://micai7757734527.github.io/my-dungeon/
echo   按 Ctrl+C 或关闭窗口停止监控
echo ============================================
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy-mydungeon.ps1" -Watch %*
pause
