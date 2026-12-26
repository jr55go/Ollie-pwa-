import { sql, sqlOne } from "../db";
import { HttpError } from "../http";
import { audit } from "../audit";
import { newId } from "../crypto";

export async function privacyOverview(ownerId: string) {
  const counts = {
    journal: Number((await sqlOne<{ n: string }>(`select count(*)::text as n from journal_entries where owner_id = $1`, [ownerId]))?.n ?? 0),
    checkins: Number((await sqlOne<{ n: string }>(`select count(*)::text as n from daily_check_ins where owner_id = $1`, [ownerId]))?.n ?? 0),
    goals: Number((await sqlOne<{ n: string }>(`select count(*)::text as n from personal_goals where owner_id = $1`, [ownerId]))?.n ?? 0),
    insights: Number((await sqlOne<{ n: string }>(`select count(*)::text as n from personal_insights where owner_id = $1`, [ownerId]))?.n ?? 0),
    imports: Number((await sqlOne<{ n: string }>(`select count(*)::text as n from imported_records where owner_id = $1`, [ownerId]))?.n ?? 0),
    experiments: Number((await sqlOne<{ n: string }>(`select count(*)::text as n from personal_experiments where owner_id = $1`, [ownerId]))?.n ?? 0),
  };
  const preferences = await sqlOne(`select * from user_preferences where user_id = $1`, [ownerId]);
  const profile = await sqlOne(`select * from user_profiles where user_id = $1`, [ownerId]);
  const shares = await sql(`select * from circle_shares where owner_id = $1`, [ownerId]);
  const grants = await sql(`select * from data_permissions where owner_id = $1 order by created_at desc`, [ownerId]);
  const connectors = await sql(`select provider, status, last_sync_at from integration_accounts where owner_id = $1`, [ownerId]);
  return { counts, preferences, profile, shares, grants, connectors };
}

export async function updatePrivacy(
  ownerId: string,
  patch: {
    aiJournal?: boolean;
    aiCheckins?: boolean;
    aiGoals?: boolean;
    aiExperiments?: boolean;
    aiConnectors?: boolean;
    circleInterestShare?: boolean;
    discoverable?: boolean;
  },
) {
  const current = await sqlOne<{
    ai_journal: boolean;
    ai_checkins: boolean;
    ai_goals: boolean;
    ai_experiments: boolean;
    ai_connectors: boolean;
  }>(`select * from user_preferences where user_id = $1`, [ownerId]);
  if (!current) throw new HttpError(404, "Preferences not found.");
  await sql(
    `update user_preferences set ai_journal = $2, ai_checkins = $3, ai_goals = $4, ai_experiments = $5, ai_connectors = $6 where user_id = $1`,
    [
      ownerId,
      patch.aiJournal ?? current.ai_journal,
      patch.aiCheckins ?? current.ai_checkins,
      patch.aiGoals ?? current.ai_goals,
      patch.aiExperiments ?? current.ai_experiments,
      patch.aiConnectors ?? current.ai_connectors,
    ],
  );
  if (patch.circleInterestShare != null || patch.discoverable != null) {
    const profile = await sqlOne<{ circle_interest_share: boolean; discoverable: boolean }>(
      `select circle_interest_share, discoverable from user_profiles where user_id = $1`,
      [ownerId],
    );
    await sql(`update user_profiles set circle_interest_share = $2, discoverable = $3 where user_id = $1`, [
      ownerId,
      patch.circleInterestShare ?? profile?.circle_interest_share ?? false,
      patch.discoverable ?? profile?.discoverable ?? false,
    ]);
  }
  await audit(ownerId, "privacy.update", "user", ownerId, patch);
  return privacyOverview(ownerId);
}

export async function auditLog(ownerId: string) {
  return sql(`select * from audit_logs where actor_id = $1 order by created_at desc limit 200`, [ownerId]);
}

export async function exportData(ownerId: string) {
  const user = await sqlOne(`select id, email, username, display_name, created_at from users where id = $1`, [ownerId]);
  const data = {
    exportedAt: new Date().toISOString(),
    user,
    profile: await sqlOne(`select * from user_profiles where user_id = $1`, [ownerId]),
    preferences: await sqlOne(`select * from user_preferences where user_id = $1`, [ownerId]),
    journal: await sql(`select * from journal_entries where owner_id = $1`, [ownerId]),
    checkins: await sql(`select * from daily_check_ins where owner_id = $1`, [ownerId]),
    goals: await sql(`select * from personal_goals where owner_id = $1`, [ownerId]),
    memories: await sql(`select * from personal_memories where owner_id = $1`, [ownerId]),
    insights: await sql(`select * from personal_insights where owner_id = $1`, [ownerId]),
    recommendations: await sql(`select * from personal_recommendations where owner_id = $1`, [ownerId]),
    experiments: await sql(`select * from personal_experiments where owner_id = $1`, [ownerId]),
    reflections: await sql(`select * from experiment_reflections where owner_id = $1`, [ownerId]),
    imports: await sql(`select * from imported_records where owner_id = $1`, [ownerId]),
    connectors: await sql(`select id, provider, status, scopes_json, last_sync_at from integration_accounts where owner_id = $1`, [ownerId]),
    circles: await sql(`select circle_id, role, status from circle_members where user_id = $1`, [ownerId]),
    shares: await sql(`select * from circle_shares where owner_id = $1`, [ownerId]),
  };
  await audit(ownerId, "privacy.export", "user", ownerId);
  return data;
}

export async function deleteAccount(ownerId: string) {
  await sql(`insert into data_deletion_requests (id, user_id, status) values ($1,$2,'completed')`, [newId(), ownerId]);
  await sql(`delete from journal_media where owner_id = $1`, [ownerId]);
  await sql(`delete from journal_entries where owner_id = $1`, [ownerId]);
  await sql(`delete from daily_check_ins where owner_id = $1`, [ownerId]);
  await sql(`delete from personal_goals where owner_id = $1`, [ownerId]);
  await sql(`delete from personal_memories where owner_id = $1`, [ownerId]);
  await sql(`delete from personal_insights where owner_id = $1`, [ownerId]);
  await sql(`delete from personal_recommendations where owner_id = $1`, [ownerId]);
  await sql(`delete from experiment_reflections where owner_id = $1`, [ownerId]);
  await sql(`delete from experiment_invites where owner_id = $1 or invitee_id = $1`, [ownerId]);
  await sql(`delete from personal_experiments where owner_id = $1`, [ownerId]);
  await sql(`delete from imported_records where owner_id = $1`, [ownerId]);
  await sql(`delete from integration_accounts where owner_id = $1`, [ownerId]);
  await sql(`delete from circle_shares where owner_id = $1`, [ownerId]);
  await sql(`delete from data_permissions where owner_id = $1`, [ownerId]);
  await sql(`delete from notifications where user_id = $1`, [ownerId]);
  await sql(`delete from sessions where user_id = $1`, [ownerId]);
  await sql(`update public_profiles set published_at = null, snapshot_json = '{}' where user_id = $1`, [ownerId]);
  await sql(`update users set deleted_at = now(), email = $2, username = $3, display_name = 'Deleted user' where id = $1`, [
    ownerId,
    `deleted-${ownerId}@ollie.invalid`,
    `deleted_${ownerId.slice(0, 8)}`,
  ]);
  await audit(ownerId, "privacy.delete", "user", ownerId);
}

export async function listNotifications(userId: string) {
  return sql(`select * from notifications where user_id = $1 order by created_at desc limit 80`, [userId]);
}

export async function markNotificationsRead(userId: string) {
  await sql(`update notifications set read_at = now() where user_id = $1 and read_at is null`, [userId]);
}

export async function updateNotificationPrefs(userId: string, notify: Record<string, boolean>, quietStart?: string, quietEnd?: string) {
  await sql(`update user_preferences set notify_json = $2, quiet_hours_start = $3, quiet_hours_end = $4 where user_id = $1`, [
    userId,
    JSON.stringify(notify),
    quietStart ?? null,
    quietEnd ?? null,
  ]);
}
