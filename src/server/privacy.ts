import { sqlOne } from "./db";
import { HttpError } from "./http";

export async function assertOwner(table: string, id: string, ownerId: string) {
  const allowed = new Set([
    "journal_entries",
    "daily_check_ins",
    "personal_goals",
    "personal_memories",
    "personal_insights",
    "personal_recommendations",
    "personal_experiments",
    "imported_records",
  ]);
  if (!allowed.has(table)) throw new HttpError(500, "Unknown resource table.");
  const row = await sqlOne<{ owner_id: string }>(`select owner_id from ${table} where id = $1`, [id]);
  if (!row || row.owner_id !== ownerId) throw new HttpError(404, "Not found.");
  return row;
}

export async function getMembership(circleId: string, userId: string) {
  return sqlOne<{ role: string; status: string }>(
    `select role, status from circle_members where circle_id = $1 and user_id = $2`,
    [circleId, userId],
  );
}

export async function requireCircleMember(circleId: string, userId: string) {
  const membership = await getMembership(circleId, userId);
  if (!membership || membership.status !== "active") throw new HttpError(404, "Circle not found.");
  return membership;
}

export async function requireCircleRole(circleId: string, userId: string, roles: string[]) {
  const membership = await requireCircleMember(circleId, userId);
  if (!roles.includes(membership.role)) throw new HttpError(403, "You do not have permission for that.");
  return membership;
}

export async function circlePermission(circleId: string, role: string) {
  const row = await sqlOne<{ can_post: boolean; can_invite: boolean; can_use_ai: boolean }>(
    `select can_post, can_invite, can_use_ai from circle_permissions where circle_id = $1 and role = $2`,
    [circleId, role],
  );
  return (
    row ?? {
      can_post: role !== "guest",
      can_invite: role === "owner" || role === "admin",
      can_use_ai: role !== "guest",
    }
  );
}

export async function isBlocked(a: string, b: string) {
  const row = await sqlOne(
    `select 1 from blocked_users where (blocker_id = $1 and blocked_id = $2) or (blocker_id = $2 and blocked_id = $1)`,
    [a, b],
  );
  return Boolean(row);
}

export async function areFriends(a: string, b: string) {
  const [userA, userB] = a < b ? [a, b] : [b, a];
  const row = await sqlOne(`select 1 from friendships where user_a = $1 and user_b = $2`, [userA, userB]);
  return Boolean(row);
}
