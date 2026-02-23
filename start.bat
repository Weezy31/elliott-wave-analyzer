@echo off
echo ================================================
echo   Elliott Wave Analyzer - Starting...
echo ================================================

:: Check Python venv
if not exist "backend\venv" (
    echo Creating Python virtual environment...
    cd backend
    python -m venv venv
    call venv\Scripts\activate.bat
    pip install -r requirements.txt
    cd ..
) else (
    echo Python venv found.
)

:: Check node_modules
if not exist "frontend\node_modules" (
    echo Installing frontend dependencies...
    cd frontend
    npm install
    cd ..
) else (
    echo Node modules found.
)

:: Start backend
echo Starting backend on port 8000...
start "EWA Backend" cmd /k "cd backend && venv\Scripts\activate.bat && python -m uvicorn app.main:app --reload --port 8000"

:: Wait for backend to start
timeout /t 3 /nobreak > nul

:: Start frontend
echo Starting frontend on port 5173...
start "EWA Frontend" cmd /k "cd frontend && npm run dev"

:: Wait and open browser
timeout /t 5 /nobreak > nul
echo Opening browser...
start http://localhost:5173

echo ================================================
echo   App is running!
echo   Frontend: http://localhost:5173
echo   Backend:  http://localhost:8000
echo   API Docs: http://localhost:8000/docs
echo ================================================
