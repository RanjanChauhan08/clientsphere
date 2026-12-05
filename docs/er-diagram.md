# ClientSphere — Entity-Relationship Diagram

```mermaid
erDiagram
  ORGANIZATIONS ||--o{ USERS : has
  ORGANIZATIONS ||--o{ TEAMS : has
  TEAMS ||--o{ TEAM_MEMBERS : contains
  USERS ||--o{ TEAM_MEMBERS : belongs_to
  ORGANIZATIONS ||--o{ COMPANIES : has
  ORGANIZATIONS ||--o{ CONTACTS : has
  ORGANIZATIONS ||--o{ LEADS : has
  CONTACTS ||--o{ CONTACT_COMPANIES : links
  COMPANIES ||--o{ CONTACT_COMPANIES : links
  ORGANIZATIONS ||--o{ PIPELINES : has
  PIPELINES ||--o{ PIPELINE_STAGES : has
  ORGANIZATIONS ||--o{ OPPORTUNITIES : has
  COMPANIES ||--o{ OPPORTUNITIES : "may own"
  CONTACTS ||--o{ OPPORTUNITIES : "primary contact"
  PIPELINE_STAGES ||--o{ OPPORTUNITIES : contains
  OPPORTUNITIES ||--o{ OPPORTUNITY_TEAM_MEMBERS : collaborators
  USERS ||--o{ OPPORTUNITY_TEAM_MEMBERS : collaborates
  OPPORTUNITIES ||--o{ OPPORTUNITY_CONTACTS : involves
  CONTACTS ||--o{ OPPORTUNITY_CONTACTS : involved_in
  ORGANIZATIONS ||--o{ ACTIVITIES : has
  ORGANIZATIONS ||--o{ AUTOMATION_RULES : has
  AUTOMATION_RULES ||--o{ AUTOMATION_EXECUTIONS : triggers
  ORGANIZATIONS ||--o{ IMPORTS : has
  ORGANIZATIONS ||--o{ INTEGRATIONS : has
  ORGANIZATIONS ||--o{ WEBHOOK_EVENTS : receives
  ORGANIZATIONS ||--o{ AUDIT_LOG : records
```

**Design note — domain challenge (capstone):** a contact can belong to
several companies (`contact_companies`, M2M with `is_primary`), and an
opportunity can have several collaborating reps
(`opportunity_team_members`) in addition to a single accountable
`owner_id`. Team-based visibility is enforced by `team_id` on
companies/contacts/leads/opportunities plus the RBAC middleware
(see `docs/assessments/04-access-control.md`).
