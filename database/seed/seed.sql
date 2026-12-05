-- Synthetic seed data (no real PII) for local dev/testing
INSERT INTO organizations (id, name) VALUES
  ('00000000-0000-0000-0000-000000000001', 'Acme Demo Org');

-- password for all demo users is "Passw0rd!" (bcrypt hash generated at seed-time by seed.js instead of here)

INSERT INTO teams (id, org_id, name) VALUES
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'West Region Sales');

INSERT INTO pipelines (id, org_id, name, is_default) VALUES
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Standard Sales Pipeline', true);

INSERT INTO pipeline_stages (id, pipeline_id, name, sort_order, probability, is_won, is_lost) VALUES
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'New', 1, 10, false, false),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', 'Qualified', 2, 25, false, false),
  ('30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001', 'Proposal', 3, 50, false, false),
  ('30000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000001', 'Negotiation', 4, 75, false, false),
  ('30000000-0000-0000-0000-000000000005', '20000000-0000-0000-0000-000000000001', 'Closed Won', 5, 100, true, false),
  ('30000000-0000-0000-0000-000000000006', '20000000-0000-0000-0000-000000000001', 'Closed Lost', 6, 0, false, true);
