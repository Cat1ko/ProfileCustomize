@echo off
cd /d "%~dp0"
if not exist index.tsx echo index.tsx not found. Put this file next to index.tsx && goto end
if not exist ".git" git init
git remote get-url origin >nul 2>&1
if not errorlevel 1 goto commit
set /p NICK=Your GitHub username: 
set /p MAIL=Your GitHub email: 
git config user.name "%NICK%"
git config user.email "%MAIL%"
git remote add origin https://github.com/%NICK%/ProfileCustomize.git
powershell -NoProfile -Command "(Get-Content install.bat) -replace 'YOUR_NICK','%NICK%' | Set-Content install.bat"
:commit
git add .
git commit -m "update"
git branch -M main
git push -u origin main
:end
pause
