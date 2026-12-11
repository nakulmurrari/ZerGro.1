from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware

from src.integration.engine_service import EngineService


app = FastAPI(
    title="ZerGro Intelligence Engine",
    description="ML and multi-agent inventory optimization API",
    version="1.2.0"
)


app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173"
    ],
    allow_methods=["GET", "POST", "PUT"],
    allow_headers=["*"]
)


engine = EngineService()


@app.get("/")
def root():

    return {
        "application": "ZerGro Intelligence Engine",
        "status": "running",
        "mode": "simulation",
        "version": "1.2.0"
    }


@app.get("/api/engine/health")
def health():

    return engine.get_health()


@app.get("/api/engine/inventory")
def get_inventory():

    return engine.get_inventory()


@app.post("/api/engine/predict")
def predict(
    temperature: float = Query(
        default=32.0,
        ge=-10,
        le=60
    )
):

    return engine.generate_predictions(
        temperature=temperature
    )


@app.get("/api/engine/forecasts")
def forecasts():

    return engine.get_forecasts()


@app.get("/api/engine/freshness")
def freshness():

    return engine.get_freshness()


@app.get("/api/engine/risks")
def risks():

    return engine.get_risks()


@app.get("/api/engine/replenishment")
def replenishment():

    return engine.get_replenishment()


@app.get("/api/engine/markdown")
def markdown():

    return engine.get_markdown()


@app.get("/api/engine/transfers")
def transfers():

    return engine.get_transfers()


@app.post("/api/engine/optimize")
def optimize():

    return engine.optimize()


@app.get("/api/engine/recommendations")
def recommendations():

    return engine.get_recommendations()