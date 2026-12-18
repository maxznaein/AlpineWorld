@echo off
rem Usage: run_ue.cmd <script.py> <logname>   (pinned to P-cores, distance fields off for this run, 8 cores)
start "" /affinity FFFF /wait /b "C:\Users\Max\Epic Games\UE_5.9\Engine\Binaries\Win64\UnrealEditor-Cmd.exe" C:\AlpineWorld\Unreal\AlpineWorld.uproject -run=pythonscript -script=%1 -unattended -nosplash -corelimit=8 "-ini:Engine:[/Script/Engine.RendererSettings]:r.GenerateMeshDistanceFields=False" -abslog=C:\AlpineWorld\Unreal\Saved\Logs\%2.log
echo EXIT=%ERRORLEVEL%
