@echo off
chcp 65001 >nul
title 我的地下城 - 发布/同步到网站
cd /d "%~dp0"
echo ============================================
echo   我的地下城 - 同步本地文件到线上网站
echo   https://micai7757734527.github.io/my-dungeon/
echo ============================================
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy-mydungeon.ps1" %*
echo.
pause
