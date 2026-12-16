@echo off
set REPO=https://github.com/Cat1ko/ProfileCustomize.git
where git >nul 2>&1 || goto need
where node >nul 2>&1 || goto need
where pnpm >nul 2>&1 || call npm install -g pnpm
cd /d "%USERPROFILE%"
if not exist Vencord git clone https://github.com/Vendicated/Vencord.git || goto fail
cd Vencord
if not exist src\userplugins mkdir src\userplugins
if not exist src\userplugins\ProfileCustomize git clone %REPO% src\userplugins\ProfileCustomize || goto fail
call pnpm install || goto fail
call pnpm build || goto fail
call pnpm inject || goto fail
echo Done! Restart Discord and enable the plugin.
pause
exit /b
:need
echo Install Git (git-scm.com) and Node.js LTS (nodejs.org), then run this file again.
pause
exit /b
:fail
echo Something went wrong. Send a screenshot of this window to the author.
pause
