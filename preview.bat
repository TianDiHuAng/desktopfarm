@echo off
cd /d "%~dp0"

rem Open the game in the default browser (widget mode preview).
rem Keep this file ASCII-only.

echo.
echo  ========================================
echo   Desktop Farm - Browser Preview
echo  ========================================
echo.
echo  Opening the UI in your default browser...
echo  This is the compact widget size, same as on your desktop.
echo  Click "More" inside the app to expand the full panel.
echo.
echo  Closing this window will NOT close the game.
echo.

start "" "%~dp0game\index.html"
