from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from .scoring import LeadScoreInput, LeadScoreResult, score_lead
from .normalization import normalize_csv
from . import analytics

app = FastAPI(title="ClientSphere Intelligence Service", version="1.0.0")


@app.get("/healthz")
def healthz():
    return {"status": "ok"}


@app.get("/readyz")
def readyz():
    try:
        analytics.fetch_all("SELECT 1")
        return {"status": "ready"}
    except Exception as exc:  # pragma: no cover - exercised via integration/docker only
        return JSONResponse(status_code=503, content={"status": "not_ready", "error": str(exc)})


@app.post("/leads/score", response_model=LeadScoreResult)
def score_lead_endpoint(payload: LeadScoreInput):
    return score_lead(payload)


class ImportNormalizeRequest(BaseModel):
    csv: str


@app.post("/leads/import/normalize")
def import_normalize(payload: ImportNormalizeRequest):
    if not payload.csv or not payload.csv.strip():
        raise HTTPException(status_code=400, detail="csv field must not be empty")
    return normalize_csv(payload.csv)


@app.get("/analytics/pipeline-conversion")
def pipeline_conversion(org_id: str):
    return analytics.pipeline_conversion(org_id)


@app.get("/analytics/sales-velocity")
def sales_velocity(org_id: str, avg_sales_cycle_days: int = 30):
    return analytics.sales_velocity(org_id, avg_sales_cycle_days)


@app.get("/analytics/forecast")
def forecast_endpoint(org_id: str):
    return analytics.forecast(org_id)


@app.get("/analytics/lead-priority")
def lead_priority(org_id: str, limit: int = 20):
    return analytics.lead_priority(org_id, limit)
