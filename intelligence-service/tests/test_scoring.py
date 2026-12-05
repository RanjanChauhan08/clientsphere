# Assessment 05/06 evidence: scoring is deterministic, explainable, and capped.
from app.scoring import LeadScoreInput, score_lead, SCORING_CONFIG


def test_score_is_zero_with_no_signals():
    result = score_lead(LeadScoreInput())
    assert result.score == 0
    assert result.factors == {"has_email": 0}


def test_business_email_and_referral_source_score_higher_than_consumer_cold():
    business = score_lead(LeadScoreInput(email="ana@acme.com", phone="555-1111", company_name="Acme", source="referral"))
    consumer_cold = score_lead(LeadScoreInput(email="bob@gmail.com", source="cold_outreach"))
    assert business.score > consumer_cold.score
    assert "business_email_domain" in business.factors
    assert "business_email_domain" not in consumer_cold.factors


def test_factors_sum_explains_the_score():
    result = score_lead(LeadScoreInput(email="x@biz.com", phone="1", company_name="Biz", source="webinar"))
    expected = SCORING_CONFIG["has_email"] + SCORING_CONFIG["business_email_domain"] + SCORING_CONFIG["has_phone"] + SCORING_CONFIG["has_company"] + SCORING_CONFIG["source_weights"]["webinar"]
    assert result.score == min(expected, SCORING_CONFIG["max_score"])


def test_score_never_exceeds_max():
    result = score_lead(LeadScoreInput(email="max@biz.com", phone="1", company_name="Biz", source="referral"))
    assert result.score <= SCORING_CONFIG["max_score"]
