"""
Sales intelligence analytics (Assessment 06): pipeline conversion, sales
velocity, forecast, and lead-priority ranking. Every function documents its
formula and assumptions so the calculation is reproducible, as the brief
requires.
"""
from __future__ import annotations
from datetime import date
from .db import fetch_all


def pipeline_conversion(org_id: str) -> dict:
    """
    Conversion funnel: how many opportunities currently sit in (or have
    passed through) each stage, plus the win rate among *closed* deals.
    Assumption: "passed through" is approximated by current stage only
    (we do not replay stage-history here, since the schema records the
    current stage rather than a full transition log for every historical
    opportunity).
    """
    rows = fetch_all(
        """
        SELECT s.name AS stage, s.sort_order, count(o.id) AS opportunity_count,
               COALESCE(sum(o.amount), 0) AS total_amount
        FROM pipeline_stages s
        LEFT JOIN opportunities o ON o.stage_id = s.id AND o.org_id = %s
        JOIN pipelines p ON p.id = s.pipeline_id AND p.org_id = %s
        GROUP BY s.id ORDER BY s.sort_order
        """,
        (org_id, org_id),
    )
    closed = fetch_all(
        "SELECT status, count(*) AS c FROM opportunities WHERE org_id=%s AND status IN ('won','lost') GROUP BY status",
        (org_id,),
    )
    won = next((r["c"] for r in closed if r["status"] == "won"), 0)
    lost = next((r["c"] for r in closed if r["status"] == "lost"), 0)
    total_closed = won + lost
    win_rate = round((won / total_closed) * 100, 2) if total_closed else None
    return {"stages": rows, "won": won, "lost": lost, "win_rate_percent": win_rate}


def sales_velocity(org_id: str, avg_sales_cycle_days: int = 30) -> dict:
    """
    Sales velocity = (# open opportunities * win rate * average deal size) / sales cycle length (days).
    This is the standard SaaS "sales velocity" formula. `avg_sales_cycle_days`
    is accepted as a parameter because the schema does not yet track a
    closed-won's full stage-duration history; a documented assumption
    (default 30 days) is used until that history is available.
    """
    open_stats = fetch_all(
        "SELECT count(*) AS n, COALESCE(avg(amount),0) AS avg_amount FROM opportunities WHERE org_id=%s AND status='open'",
        (org_id,),
    )[0]
    conversion = pipeline_conversion(org_id)
    win_rate = (conversion["win_rate_percent"] or 0) / 100
    velocity = (float(open_stats["n"]) * win_rate * float(open_stats["avg_amount"])) / max(avg_sales_cycle_days, 1)
    return {
        "open_opportunity_count": open_stats["n"],
        "avg_deal_size": float(open_stats["avg_amount"]),
        "win_rate": win_rate,
        "assumed_sales_cycle_days": avg_sales_cycle_days,
        "velocity_per_day": round(velocity, 2),
    }


def forecast(org_id: str) -> dict:
    """
    Weighted pipeline forecast = sum(amount * stage.probability) for every
    OPEN opportunity, grouped by expected_close_date month. This is the
    standard "weighted pipeline" forecasting method — it assumes each
    stage's probability is a reasonable estimate of close likelihood.
    """
    rows = fetch_all(
        """
        SELECT to_char(date_trunc('month', o.expected_close_date), 'YYYY-MM') AS month,
               sum(o.amount * s.probability / 100.0) AS weighted_amount,
               sum(o.amount) AS raw_amount,
               count(*) AS opportunity_count
        FROM opportunities o JOIN pipeline_stages s ON s.id = o.stage_id
        WHERE o.org_id=%s AND o.status='open' AND o.expected_close_date IS NOT NULL
        GROUP BY 1 ORDER BY 1
        """,
        (org_id,),
    )
    return {"by_month": rows, "generated_on": date.today().isoformat()}


def lead_priority(org_id: str, limit: int = 20) -> dict:
    """Ranks open leads by score (highest first) — reuses the same score
    stored by the scoring endpoint, so ranking and scoring stay consistent."""
    rows = fetch_all(
        """
        SELECT id, first_name, last_name, email, company_name, score, score_factors
        FROM leads WHERE org_id=%s AND status NOT IN ('converted','disqualified')
        ORDER BY score DESC NULLS LAST, created_at ASC LIMIT %s
        """,
        (org_id, limit),
    )
    return {"leads": rows}
