# Assessment 05 evidence: CSV normalization, validation, and duplicate detection.
from app.normalization import normalize_csv

CSV_SAMPLE = """First Name,Last Name,Email,Phone,Company,Source
Ana,Lee,ANA@Acme.COM,555-1,Acme,referral
,NoFirstName,test@acme.com,,, 
Bob,Row,not-an-email,555-2,BizCo,webinar
Ana,Duplicate,ana@acme.com,555-9,Acme,referral
"""


def test_normalizes_headers_case_insensitively_and_trims_whitespace():
    result = normalize_csv(CSV_SAMPLE)
    row0 = result["rows"][0]
    assert row0["first_name"] == "Ana"
    assert row0["email"] == "ana@acme.com"  # lower-cased


def test_flags_missing_required_field():
    result = normalize_csv(CSV_SAMPLE)
    invalid_rows = [r for r in result["rows"] if r["errors"]]
    assert any("first_name is required" in e for r in invalid_rows for e in r["errors"])


def test_flags_invalid_email_format():
    result = normalize_csv(CSV_SAMPLE)
    bob_row = next(r for r in result["rows"] if r.get("first_name") == "Bob")
    assert any("not a valid email" in e for e in bob_row["errors"])


def test_detects_intra_batch_duplicate_by_email():
    result = normalize_csv(CSV_SAMPLE)
    dup_row = result["rows"][3]
    assert dup_row["duplicate_in_batch"] is True
    assert result["summary"]["duplicate_candidates"] == 1


def test_summary_counts_are_consistent():
    result = normalize_csv(CSV_SAMPLE)
    s = result["summary"]
    assert s["total"] == 4
    assert s["valid"] + s["invalid"] + s["duplicate_candidates"] == s["total"]
