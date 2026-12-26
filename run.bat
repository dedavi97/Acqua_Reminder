@echo off
cd /d "%~dp0"
title Acqua_Reminder
echo Anteprima di Acqua_Reminder: http://localhost:8440
echo Per fermarla chiudi questa finestra.
start "" http://localhost:8440
python strumenti\anteprima.py 8440
pause
