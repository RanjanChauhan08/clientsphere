"""
CSV lead import: normalization, validation, duplicate-candidate detection,
and scoring (Assessment 05). This module performs the "clearly bounded
processing" responsibility; Express (the system of record) performs the
final, transactional insert/skip decision against Postgres.
"""
from __future__ import annotations

import csv
import io
import re
from typing import Optional

from .scoring import LeadScoreInput, score_lead

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

# Accept common header spellings case-insensitively.
HEADER_ALIASES = {
    "first_name": {"first_name", "firstname", "first"},
    "last_name": {"last_name", "lastname", "last"},
    "email": {"email", "email_address"},
    "phone": {"phone", "phone_number", "mobile"},
    "company_name": {"company_name", "company", "organization"},
    "source": {"source", "lead_source"},
}


def _map_headers(fieldnames: list[str]) -> dict[str, str]:
    """Returns {canonical_field: actual_csv_header}. Header matching is
    whitespace/underscore- and case-insensitive, so "First Name",
    "first_name", and "firstname" all resolve to the same canonical field."""
    def key(s: str) -> str:
        return re.sub(r"[\s_]+", "_", s.strip().lower())

    lower_map = {key(f): f for f in fieldnames}
    mapping = {}
    for canonical, aliases in HEADER_ALIASES.items():
        for alias in aliases:
            if alias in lower_map:
                mapping[canonical] = lower_map[alias]
                break
    return mapping


def _normalize_value(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    value = value.strip()
    return value or None


def normalize_dedupe_key(first_name, last_name, email, company_name) -> Optional[str]:
    if email:
        return f"email:{email.strip().lower()}"
    name = f"{(first_name or '').strip().lower()}_{(last_name or '').strip().lower()}"
    if name.strip("_") == "":
        return None
    return f"name:{name}|company:{(company_name or '').strip().lower()}"


def normalize_csv(csv_text: str) -> dict:
    """
    Returns {
      "rows": [{ first_name, last_name, email, phone, company_name, source,
                 score, score_factors, errors: [], duplicate_in_batch: bool,
                 original: {raw row} }],
      "summary": { total, valid, invalid, duplicate_candidates }
    }
    """
    reader = csv.DictReader(io.StringIO(csv_text))
    if not reader.fieldnames:
        return {"rows": [], "summary": {"total": 0, "valid": 0, "invalid": 0, "duplicate_candidates": 0}}

    header_map = _map_headers(reader.fieldnames)
    seen_keys: dict[str, int] = {}
    rows_out = []

    for raw_row in reader:
        errors = []
        first_name = _normalize_value(raw_row.get(header_map.get("first_name", ""), None))
        last_name = _normalize_value(raw_row.get(header_map.get("last_name", ""), None))
        email = _normalize_value(raw_row.get(header_map.get("email", ""), None))
        phone = _normalize_value(raw_row.get(header_map.get("phone", ""), None))
        company_name = _normalize_value(raw_row.get(header_map.get("company_name", ""), None))
        source = _normalize_value(raw_row.get(header_map.get("source", ""), None)) or "csv_import"

        if not first_name:
            errors.append("first_name is required")
        if email:
            email = email.lower()
            if not EMAIL_RE.match(email):
                errors.append(f"'{email}' is not a valid email address")

        dedupe_key = normalize_dedupe_key(first_name, last_name, email, company_name)
        duplicate_in_batch = False
        if dedupe_key:
            if dedupe_key in seen_keys:
                duplicate_in_batch = True
            seen_keys[dedupe_key] = seen_keys.get(dedupe_key, 0) + 1

        score_result = score_lead(LeadScoreInput(email=email, phone=phone, company_name=company_name, source=source))

        rows_out.append(
            {
                "first_name": first_name,
                "last_name": last_name,
                "email": email,
                "phone": phone,
                "company_name": company_name,
                "source": source,
                "score": score_result.score,
                "score_factors": score_result.factors,
                "errors": errors,
                "duplicate_in_batch": duplicate_in_batch,
                "original": raw_row,
            }
        )

    valid = sum(1 for r in rows_out if not r["errors"] and not r["duplicate_in_batch"])
    invalid = sum(1 for r in rows_out if r["errors"])
    duplicates = sum(1 for r in rows_out if r["duplicate_in_batch"])

    return {
        "rows": rows_out,
        "summary": {"total": len(rows_out), "valid": valid, "invalid": invalid, "duplicate_candidates": duplicates},
    }
