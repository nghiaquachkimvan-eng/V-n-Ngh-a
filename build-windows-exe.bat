@echo off
setlocal
chcp 65001 >nul
title MPMS - Dong goi ung dung Desktop Windows (.exe)

echo ============================================================
echo   MULTI-PROJECT MANAGEMENT SYSTEM - DONG GOI WINDOWS (.EXE)
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [LOI] Chua tim thay Node.js tren may tinh.
  echo Vui long cai dat Node.js 20 LTS tro len tai https://nodejs.org roi chay lai tep nay.
  pause
  exit /b 1
)

echo [1/3] Dang cai dat thu vien ung dung...
call npm install --legacy-peer-deps
if errorlevel 1 (
  echo [LOI] Cai dat thu vien that bai.
  pause
  exit /b 1
)

echo.
echo [2/3] Dang cai dat Electron va Electron Builder...
call npm install --no-save --legacy-peer-deps electron electron-builder
if errorlevel 1 (
  echo [LOI] Khong the tai Electron / Electron Builder. Kiem tra ket noi mang.
  pause
  exit /b 1
)

echo.
echo [3/3] Dang bien dich giao dien va dong goi file cai dat .exe...
call npm run electron:build:win
if errorlevel 1 (
  echo [LOI] Qua trinh dong goi .exe that bai.
  pause
  exit /b 1
)

echo.
echo ============================================================
echo   HOAN TAT! Tep .exe da duoc tao trong thu muc release\
echo   - MPMS-Setup-1.0.0-x64.exe (Trinh cai dat Windows)
echo   - MPMS-Portable-1.0.0-x64.exe (Ban chay ngay)
echo ============================================================
if exist release explorer release
pause
