# Entity Relationship Diagram

Identifiers are UUID strings. Every personal row has `owner_id`. Every shared row has a circle or community scope.

```mermaid
erDiagram
  users ||--|| user_profiles : has
  users ||--o{ sessions : opens
  users ||--o{ journal_entries : owns
  users ||--o{ daily_check_ins : owns
  users ||--o{ personal_goals : owns
  users ||--o{ personal_insights : owns
  users ||--o{ personal_recommendations : owns
  users ||--o{ personal_experiments : owns
  personal_experiments ||--o{ experiment_reflections : has
  users ||--o{ integration_accounts : connects
  integration_accounts ||--o{ imported_records : imports
  users ||--o{ friend_requests : sends
  users ||--o{ friendships : joins
  users ||--o{ invitations : creates
  users ||--o{ blocked_users : blocks
  users ||--o{ circles : owns
  circles ||--o{ circle_members : includes
  circles ||--o{ circle_messages : contains
  circles ||--o{ circle_polls : contains
  circle_polls ||--o{ circle_votes : receives
  circles ||--o{ circle_activities : plans
  circles ||--o{ circle_goals : shares
  circles ||--o{ circle_challenges : hosts
  users ||--o| public_profiles : publishes
  public_communities ||--o{ community_members : includes
  public_communities ||--o{ community_posts : contains
  users ||--o{ reports : files
  users ||--o{ audit_logs : generates
  users ||--o{ notifications : receives
  users ||--o{ data_permissions : grants
```

## Core tables

**Identity:** `users`, `user_profiles`, `user_preferences`, `sessions`

**Personal:** `journal_entries`, `journal_media`, `daily_check_ins`, `personal_goals`, `personal_memories`, `personal_insights`, `personal_recommendations`, `personal_experiments`, `experiment_reflections`, `milestones`

**Connectors:** `integration_accounts`, `imported_records`, `synchronization_jobs`

**Social:** `friend_requests`, `friendships`, `invitations`, `blocked_users`, `reports`

**Circles:** `circles`, `circle_members`, `circle_permissions`, `circle_messages`, `circle_message_reactions`, `circle_polls`, `circle_poll_options`, `circle_votes`, `circle_activities`, `circle_goals`, `circle_challenges`, `circle_shares`

**Explore:** `public_profiles`, `public_communities`, `community_members`, `community_posts`, `public_events`, `public_activities`

**Governance:** `data_permissions`, `consent_records`, `audit_logs`, `notifications`, `notification_preferences`, `app_kv`

## Provenance fields

Imported and interpreted records carry: `owner_id`, `source_app`, `category`, `record_type`, `observed_at`, `source_timestamp`, `payload`, `visibility`, `sync_status`, `provenance`, `retention_policy`.

Insight and recommendation rows store `evidence_json` with the IDs and excerpts that justified them. AI interpretations are labeled `kind = ai_interpretation` and are never treated as verified facts.
