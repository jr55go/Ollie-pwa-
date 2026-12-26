import { newId, parseJson } from "../crypto";
import { sql, sqlOne } from "../db";
import { HttpError } from "../http";
import { audit } from "../audit";
import { isBlocked } from "../privacy";
import { getProfile } from "./identity";

export async function exploreHome(userId: string) {
  const communities = await sql(`select * from public_communities order by created_at desc`);
  const events = await sql(`select * from public_events where published = true order by starts_at nulls last, created_at desc`);
  const activities = await sql(`select * from public_activities where published = true order by created_at desc`);
  const people = await sql(
    `select u.id, u.username, u.display_name, p.bio, p.interests_json
     from users u
     join user_profiles p on p.user_id = u.id
     join public_profiles pp on pp.user_id = u.id
     where pp.published_at is not null and u.deleted_at is null and u.id <> $1
     limit 30`,
    [userId],
  );
  const visiblePeople = [];
  for (const person of people) {
    if (!(await isBlocked(userId, person.id as string))) {
      visiblePeople.push({ ...person, interests: parseJson(person.interests_json, []) });
    }
  }
  return { communities, events, activities, people: visiblePeople };
}

export async function createCommunity(userId: string, input: { name: string; topic: string; description?: string }) {
  if (!input.name?.trim() || !input.topic?.trim()) throw new HttpError(400, "Name and topic are required.");
  const id = newId();
  await sql(`insert into public_communities (id, creator_id, name, topic, description) values ($1,$2,$3,$4,$5)`, [
    id,
    userId,
    input.name.trim(),
    input.topic.trim(),
    input.description || "",
  ]);
  await sql(`insert into community_members (community_id, user_id, role) values ($1,$2,'admin')`, [id, userId]);
  await audit(userId, "community.create", "public_community", id);
  return getCommunity(id);
}

export async function getCommunity(id: string) {
  const community = await sqlOne(`select * from public_communities where id = $1`, [id]);
  if (!community) throw new HttpError(404, "Community not found.");
  const posts = await sql(
    `select p.*, u.username, u.display_name from community_posts p join users u on u.id = p.author_id
     where p.community_id = $1 order by p.created_at desc`,
    [id],
  );
  const members = await sql(
    `select u.id, u.username, u.display_name, m.role from community_members m join users u on u.id = m.user_id where m.community_id = $1`,
    [id],
  );
  return { community, posts, members };
}

export async function joinCommunity(userId: string, communityId: string) {
  const community = await sqlOne(`select id from public_communities where id = $1`, [communityId]);
  if (!community) throw new HttpError(404, "Community not found.");
  await sql(`insert into community_members (community_id, user_id) values ($1,$2) on conflict do nothing`, [communityId, userId]);
  await audit(userId, "community.join", "public_community", communityId);
  return getCommunity(communityId);
}

export async function postToCommunity(userId: string, communityId: string, body: string) {
  const member = await sqlOne(`select 1 from community_members where community_id = $1 and user_id = $2`, [communityId, userId]);
  if (!member) throw new HttpError(403, "Join the community before posting.");
  if (!body.trim()) throw new HttpError(400, "Write a post.");
  const id = newId();
  await sql(`insert into community_posts (id, community_id, author_id, body) values ($1,$2,$3,$4)`, [id, communityId, userId, body.trim()]);
  await audit(userId, "community.post", "community_post", id);
  return getCommunity(communityId);
}

export async function publishProfile(userId: string, publish: boolean) {
  const profile = await getProfile(userId);
  const user = await sqlOne<{ display_name: string; username: string }>(`select display_name, username from users where id = $1`, [userId]);
  if (!profile || !user) throw new HttpError(404, "Profile not found.");
  if (publish) {
    const snapshot = {
      username: user.username,
      displayName: user.display_name,
      bio: profile.bio,
      interests: parseJson(profile.interests_json, []),
    };
    await sql(`update user_profiles set public_published = true where user_id = $1`, [userId]);
    await sql(
      `insert into public_profiles (user_id, published_at, snapshot_json) values ($1, now(), $2)
       on conflict (user_id) do update set published_at = now(), snapshot_json = excluded.snapshot_json`,
      [userId, JSON.stringify(snapshot)],
    );
    await audit(userId, "profile.publish", "public_profile", userId);
  } else {
    await sql(`update user_profiles set public_published = false where user_id = $1`, [userId]);
    await sql(`update public_profiles set published_at = null where user_id = $1`, [userId]);
    await audit(userId, "profile.unpublish", "public_profile", userId);
  }
}

export async function createEvent(
  userId: string,
  input: { title: string; description?: string; startsAt?: string; location?: string; communityId?: string },
) {
  if (!input.title?.trim()) throw new HttpError(400, "Name the event.");
  const id = newId();
  await sql(
    `insert into public_events (id, creator_id, community_id, title, description, starts_at, location, published)
     values ($1,$2,$3,$4,$5,$6,$7,true)`,
    [id, userId, input.communityId ?? null, input.title.trim(), input.description || "", input.startsAt || null, input.location || ""],
  );
  await audit(userId, "event.publish", "public_event", id);
  return sqlOne(`select * from public_events where id = $1`, [id]);
}

export async function createPublicActivity(userId: string, input: { title: string; description?: string; topic?: string }) {
  if (!input.title?.trim()) throw new HttpError(400, "Name the activity.");
  const id = newId();
  await sql(`insert into public_activities (id, creator_id, title, description, topic, published) values ($1,$2,$3,$4,$5,true)`, [
    id,
    userId,
    input.title.trim(),
    input.description || "",
    input.topic || "general",
  ]);
  return sqlOne(`select * from public_activities where id = $1`, [id]);
}
