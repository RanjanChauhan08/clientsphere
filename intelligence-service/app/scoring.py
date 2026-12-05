"""
Configurable, explainable lead scoring (Assessment 05 / 06).

The scoring model is intentionally simple and rule-based rather than a
black-box model: every point awarded is traceable to a named factor, which
is what "configurable lead scoring with explainable factors" in the brief
calls for. Weights live in SCORING_CONFIG so they can be tuned without
touching the scoring function itself.
"""
from __future__ import annotations

from typing import Optional
from pydantic import BaseModel

CONSUMER_EMAIL_DOMAINS = {"gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "icloud.com"}

SOURCE_WEIGHTS = {
    "referral": 30,
    "webinar": 25,
    "webhook_lead_capture": 20,
    "organic": 15,
    "paid_ad": 10,
    "csv_import": 5,
    "cold_outreach": 5,
}

SCORING_CONFIG = {
    "has_email": 20,
    "has_phone": 10,
    "has_company": 15,
    "business_email_domain": 10,
    "source_weights": SOURCE_WEIGHTS,
    "default_source_weight": 0,
    "max_score": 100,
}


class LeadScoreInput(BaseModel):
    email: Optional[str] = None
    phone: Optional[str] = None
    company_name: Optional[str] = None
    source: Optional[str] = None


class LeadScoreResult(BaseModel):
    score: float
    factors: dict


def score_lead(lead: LeadScoreInput, config: dict = SCORING_CONFIG) -> LeadScoreResult:
    factors: dict = {}
    total = 0.0

    if lead.email:
        total += config["has_email"]
        factors["has_email"] = config["has_email"]
        domain = lead.email.split("@")[-1].lower() if "@" in lead.email else ""
        if domain and domain not in CONSUMER_EMAIL_DOMAINS:
            total += config["business_email_domain"]
            factors["business_email_domain"] = config["business_email_domain"]
    else:
        factors["has_email"] = 0

    if lead.phone:
        total += config["has_phone"]
        factors["has_phone"] = config["has_phone"]

    if lead.company_name:
        total += config["has_company"]
        factors["has_company"] = config["has_company"]

    source_key = (lead.source or "").lower()
    weight = config["source_weights"].get(source_key, config["default_source_weight"])
    if weight:
        total += weight
        factors["source_weight"] = {"source": source_key or "unknown", "points": weight}

    capped = min(total, config["max_score"])
    if capped != total:
        factors["capped_from"] = total

    return LeadScoreResult(score=capped, factors=factors)
