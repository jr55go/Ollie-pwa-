import { newId, randomToken, sha256 } from "../crypto";
import { sql, sqlOne } from "../db";
import { HttpError } from "../http";
import { audit } from "../audit";
import { areFriends, circlePermission, isBlocked, requireCircleMember, requireCircleRole } from "../privacy";

async function notify(userId: string, category: string, title: string, body: string, href?: string) {
  await sql(`insert into notifications (id, user_id, category, title, body, href) values ($1,$2,$3,$4,$5,$6)`, [
    newId(),
    userId,
    category,
    title,
    body,
    href ?? null,
  ]);
}

export async function searchUsers(actorId: string, q: string) {
  const query = q.trim().toLowerCase();
  if (query.length < 2) return [];
  const rows = await sql<{
    id: string;
    username: string;
    display_name: string;
    discoverable: boolean;
  }>(
    `select u.id, u.username, u.display_name, p.discoverable
     from users u join user_profiles p on p.user_id = u.id
     where u.deleted_at is null and u.id <> $1
       and (u.username like $2 or (p.discoverable = true and lower(u.display_name) like $2))
     limit 20`,
    [actorId, `%${query}%`],
  );
  const visible = [];
  for (const row of rows) {
    if (!(await isBlocked(actorId, row.id))) visible.push(row);
  }
  return visible;
}

export async function listFriends(userId: string) {
  const friends = await sql(
    `select u.id, u.username, u.display_name
     from friendships f
     join users u on u.id = case when f.user_a = $1 then f.user_b else f.user_a end
     where (f.user_a = $1 or f.user_b = $1) and u.deleted_at is null`,
    [userId],
  );
  const incoming = await sql(
    `select r.id, r.created_at, u.id as user_id, u.username, u.display_name
     from friend_requests r join users u on u.id = r.from_user_id
     where r.to_user_id = $1 and r.status = 'pending'`,
    [userId],
  );
  const outgoing = await sql(
    `select r.id, r.created_at, u.id as user_id, u.username, u.display_name
     from friend_requests r join users u on u.id = r.to_user_id
     where r.from_user_id = $1 and r.status = 'pending'`,
    [userId],
  );
  const blocks = await sql(
    `select u.id, u.username, u.display_name from blocked_users b join users u on u.id = b.blocked_id where b.blocker_id = $1`,
    [userId],
  );
  return { friends, incoming, outgoing, blocks };
}

export async function sendFriendRequest(fromId: string, username: string) {
  const target = await sqlOne<{ id: string }>(`select id from users where username = $1 and deleted_at is null`, [username.toLowerCase()]);
  if (!target) throw new HttpError(404, "No user with that username.");
  if (target.id === fromId) throw new HttpError(400, "You cannot friend yourself.");
  if (await isBlocked(fromId, target.id)) throw new HttpError(403, "This request cannot be sent.");
  if (await areFriends(fromId, target.id)) throw new HttpError(409, "You are already friends.");
  const existing = await sqlOne(
    `select id from friend_requests where status = 'pending' and ((from_user_id = $1 and to_user_id = $2) or (from_user_id = $2 and to_user_id = $1))`,
    [fromId, target.id],
  );
  if (existing) throw new HttpError(409, "A request is already pending.");
  const id = newId();
  await sql(`insert into friend_requests (id, from_user_id, to_user_id) values ($1,$2,$3)`, [id, fromId, target.id]);
  await notify(target.id, "friends", "Friend request", "Someone sent you a friend request.", "/friends");
  await audit(fromId, "friend.request", "friend_request", id);
  return { id };
}

export async function actOnFriendRequest(userId: string, requestId: string, action: string) {
  const row = await sqlOne<{ id: string; from_user_id: string; to_user_id: string; status: string }>(
    `select * from friend_requests where id = $1`,
    [requestId],
  );
  if (!row || row.status !== "pending") throw new HttpError(404, "Request not found.");
  if (action === "cancel") {
    if (row.from_user_id !== userId) throw new HttpError(403, "Only the sender can cancel.");
    await sql(`update friend_requests set status = 'cancelled' where id = $1`, [requestId]);
  } else if (action === "decline") {
    if (row.to_user_id !== userId) throw new HttpError(403, "Only the recipient can decline.");
    await sql(`update friend_requests set status = 'declined' where id = $1`, [requestId]);
  } else if (action === "accept") {
    if (row.to_user_id !== userId) throw new HttpError(403, "Only the recipient can accept.");
    await sql(`update friend_requests set status = 'accepted' where id = $1`, [requestId]);
    const [a, b] = row.from_user_id < row.to_user_id ? [row.from_user_id, row.to_user_id] : [row.to_user_id, row.from_user_id];
    await sql(`insert into friendships (id, user_a, user_b) values ($1,$2,$3) on conflict do nothing`, [newId(), a, b]);
    await notify(row.from_user_id, "friends", "Friend request accepted", "You are now connected.", "/friends");
  } else {
    throw new HttpError(400, "Unknown action.");
  }
  await audit(userId, `friend.${action}`, "friend_request", requestId);
}

export async function removeFriend(userId: string, otherId: string) {
  const [a, b] = userId < otherId ? [userId, otherId] : [otherId, userId];
  await sql(`delete from friendships where user_a = $1 and user_b = $2`, [a, b]);
  await audit(userId, "friend.remove", "user", otherId);
}

export async function blockUser(userId: string, otherId: string) {
  if (userId === otherId) throw new HttpError(400, "You cannot block yourself.");
  await sql(`insert into blocked_users (blocker_id, blocked_id) values ($1,$2) on conflict do nothing`, [userId, otherId]);
  await removeFriend(userId, otherId);
  await audit(userId, "user.block", "user", otherId);
}

export async function reportTarget(userId: string, targetType: string, targetId: string, reason: string) {
  if (!reason.trim()) throw new HttpError(400, "Add a reason.");
  const id = newId();
  await sql(`insert into reports (id, reporter_id, target_type, target_id, reason) values ($1,$2,$3,$4,$5)`, [
    id,
    userId,
    targetType,
    targetId,
    reason.trim(),
  ]);
  await audit(userId, "report.create", targetType, targetId);
  return { id };
}

export async function createInvitation(
  userId: string,
  input: { kind?: string; circleId?: string; expiresInHours?: number; maxUses?: number },
) {
  if (input.circleId) await requireCircleRole(input.circleId, userId, ["owner", "admin"]);
  const token = randomToken(16);
  const id = newId();
  const expires = input.expiresInHours ? new Date(Date.now() + input.expiresInHours * 3600000).toISOString() : null;
  await sql(
    `insert into invitations (id, creator_id, token_hash, kind, circle_id, expires_at, max_uses) values ($1,$2,$3,$4,$5,$6,$7)`,
    [id, userId, sha256(token), input.kind || (input.circleId ? "circle" : "friend"), input.circleId ?? null, expires, input.maxUses ?? 10],
  );
  await audit(userId, "invitation.create", "invitation", id);
  return { id, token, path: `/invite/${token}` };
}

export async function listInvitations(userId: string) {
  return sql(
    `select id, kind, circle_id, expires_at, max_uses, use_count, revoked_at, created_at from invitations where creator_id = $1 order by created_at desc`,
    [userId],
  );
}

export async function revokeInvitation(userId: string, id: string) {
  const row = await sqlOne<{ creator_id: string }>(`select creator_id from invitations where id = $1`, [id]);
  if (!row || row.creator_id !== userId) throw new HttpError(404, "Invitation not found.");
  await sql(`update invitations set revoked_at = now() where id = $1`, [id]);
  await audit(userId, "invitation.revoke", "invitation", id);
}

export async function acceptInvitation(userId: string, token: string) {
  const row = await sqlOne<{
    id: string;
    creator_id: string;
    kind: string;
    circle_id: string | null;
    expires_at: string | null;
    max_uses: number | null;
    use_count: number;
    revoked_at: string | null;
  }>(`select * from invitations where token_hash = $1`, [sha256(token)]);
  if (!row) throw new HttpError(404, "Invitation not found.");
  if (row.revoked_at) throw new HttpError(410, "This invitation was revoked.");
  if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) throw new HttpError(410, "This invitation expired.");
  if (row.max_uses != null && row.use_count >= row.max_uses) throw new HttpError(410, "This invitation has no uses left.");
  if (row.creator_id === userId) throw new HttpError(400, "You cannot accept your own invitation.");
  if (row.kind === "circle" && row.circle_id) {
    await sql(
      `insert into circle_members (circle_id, user_id, role, status) values ($1,$2,'member','active')
       on conflict (circle_id, user_id) do update set status = 'active'`,
      [row.circle_id, userId],
    );
  } else {
    const [a, b] = row.creator_id < userId ? [row.creator_id, userId] : [userId, row.creator_id];
    await sql(`insert into friendships (id, user_a, user_b) values ($1,$2,$3) on conflict do nothing`, [newId(), a, b]);
  }
  await sql(`update invitations set use_count = use_count + 1 where id = $1`, [row.id]);
  await audit(userId, "invitation.accept", "invitation", row.id);
  return { kind: row.kind, circleId: row.circle_id };
}

export async function listCircles(userId: string) {
  return sql(
    `select c.*, m.role,
      (select count(*) from circle_members cm where cm.circle_id = c.id and cm.status = 'active') as member_count,
      (select body from circle_messages msg where msg.circle_id = c.id order by created_at desc limit 1) as last_message
     from circles c join circle_members m on m.circle_id = c.id
     where m.user_id = $1 and m.status = 'active'
     order by c.created_at desc`,
    [userId],
  );
}

export async function createCircle(userId: string, input: { name: string; description?: string }) {
  if (!input.name?.trim()) throw new HttpError(400, "Name the circle.");
  const id = newId();
  await sql(`insert into circles (id, owner_id, name, description) values ($1,$2,$3,$4)`, [
    id,
    userId,
    input.name.trim(),
    input.description || "",
  ]);
  await sql(`insert into circle_members (circle_id, user_id, role) values ($1,$2,'owner')`, [id, userId]);
  for (const role of ["owner", "admin", "member", "guest"]) {
    await sql(
      `insert into circle_permissions (circle_id, role, can_post, can_invite, can_use_ai) values ($1,$2,$3,$4,$5)`,
      [id, role, role !== "guest", role === "owner" || role === "admin", role !== "guest"],
    );
  }
  await audit(userId, "circle.create", "circle", id);
  return getCircle(userId, id);
}

export async function getCircle(userId: string, circleId: string) {
  const membership = await requireCircleMember(circleId, userId);
  const circle = await sqlOne(`select * from circles where id = $1`, [circleId]);
  const members = await sql(
    `select u.id, u.username, u.display_name, m.role, m.status
     from circle_members m join users u on u.id = m.user_id
     where m.circle_id = $1`,
    [circleId],
  );
  const permissions = await sql(`select * from circle_permissions where circle_id = $1`, [circleId]);
  return { circle, membership, members, permissions };
}

export async function updateCircle(userId: string, circleId: string, patch: { name?: string; description?: string; approvalRequired?: boolean }) {
  await requireCircleRole(circleId, userId, ["owner", "admin"]);
  const current = await sqlOne<{ name: string; description: string; approval_required: boolean }>(`select name, description, approval_required from circles where id = $1`, [
    circleId,
  ]);
  await sql(`update circles set name = $2, description = $3, approval_required = $4 where id = $1`, [
    circleId,
    patch.name ?? current?.name,
    patch.description ?? current?.description,
    patch.approvalRequired ?? current?.approval_required,
  ]);
  await audit(userId, "circle.update", "circle", circleId);
  return getCircle(userId, circleId);
}

export async function addCircleMember(userId: string, circleId: string, username: string, role = "member") {
  const membership = await requireCircleMember(circleId, userId);
  const perms = await circlePermission(circleId, membership.role);
  if (!perms.can_invite && membership.role !== "owner" && membership.role !== "admin") {
    throw new HttpError(403, "You cannot invite people to this circle.");
  }
  const target = await sqlOne<{ id: string }>(`select id from users where username = $1 and deleted_at is null`, [username.toLowerCase()]);
  if (!target) throw new HttpError(404, "User not found.");
  const circle = await sqlOne<{ approval_required: boolean }>(`select approval_required from circles where id = $1`, [circleId]);
  const status = circle?.approval_required && membership.role === "member" ? "pending" : "active";
  await sql(
    `insert into circle_members (circle_id, user_id, role, status) values ($1,$2,$3,$4)
     on conflict (circle_id, user_id) do update set status = excluded.status, role = excluded.role`,
    [circleId, target.id, ["admin", "member", "guest"].includes(role) ? role : "member", status],
  );
  await notify(target.id, "circles", "Circle invitation", "You were added to a circle.", `/circles/${circleId}`);
  await audit(userId, "circle.member.add", "circle", circleId, { target: target.id });
  return getCircle(userId, circleId);
}

export async function updateCircleMember(userId: string, circleId: string, targetId: string, patch: { role?: string; remove?: boolean }) {
  await requireCircleRole(circleId, userId, ["owner", "admin"]);
  if (patch.remove) {
    await sql(`delete from circle_members where circle_id = $1 and user_id = $2 and role <> 'owner'`, [circleId, targetId]);
  } else if (patch.role) {
    await sql(`update circle_members set role = $3 where circle_id = $1 and user_id = $2 and role <> 'owner'`, [circleId, targetId, patch.role]);
  }
  await audit(userId, "circle.member.update", "circle", circleId, { targetId, ...patch });
  return getCircle(userId, circleId);
}

export async function listMessages(userId: string, circleId: string, after?: string) {
  await requireCircleMember(circleId, userId);
  const rows = after
    ? await sql(
        `select m.*, u.username, u.display_name from circle_messages m join users u on u.id = m.author_id
         where m.circle_id = $1 and m.created_at > $2 order by m.created_at`,
        [circleId, after],
      )
    : await sql(
        `select m.*, u.username, u.display_name from circle_messages m join users u on u.id = m.author_id
         where m.circle_id = $1 order by m.created_at`,
        [circleId],
      );
  const result = [];
  for (const row of rows) {
    const reactions = await sql(`select user_id, emoji from circle_message_reactions where message_id = $1`, [row.id]);
    result.push({ ...row, reactions });
  }
  return result;
}

export async function postMessage(
  userId: string,
  circleId: string,
  input: { body?: string; replyToId?: string; mentions?: string[]; mediaUrl?: string; mediaKind?: string },
) {
  const membership = await requireCircleMember(circleId, userId);
  const perms = await circlePermission(circleId, membership.role);
  if (!perms.can_post) throw new HttpError(403, "Guests cannot post in this circle.");
  if (!input.body?.trim() && !input.mediaUrl) throw new HttpError(400, "Write a message or attach media.");
  if (input.mediaUrl && input.mediaUrl.length > 700_000) throw new HttpError(400, "Attachment is too large.");
  const id = newId();
  await sql(
    `insert into circle_messages (id, circle_id, author_id, body, reply_to_id, mentions_json, media_url, media_kind)
     values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [id, circleId, userId, input.body?.trim() || "", input.replyToId ?? null, JSON.stringify(input.mentions ?? []), input.mediaUrl ?? null, input.mediaKind ?? null],
  );
  const members = await sql<{ user_id: string }>(`select user_id from circle_members where circle_id = $1 and status = 'active' and user_id <> $2`, [
    circleId,
    userId,
  ]);
  for (const member of members) {
    await notify(member.user_id, "messages", "New circle message", (input.body || "Shared media").slice(0, 80), `/circles/${circleId}`);
  }
  for (const mention of input.mentions ?? []) {
    const mentioned = await sqlOne<{ id: string }>(`select id from users where username = $1`, [mention.toLowerCase()]);
    if (mentioned) await notify(mentioned.id, "mentions", "You were mentioned", input.body?.slice(0, 80) || "Mention", `/circles/${circleId}`);
  }
  await audit(userId, "circle.message", "circle", circleId, { messageId: id });
  return sqlOne(`select * from circle_messages where id = $1`, [id]);
}

export async function reactToMessage(userId: string, circleId: string, messageId: string, emoji: string) {
  await requireCircleMember(circleId, userId);
  const message = await sqlOne(`select id from circle_messages where id = $1 and circle_id = $2`, [messageId, circleId]);
  if (!message) throw new HttpError(404, "Message not found.");
  await sql(
    `insert into circle_message_reactions (message_id, user_id, emoji) values ($1,$2,$3) on conflict do nothing`,
    [messageId, userId, emoji || "👍"],
  );
}

export async function listPolls(userId: string, circleId: string) {
  await requireCircleMember(circleId, userId);
  const polls = await sql<Record<string, unknown>>(`select * from circle_polls where circle_id = $1 order by created_at desc`, [circleId]);
  const result = [];
  for (const poll of polls) {
    const options = await sql<{ id: string; label: string }>(`select id, label from circle_poll_options where poll_id = $1`, [poll.id]);
    const votes = await sql<{ option_id: string; user_id: string }>(`select option_id, user_id from circle_votes where poll_id = $1`, [poll.id]);
    result.push({
      ...poll,
      options: options.map((option) => ({ ...option, votes: votes.filter((v) => v.option_id === option.id).length })),
      myVote: votes.find((v) => v.user_id === userId)?.option_id ?? null,
    });
  }
  return result;
}

export async function createPoll(userId: string, circleId: string, question: string, options: string[]) {
  const membership = await requireCircleMember(circleId, userId);
  const perms = await circlePermission(circleId, membership.role);
  if (!perms.can_post) throw new HttpError(403, "You cannot create a poll here.");
  if (!question.trim() || options.filter((o) => o.trim()).length < 2) throw new HttpError(400, "Need a question and two options.");
  const id = newId();
  await sql(`insert into circle_polls (id, circle_id, author_id, question) values ($1,$2,$3,$4)`, [id, circleId, userId, question.trim()]);
  for (const option of options.filter((o) => o.trim())) {
    await sql(`insert into circle_poll_options (id, poll_id, label) values ($1,$2,$3)`, [newId(), id, option.trim()]);
  }
  await audit(userId, "circle.poll.create", "circle_poll", id);
  return listPolls(userId, circleId);
}

export async function votePoll(userId: string, circleId: string, pollId: string, optionId: string) {
  await requireCircleMember(circleId, userId);
  const poll = await sqlOne<{ circle_id: string; closed: boolean }>(`select circle_id, closed from circle_polls where id = $1`, [pollId]);
  if (!poll || poll.circle_id !== circleId) throw new HttpError(404, "Poll not found.");
  if (poll.closed) throw new HttpError(400, "This poll is closed.");
  await sql(
    `insert into circle_votes (poll_id, option_id, user_id) values ($1,$2,$3)
     on conflict (poll_id, user_id) do update set option_id = excluded.option_id`,
    [pollId, optionId, userId],
  );
  return listPolls(userId, circleId);
}

export async function listActivities(userId: string, circleId: string) {
  await requireCircleMember(circleId, userId);
  return sql(`select * from circle_activities where circle_id = $1 order by created_at desc`, [circleId]);
}

export async function createActivity(
  userId: string,
  circleId: string,
  input: { title: string; description?: string; startsAt?: string; location?: string; budget?: string },
) {
  await requireCircleMember(circleId, userId);
  if (!input.title?.trim()) throw new HttpError(400, "Name the activity.");
  const id = newId();
  await sql(
    `insert into circle_activities (id, circle_id, author_id, title, description, starts_at, location, budget)
     values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [id, circleId, userId, input.title.trim(), input.description || "", input.startsAt || null, input.location || "", input.budget || ""],
  );
  await audit(userId, "circle.activity.create", "circle_activity", id);
  return listActivities(userId, circleId);
}

export async function updateActivity(userId: string, circleId: string, activityId: string, status: string) {
  await requireCircleMember(circleId, userId);
  await sql(`update circle_activities set status = $3 where id = $1 and circle_id = $2`, [activityId, circleId, status]);
  return listActivities(userId, circleId);
}

export async function listCircleGoals(userId: string, circleId: string) {
  await requireCircleMember(circleId, userId);
  return sql(`select * from circle_goals where circle_id = $1 order by created_at desc`, [circleId]);
}

export async function createCircleGoal(userId: string, circleId: string, title: string, details?: string) {
  await requireCircleMember(circleId, userId);
  await sql(`insert into circle_goals (id, circle_id, author_id, title, details) values ($1,$2,$3,$4,$5)`, [
    newId(),
    circleId,
    userId,
    title.trim(),
    details || "",
  ]);
  return listCircleGoals(userId, circleId);
}

export async function listChallenges(userId: string, circleId: string) {
  await requireCircleMember(circleId, userId);
  return sql(`select * from circle_challenges where circle_id = $1 order by created_at desc`, [circleId]);
}

export async function createChallenge(userId: string, circleId: string, title: string, details?: string) {
  await requireCircleMember(circleId, userId);
  await sql(`insert into circle_challenges (id, circle_id, author_id, title, details) values ($1,$2,$3,$4,$5)`, [
    newId(),
    circleId,
    userId,
    title.trim(),
    details || "",
  ]);
  return listChallenges(userId, circleId);
}

export async function shareWithCircle(userId: string, circleId: string, resourceType: string, resourceId: string) {
  await requireCircleMember(circleId, userId);
  if (resourceType === "goal") {
    const goal = await sqlOne<{ owner_id: string }>(`select owner_id from personal_goals where id = $1`, [resourceId]);
    if (!goal || goal.owner_id !== userId) throw new HttpError(404, "Goal not found.");
  } else if (resourceType === "experiment") {
    const experiment = await sqlOne<{ owner_id: string }>(`select owner_id from personal_experiments where id = $1`, [resourceId]);
    if (!experiment || experiment.owner_id !== userId) throw new HttpError(404, "Experiment not found.");
  } else {
    throw new HttpError(400, "Only goals and experiments can be shared.");
  }
  await sql(
    `insert into circle_shares (id, circle_id, owner_id, resource_type, resource_id) values ($1,$2,$3,$4,$5)
     on conflict do nothing`,
    [newId(), circleId, userId, resourceType, resourceId],
  );
  await sql(
    `insert into data_permissions (id, owner_id, resource_type, resource_id, grantee_type, grantee_id)
     values ($1,$2,$3,$4,'circle',$5)`,
    [newId(), userId, resourceType, resourceId, circleId],
  );
  await audit(userId, "share.create", resourceType, resourceId, { circleId });
}

export async function revokeShare(userId: string, circleId: string, resourceType: string, resourceId: string) {
  await sql(`delete from circle_shares where circle_id = $1 and owner_id = $2 and resource_type = $3 and resource_id = $4`, [
    circleId,
    userId,
    resourceType,
    resourceId,
  ]);
  await sql(
    `update data_permissions set revoked_at = now() where owner_id = $1 and resource_type = $2 and resource_id = $3 and grantee_id = $4 and revoked_at is null`,
    [userId, resourceType, resourceId, circleId],
  );
  await audit(userId, "share.revoke", resourceType, resourceId, { circleId });
}

export async function listShares(userId: string, circleId: string) {
  await requireCircleMember(circleId, userId);
  return sql(`select * from circle_shares where circle_id = $1`, [circleId]);
}
