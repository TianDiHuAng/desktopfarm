@echo off
cd /d "%~dp0"

rem Start Electron with NO console window.
rem Approach: write a temporary VBS (ASCII only) that launches the exe hidden,
rem then run it with wscript. Avoids the long-lived black console window.
rem Keep this file ASCII-only.

if not exist "node_modules\electron\dist\electron.exe" (
  echo.
  echo  Electron not found. Run this once in this folder:  npm install
  echo.
  pause
  exit /b 1
)

set "VBS=%TEMP%\df_launch.vbs"
set "DIR=%~dp0"
set "EXE=%DIR%node_modules\electron\dist\electron.exe"

rem strip trailing backslash so the path join is clean
if "%DIR:~-1%"=="\" set "DIR=%DIR:~0,-1%"

> "%VBS%" echo Set sh = CreateObject("WScript.Shell")
>> "%VBS%" echo sh.CurrentDirectory = "%DIR%"
>> "%VBS%" echo sh.Run """%EXE%"" .", 0, False

wscript //nologo "%VBS%"
del "%VBS%" >nul 2>&1
exit
