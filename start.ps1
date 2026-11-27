# Run Focus Guard (backend + frontend in separate windows)
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "cd '$root\server'; .\venv311\Scripts\python run.py"
)

Start-Sleep -Seconds 2

Start-Process powershell -ArgumentList @(
    "-NoExit",
    "-Command",
    "cd '$root\client'; npm run electron:dev"
)

Write-Host "Focus Guard starting: server on :8765, Electron UI shortly..."