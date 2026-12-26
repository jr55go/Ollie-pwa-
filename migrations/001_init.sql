create table if not exists schema_migrations (
  name text primary key,
  applied_at timestamptz not null default now()
);

create table if not exists app_kv (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

create table if not exists users (
  id text primary key,
  email text not null unique,
  password_hash text not null,
  username text not null unique,
  display_name text not null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  onboarding_complete boolean not null default false,
  is_demo boolean not null default false
);

create table if not exists user_profiles (
  user_id text primary key references users(id),
  bio text not null default '',
  interests_json text not null default '[]',
  avatar_hue integer not null default 160,
  discoverable boolean not null default false,
  public_published boolean not null default false,
  public_fields_json text not null default '{"displayName":true,"bio":true,"interests":true,"avatar":true}',
  circle_interest_share boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists user_preferences (
  user_id text primary key references users(id),
  checkin_enabled boolean not null default true,
  ai_journal boolean not null default true,
  ai_checkins boolean not null default true,
  ai_goals boolean not null default true,
  ai_experiments boolean not null default true,
  ai_connectors boolean not null default false,
  quiet_hours_start text,
  quiet_hours_end text,
  notify_json text not null default '{"friends":true,"circles":true,"messages":true,"mentions":true,"polls":true,"activities":true,"insights":true,"experiments":true}'
);

create table if not exists sessions (
  id text primary key,
  user_id text not null references users(id),
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  user_agent text
);

create table if not exists journal_entries (
  id text primary key,
  owner_id text not null references users(id),
  title text not null default '',
  body text not null default '',
  mood text,
  entry_kind text not null default 'text',
  transcript text,
  visibility text not null default 'private',
  source_app text not null default 'olmec',
  category text not null default 'journal',
  record_type text not null default 'journal_entry',
  observed_at timestamptz not null default now(),
  provenance_json text not null default '{"mode":"user_reported"}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists journal_media (
  id text primary key,
  owner_id text not null references users(id),
  entry_id text not null references journal_entries(id),
  media_kind text not null,
  mime_type text not null,
  data_url text not null,
  created_at timestamptz not null default now()
);

create table if not exists daily_check_ins (
  id text primary key,
  owner_id text not null references users(id),
  day date not null,
  mood text,
  answers_json text not null default '{}',
  visibility text not null default 'private',
  created_at timestamptz not null default now(),
  unique (owner_id, day)
);

create table if not exists personal_goals (
  id text primary key,
  owner_id text not null references users(id),
  title text not null,
  area text not null default 'general',
  details text not null default '',
  status text not null default 'active',
  visibility text not null default 'private',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists personal_memories (
  id text primary key,
  owner_id text not null references users(id),
  title text not null,
  body text not null default '',
  happened_at timestamptz,
  source_app text not null default 'olmec',
  visibility text not null default 'private',
  provenance_json text not null default '{"mode":"user_reported"}',
  created_at timestamptz not null default now()
);

create table if not exists personal_insights (
  id text primary key,
  owner_id text not null references users(id),
  kind text not null default 'ai_interpretation',
  title text not null,
  observation text not null,
  why_it_matters text not null,
  next_step text not null,
  confidence real not null,
  sources_json text not null,
  evidence_json text not null,
  time_range text not null,
  disputed boolean not null default false,
  correction text,
  engine_mode text not null default 'builtin-local',
  created_at timestamptz not null default now()
);

create table if not exists personal_recommendations (
  id text primary key,
  owner_id text not null references users(id),
  title text not null,
  body text not null,
  why text not null,
  evidence_json text not null,
  status text not null default 'open',
  modified_text text,
  engine_mode text not null default 'builtin-local',
  created_at timestamptz not null default now()
);

create table if not exists personal_experiments (
  id text primary key,
  owner_id text not null references users(id),
  hypothesis text not null,
  activity text not null,
  duration_days integer not null,
  supporting_data text not null default '',
  success_criteria text not null,
  status text not null default 'active',
  result text,
  visibility text not null default 'private',
  started_at timestamptz not null default now(),
  ends_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists experiment_reflections (
  id text primary key,
  owner_id text not null references users(id),
  experiment_id text not null references personal_experiments(id),
  body text not null,
  worthwhile boolean,
  created_at timestamptz not null default now()
);

create table if not exists experiment_invites (
  id text primary key,
  experiment_id text not null references personal_experiments(id),
  owner_id text not null references users(id),
  invitee_id text not null references users(id),
  status text not null default 'pending',
  created_at timestamptz not null default now()
);

create table if not exists milestones (
  id text primary key,
  owner_id text not null references users(id),
  code text not null,
  title text not null,
  created_at timestamptz not null default now(),
  unique (owner_id, code)
);

create table if not exists integration_accounts (
  id text primary key,
  owner_id text not null references users(id),
  provider text not null,
  status text not null default 'disconnected',
  scopes_json text not null default '[]',
  last_sync_at timestamptz,
  last_error text,
  connected_at timestamptz,
  unique (owner_id, provider)
);

create table if not exists imported_records (
  id text primary key,
  owner_id text not null references users(id),
  source_app text not null,
  category text not null,
  record_type text not null,
  title text not null,
  payload_json text not null,
  observed_at timestamptz not null,
  source_timestamp timestamptz,
  visibility text not null default 'private',
  sync_status text not null default 'imported',
  provenance_json text not null,
  retention_policy text not null default 'until_disconnect',
  created_at timestamptz not null default now()
);

create table if not exists synchronization_jobs (
  id text primary key,
  owner_id text not null references users(id),
  provider text not null,
  status text not null,
  detail text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists friend_requests (
  id text primary key,
  from_user_id text not null references users(id),
  to_user_id text not null references users(id),
  status text not null default 'pending',
  created_at timestamptz not null default now()
);

create table if not exists friendships (
  id text primary key,
  user_a text not null references users(id),
  user_b text not null references users(id),
  created_at timestamptz not null default now(),
  unique (user_a, user_b)
);

create table if not exists invitations (
  id text primary key,
  creator_id text not null references users(id),
  token_hash text not null unique,
  kind text not null default 'friend',
  circle_id text,
  expires_at timestamptz,
  max_uses integer,
  use_count integer not null default 0,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists blocked_users (
  blocker_id text not null references users(id),
  blocked_id text not null references users(id),
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id)
);

create table if not exists reports (
  id text primary key,
  reporter_id text not null references users(id),
  target_type text not null,
  target_id text not null,
  reason text not null,
  status text not null default 'open',
  created_at timestamptz not null default now()
);

create table if not exists circles (
  id text primary key,
  owner_id text not null references users(id),
  name text not null,
  description text not null default '',
  visibility text not null default 'private',
  approval_required boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists circle_members (
  circle_id text not null references circles(id),
  user_id text not null references users(id),
  role text not null default 'member',
  status text not null default 'active',
  created_at timestamptz not null default now(),
  primary key (circle_id, user_id)
);

create table if not exists circle_permissions (
  circle_id text not null references circles(id),
  role text not null,
  can_post boolean not null default true,
  can_invite boolean not null default false,
  can_use_ai boolean not null default true,
  primary key (circle_id, role)
);

create table if not exists circle_messages (
  id text primary key,
  circle_id text not null references circles(id),
  author_id text not null references users(id),
  body text not null default '',
  reply_to_id text,
  mentions_json text not null default '[]',
  media_url text,
  media_kind text,
  created_at timestamptz not null default now()
);

create table if not exists circle_message_reactions (
  message_id text not null references circle_messages(id),
  user_id text not null references users(id),
  emoji text not null,
  primary key (message_id, user_id, emoji)
);

create table if not exists circle_polls (
  id text primary key,
  circle_id text not null references circles(id),
  author_id text not null references users(id),
  question text not null,
  closed boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists circle_poll_options (
  id text primary key,
  poll_id text not null references circle_polls(id),
  label text not null
);

create table if not exists circle_votes (
  poll_id text not null references circle_polls(id),
  option_id text not null references circle_poll_options(id),
  user_id text not null references users(id),
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);

create table if not exists circle_activities (
  id text primary key,
  circle_id text not null references circles(id),
  author_id text not null references users(id),
  title text not null,
  description text not null default '',
  starts_at timestamptz,
  location text not null default '',
  budget text not null default '',
  status text not null default 'suggested',
  created_at timestamptz not null default now()
);

create table if not exists circle_activity_participants (
  activity_id text not null references circle_activities(id),
  user_id text not null references users(id),
  status text not null default 'invited',
  primary key (activity_id, user_id)
);

create table if not exists circle_goals (
  id text primary key,
  circle_id text not null references circles(id),
  author_id text not null references users(id),
  title text not null,
  details text not null default '',
  status text not null default 'active',
  created_at timestamptz not null default now()
);

create table if not exists circle_challenges (
  id text primary key,
  circle_id text not null references circles(id),
  author_id text not null references users(id),
  title text not null,
  details text not null default '',
  status text not null default 'active',
  created_at timestamptz not null default now()
);

create table if not exists circle_shares (
  id text primary key,
  circle_id text not null references circles(id),
  owner_id text not null references users(id),
  resource_type text not null,
  resource_id text not null,
  created_at timestamptz not null default now(),
  unique (circle_id, resource_type, resource_id)
);

create table if not exists public_profiles (
  user_id text primary key references users(id),
  published_at timestamptz,
  snapshot_json text not null default '{}'
);

create table if not exists public_communities (
  id text primary key,
  creator_id text not null references users(id),
  name text not null,
  topic text not null,
  description text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists community_members (
  community_id text not null references public_communities(id),
  user_id text not null references users(id),
  role text not null default 'member',
  created_at timestamptz not null default now(),
  primary key (community_id, user_id)
);

create table if not exists community_posts (
  id text primary key,
  community_id text not null references public_communities(id),
  author_id text not null references users(id),
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists public_events (
  id text primary key,
  creator_id text not null references users(id),
  community_id text,
  title text not null,
  description text not null default '',
  starts_at timestamptz,
  location text not null default '',
  published boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public_activities (
  id text primary key,
  creator_id text not null references users(id),
  title text not null,
  description text not null default '',
  topic text not null default 'general',
  published boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists data_permissions (
  id text primary key,
  owner_id text not null references users(id),
  resource_type text not null,
  resource_id text not null,
  grantee_type text not null,
  grantee_id text not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table if not exists consent_records (
  id text primary key,
  owner_id text not null references users(id),
  kind text not null,
  detail text not null,
  created_at timestamptz not null default now()
);

create table if not exists audit_logs (
  id text primary key,
  actor_id text,
  action text not null,
  resource_type text,
  resource_id text,
  detail_json text not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists notifications (
  id text primary key,
  user_id text not null references users(id),
  category text not null,
  title text not null,
  body text not null default '',
  href text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists data_deletion_requests (
  id text primary key,
  user_id text not null,
  status text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_journal_owner on journal_entries(owner_id, created_at desc);
create index if not exists idx_insights_owner on personal_insights(owner_id, created_at desc);
create index if not exists idx_messages_circle on circle_messages(circle_id, created_at);
create index if not exists idx_sessions_user on sessions(user_id);
create index if not exists idx_imported_owner on imported_records(owner_id, source_app);
create index if not exists idx_audit_actor on audit_logs(actor_id, created_at desc);
create index if not exists idx_notifications_user on notifications(user_id, created_at desc);
