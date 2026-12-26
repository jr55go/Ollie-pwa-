import { hashPassword, newId, randomToken, sha256, verifyPassword } from "../crypto";
import { sql, sqlOne, sqlRaw } from "../db";
import { HttpError } from "../http";
import { audit } from "../audit";

export type SessionUser = {
  id: string;
  email: string;
  username: string;
  displayName: string;
  onboardingComplete: boolean;
  isDemo: boolean;
};

const USERNAME_RE = /^[a-z0-9_]{3,24}$/;

function mapUser(row: {
  id: string;
  email: string;
  username: string;
  display_name: string;
  onboarding_complete: boolean;
  is_demo: boolean;
}): SessionUser {
  return {
    id: row.id,
    email: row.email,
    username: row.username,
    displayName: row.display_name,
    onboardingComplete: row.onboarding_complete,
    isDemo: row.is_demo,
  };
}

export async function registerUser(input: {
  email: string;
  password: string;
  username: string;
  displayName: string;
}) {
  const email = input.email.trim().toLowerCase();
  const username = input.username.trim().toLowerCase();
  const displayName = input.displayName.trim() || username;
  if (!email.includes("@")) throw new HttpError(400, "Enter a valid email.");
  if (input.password.length < 8) throw new HttpError(400, "Password must be at least 8 characters.");
  if (!USERNAME_RE.test(username)) throw new HttpError(400, "Username must be 3-24 letters, numbers, or underscores.");
  const existing = await sqlOne(`select id from users where email = $1 or username = $2`, [email, username]);
  if (existing) throw new HttpError(409, "That email or username is already taken.");
  const id = newId();
  const passwordHash = await hashPassword(input.password);
  await sql(
    `insert into users (id, email, password_hash, username, display_name) values ($1,$2,$3,$4,$5)`,
    [id, email, passwordHash, username, displayName],
  );
  await sql(`insert into user_profiles (user_id) values ($1)`, [id]);
  await sql(`insert into user_preferences (user_id) values ($1)`, [id]);
  await sql(`insert into public_profiles (user_id) values ($1)`, [id]);
  await audit(id, "auth.register", "user", id);
  return createSession(id);
}

export async function loginUser(email: string, password: string) {
  const row = await sqlOne<{
    id: string;
    password_hash: string;
    deleted_at: string | null;
  }>(`select id, password_hash, deleted_at from users where email = $1`, [email.trim().toLowerCase()]);
  if (!row || row.deleted_at) throw new HttpError(401, "Email or password is incorrect.");
  const ok = await verifyPassword(password, row.password_hash);
  if (!ok) throw new HttpError(401, "Email or password is incorrect.");
  await audit(row.id, "auth.login", "user", row.id);
  return createSession(row.id);
}

export async function loginDemo(username: string) {
  if (process.env.OLLIE_DISABLE_DEMO === "1" || process.env.OLMEC_DISABLE_DEMO === "1") {
    throw new HttpError(403, "Demo login is disabled.");
  }
  const row = await sqlOne<{ id: string; is_demo: boolean }>(
    `select id, is_demo from users where username = $1 and deleted_at is null`,
    [username.trim().toLowerCase()],
  );
  if (!row?.is_demo) throw new HttpError(404, "Demo account not found.");
  return createSession(row.id);
}

export async function createSession(userId: string) {
  const token = randomToken();
  const id = newId();
  const expires = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  await sql(`insert into sessions (id, user_id, token_hash, expires_at) values ($1,$2,$3,$4)`, [
    id,
    userId,
    sha256(token),
    expires,
  ]);
  const user = await getUserById(userId);
  if (!user) throw new HttpError(500, "User missing after session create.");
  return { token, user };
}

export async function getSessionUser(token: string): Promise<SessionUser | null> {
  const row = await sqlOne<{
    id: string;
    email: string;
    username: string;
    display_name: string;
    onboarding_complete: boolean;
    is_demo: boolean;
  }>(
    `select u.id, u.email, u.username, u.display_name, u.onboarding_complete, u.is_demo
     from sessions s join users u on u.id = s.user_id
     where s.token_hash = $1 and s.expires_at > now() and u.deleted_at is null`,
    [sha256(token)],
  );
  return row ? mapUser(row) : null;
}

export async function logoutSession(token: string) {
  await sql(`delete from sessions where token_hash = $1`, [sha256(token)]);
}

export async function getUserById(id: string) {
  const row = await sqlOne<{
    id: string;
    email: string;
    username: string;
    display_name: string;
    onboarding_complete: boolean;
    is_demo: boolean;
  }>(
    `select id, email, username, display_name, onboarding_complete, is_demo from users where id = $1 and deleted_at is null`,
    [id],
  );
  return row ? mapUser(row) : null;
}

export async function getProfile(userId: string) {
  return sqlOne<{
    user_id: string;
    bio: string;
    interests_json: string;
    avatar_hue: number;
    discoverable: boolean;
    public_published: boolean;
    public_fields_json: string;
    circle_interest_share: boolean;
  }>(`select * from user_profiles where user_id = $1`, [userId]);
}

export async function updateProfile(
  userId: string,
  patch: {
    displayName?: string;
    bio?: string;
    interests?: string[];
    discoverable?: boolean;
    circleInterestShare?: boolean;
  },
) {
  if (patch.displayName) {
    await sql(`update users set display_name = $2 where id = $1`, [userId, patch.displayName.trim()]);
  }
  const profile = await getProfile(userId);
  if (!profile) throw new HttpError(404, "Profile not found.");
  await sql(
    `update user_profiles set bio = $2, interests_json = $3, discoverable = $4, circle_interest_share = $5, updated_at = now()
     where user_id = $1`,
    [
      userId,
      patch.bio ?? profile.bio,
      JSON.stringify(patch.interests ?? JSON.parse(profile.interests_json || "[]")),
      patch.discoverable ?? profile.discoverable,
      patch.circleInterestShare ?? profile.circle_interest_share,
    ],
  );
  await audit(userId, "profile.update", "user", userId);
  return getProfile(userId);
}

export async function completeOnboarding(
  userId: string,
  input: { interests?: string[]; bio?: string; discoverable?: boolean },
) {
  await updateProfile(userId, input);
  await sql(`update users set onboarding_complete = true where id = $1`, [userId]);
  await audit(userId, "onboarding.complete", "user", userId);
}

export async function ensureAppSecret() {
  const existing = await sqlRaw<{ value: string }>(`select value from app_kv where key = 'session_pepper'`);
  if (existing[0]) return existing[0].value;
  const value = randomToken();
  await sqlRaw(`insert into app_kv (key, value) values ('session_pepper', $1) on conflict do nothing`, [value]);
  return value;
}
