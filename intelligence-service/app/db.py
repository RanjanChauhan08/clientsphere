"""
Read-only Postgres access for analytics. The intelligence service owns no
authoritative data of its own — Postgres (owned/written by the Express
service) remains the system of record. This module only ever SELECTs.
"""
import os
import psycopg2
import psycopg2.extras

def get_connection():
    dsn = os.environ.get("DATABASE_URL", "postgres://clientsphere:clientsphere_dev@localhost:5432/clientsphere")
    conn = psycopg2.connect(dsn)
    conn.set_session(readonly=True, autocommit=True)
    return conn

def fetch_all(sql: str, params: tuple = ()) -> list[dict]:
    conn = get_connection()
    try:
        with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
            cur.execute(sql, params)
            return [dict(row) for row in cur.fetchall()]
    finally:
        conn.close()
