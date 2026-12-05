# Assessment 06 evidence: analytics formulas are reproducible against real data.
import os
import uuid
import psycopg2
import pytest
from app import analytics

DSN = os.environ.get("DATABASE_URL", "postgres://clientsphere:clientsphere_dev@localhost:5432/clientsphere_test")


@pytest.fixture()
def org_with_pipeline():
    conn = psycopg2.connect(DSN)
    conn.autocommit = True
    cur = conn.cursor()
    org_id = str(uuid.uuid4())
    pipeline_id = str(uuid.uuid4())
    stage_new = str(uuid.uuid4())
    stage_won = str(uuid.uuid4())
    stage_lost = str(uuid.uuid4())
    cur.execute("INSERT INTO organizations (id, name) VALUES (%s,%s)", (org_id, "Analytics Org"))
    cur.execute("INSERT INTO pipelines (id, org_id, name, is_default) VALUES (%s,%s,'P',true)", (pipeline_id, org_id))
    cur.execute("INSERT INTO pipeline_stages (id, pipeline_id, name, sort_order, probability, is_won, is_lost) VALUES (%s,%s,'New',1,10,false,false)", (stage_new, pipeline_id))
    cur.execute("INSERT INTO pipeline_stages (id, pipeline_id, name, sort_order, probability, is_won, is_lost) VALUES (%s,%s,'Won',2,100,true,false)", (stage_won, pipeline_id))
    cur.execute("INSERT INTO pipeline_stages (id, pipeline_id, name, sort_order, probability, is_won, is_lost) VALUES (%s,%s,'Lost',3,0,false,true)", (stage_lost, pipeline_id))
    cur.execute(
        "INSERT INTO opportunities (org_id, name, pipeline_id, stage_id, amount, status, expected_close_date) VALUES (%s,'D1',%s,%s,1000,'won','2026-01-15')",
        (org_id, pipeline_id, stage_won),
    )
    cur.execute(
        "INSERT INTO opportunities (org_id, name, pipeline_id, stage_id, amount, status) VALUES (%s,'D2',%s,%s,500,'lost')",
        (org_id, pipeline_id, stage_lost),
    )
    cur.execute(
        "INSERT INTO opportunities (org_id, name, pipeline_id, stage_id, amount, status, expected_close_date) VALUES (%s,'D3',%s,%s,2000,'open','2026-02-10')",
        (org_id, pipeline_id, stage_new),
    )
    cur.execute("INSERT INTO leads (org_id, first_name, email, status, score) VALUES (%s,'HighScore','hi@biz.com','new',90)", (org_id,))
    cur.execute("INSERT INTO leads (org_id, first_name, email, status, score) VALUES (%s,'LowScore','lo@biz.com','new',10)", (org_id,))
    cur.close()
    conn.close()
    yield org_id


def test_pipeline_conversion_win_rate(org_with_pipeline):
    result = analytics.pipeline_conversion(org_with_pipeline)
    assert result["won"] == 1
    assert result["lost"] == 1
    assert result["win_rate_percent"] == 50.0


def test_forecast_weights_amount_by_stage_probability(org_with_pipeline):
    result = analytics.forecast(org_with_pipeline)
    feb = next(r for r in result["by_month"] if r["month"] == "2026-02")
    # Stage "New" has probability 10 -> weighted = 2000 * 0.10 = 200
    assert float(feb["weighted_amount"]) == 200.0
    assert float(feb["raw_amount"]) == 2000.0


def test_lead_priority_orders_by_score_desc(org_with_pipeline):
    result = analytics.lead_priority(org_with_pipeline)
    assert result["leads"][0]["first_name"] == "HighScore"
    assert result["leads"][1]["first_name"] == "LowScore"


def test_sales_velocity_formula(org_with_pipeline):
    result = analytics.sales_velocity(org_with_pipeline, avg_sales_cycle_days=10)
    # 1 open opp, avg_amount=2000, win_rate=0.5 -> velocity = (1*0.5*2000)/10 = 100
    assert result["velocity_per_day"] == 100.0
