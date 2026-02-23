from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api import market_data, analysis, persistence
from app.db import init_db

app = FastAPI(
    title="Elliott Wave Analyzer API",
    description="Technical analysis API based on Knox Ridley's methodology",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(market_data.router, prefix="/api/market", tags=["Market Data"])
app.include_router(analysis.router, prefix="/api/analysis", tags=["Analysis"])
app.include_router(persistence.router, prefix="/api/persist", tags=["Persistence"])


@app.on_event("startup")
async def startup():
    """Initialize the SQLite database on server start."""
    init_db()


@app.get("/")
async def root():
    return {"message": "Elliott Wave Analyzer API", "version": "1.0.0"}


@app.get("/health")
async def health_check():
    return {"status": "healthy"}
