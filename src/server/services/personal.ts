import { newId, parseJson } from "../crypto";
import { sql, sqlOne } from "../db";
import { HttpError } from "../http";
import { audit } from "../audit";
import { assertOwner } from "../privacy";
import { listInsights, listRecommendations, recomputeInsights } from "../intelligence";

export async function listJournal(ownerId: string, q?: string) {
  if (q?.trim()) {
    return sql(
      `select * from journal_entries where owner_id = $1 and (body ilike $2 or title ilike $2 or coalesce(transcript,'') ilike $2)
       order by created_at desc`,
      [ownerId, `%${q.trim()}%`],
    );
  }
  return sql(`select * from journal_entries where owner_id = $1 order by created_at desc`, [ownerId]);
}

export async function createJournal(
  ownerId: string,
  input: { title?: string; body?: string; mood?: string; entryKind?: string; transcript?: string; media?: { kind: string; mime: string; dataUrl: string }[] },
) {
  const body = (input.body || input.transcript || "").trim();
  if (!body && !(input.media && input.media.length)) throw new HttpError(400, "Write something or add a recording.");
  const id = newId();
  await sql(
    `insert into journal_entries (id, owner_id, title, body, mood, entry_kind, transcript)
     values ($1,$2,$3,$4,$5,$6,$7)`,
    [id, ownerId, input.title?.trim() || "", body, input.mood ?? null, input.entryKind || "text", input.transcript ?? null],
  );
  for (const media of input.media ?? []) {
    if (media.dataUrl.length > 700_000) throw new HttpError(400, "Media is too large for this release.");
    await sql(
      `insert into journal_media (id, owner_id, entry_id, media_kind, mime_type, data_url) values ($1,$2,$3,$4,$5,$6)`,
      [newId(), ownerId, id, media.kind, media.mime, media.dataUrl],
    );
  }
  await audit(ownerId, "journal.create", "journal_entry", id);
  await maybeMilestone(ownerId, "first_journal", "Wrote a first journal note");
  return getJournal(ownerId, id);
}

export async function getJournal(ownerId: string, id: string) {
  await assertOwner("journal_entries", id, ownerId);
  const entry = await sqlOne(`select * from journal_entries where id = $1`, [id]);
  const media = await sql(`select id, media_kind, mime_type, data_url from journal_media where entry_id = $1 and owner_id = $2`, [
    id,
    ownerId,
  ]);
  return { ...entry, media };
}

export async function updateJournal(ownerId: string, id: string, patch: { title?: string; body?: string; mood?: string }) {
  await assertOwner("journal_entries", id, ownerId);
  const current = await sqlOne<{ title: string; body: string; mood: string | null }>(`select title, body, mood from journal_entries where id = $1`, [id]);
  await sql(`update journal_entries set title = $2, body = $3, mood = $4, updated_at = now() where id = $1`, [
    id,
    patch.title ?? current?.title ?? "",
    patch.body ?? current?.body ?? "",
    patch.mood ?? current?.mood ?? null,
  ]);
  await audit(ownerId, "journal.update", "journal_entry", id);
  return getJournal(ownerId, id);
}

export async function deleteJournal(ownerId: string, id: string) {
  await assertOwner("journal_entries", id, ownerId);
  await sql(`delete from journal_media where entry_id = $1 and owner_id = $2`, [id, ownerId]);
  await sql(`delete from journal_entries where id = $1 and owner_id = $2`, [id, ownerId]);
  await audit(ownerId, "journal.delete", "journal_entry", id);
}

export async function listCheckins(ownerId: string) {
  return sql(`select * from daily_check_ins where owner_id = $1 order by day desc`, [ownerId]);
}

export async function saveCheckin(ownerId: string, input: { mood?: string; answers?: Record<string, string>; day?: string }) {
  const day = input.day || new Date().toISOString().slice(0, 10);
  const existing = await sqlOne<{ id: string }>(`select id from daily_check_ins where owner_id = $1 and day = $2`, [ownerId, day]);
  if (existing) {
    await sql(`update daily_check_ins set mood = $2, answers_json = $3 where id = $1`, [
      existing.id,
      input.mood ?? null,
      JSON.stringify(input.answers ?? {}),
    ]);
    await audit(ownerId, "checkin.update", "daily_check_in", existing.id);
    return sqlOne(`select * from daily_check_ins where id = $1`, [existing.id]);
  }
  const id = newId();
  await sql(`insert into daily_check_ins (id, owner_id, day, mood, answers_json) values ($1,$2,$3,$4,$5)`, [
    id,
    ownerId,
    day,
    input.mood ?? null,
    JSON.stringify(input.answers ?? {}),
  ]);
  await audit(ownerId, "checkin.create", "daily_check_in", id);
  return sqlOne(`select * from daily_check_ins where id = $1`, [id]);
}

export async function listGoals(ownerId: string) {
  return sql(`select * from personal_goals where owner_id = $1 order by created_at desc`, [ownerId]);
}

export async function createGoal(ownerId: string, input: { title: string; area?: string; details?: string }) {
  if (!input.title?.trim()) throw new HttpError(400, "Give the goal a title.");
  const id = newId();
  await sql(`insert into personal_goals (id, owner_id, title, area, details) values ($1,$2,$3,$4,$5)`, [
    id,
    ownerId,
    input.title.trim(),
    input.area || "general",
    input.details || "",
  ]);
  await audit(ownerId, "goal.create", "personal_goal", id);
  return sqlOne(`select * from personal_goals where id = $1`, [id]);
}

export async function updateGoal(ownerId: string, id: string, patch: { title?: string; details?: string; status?: string }) {
  await assertOwner("personal_goals", id, ownerId);
  const current = await sqlOne<{ title: string; details: string; status: string }>(`select title, details, status from personal_goals where id = $1`, [id]);
  await sql(`update personal_goals set title = $2, details = $3, status = $4, updated_at = now() where id = $1`, [
    id,
    patch.title ?? current?.title,
    patch.details ?? current?.details,
    patch.status ?? current?.status,
  ]);
  await audit(ownerId, "goal.update", "personal_goal", id);
  return sqlOne(`select * from personal_goals where id = $1`, [id]);
}

export async function listExperiments(ownerId: string) {
  const experiments = await sql<Record<string, unknown>>(`select * from personal_experiments where owner_id = $1 order by created_at desc`, [ownerId]);
  const result = [];
  for (const experiment of experiments) {
    const reflections = await sql(`select * from experiment_reflections where experiment_id = $1 order by created_at`, [experiment.id]);
    result.push({ ...experiment, reflections });
  }
  return result;
}

export async function createExperiment(
  ownerId: string,
  input: {
    hypothesis: string;
    activity: string;
    durationDays: number;
    supportingData?: string;
    successCriteria: string;
  },
) {
  if (!input.hypothesis?.trim() || !input.activity?.trim() || !input.successCriteria?.trim()) {
    throw new HttpError(400, "Hypothesis, activity, and success criteria are required.");
  }
  const days = Math.max(1, Math.min(90, Number(input.durationDays) || 7));
  const id = newId();
  const ends = new Date(Date.now() + days * 86400000).toISOString();
  await sql(
    `insert into personal_experiments (id, owner_id, hypothesis, activity, duration_days, supporting_data, success_criteria, ends_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [id, ownerId, input.hypothesis.trim(), input.activity.trim(), days, input.supportingData || "", input.successCriteria.trim(), ends],
  );
  await audit(ownerId, "experiment.create", "personal_experiment", id);
  return sqlOne(`select * from personal_experiments where id = $1`, [id]);
}

export async function updateExperiment(ownerId: string, id: string, patch: { status?: string; result?: string }) {
  await assertOwner("personal_experiments", id, ownerId);
  const current = await sqlOne<{ status: string; result: string | null }>(`select status, result from personal_experiments where id = $1`, [id]);
  await sql(`update personal_experiments set status = $2, result = $3 where id = $1`, [
    id,
    patch.status ?? current?.status,
    patch.result ?? current?.result,
  ]);
  if (patch.status === "completed") await maybeMilestone(ownerId, "experiment_complete", "Completed a Life Experiment");
  await audit(ownerId, "experiment.update", "personal_experiment", id);
  return sqlOne(`select * from personal_experiments where id = $1`, [id]);
}

export async function reflectExperiment(ownerId: string, id: string, input: { body: string; worthwhile?: boolean; result?: string }) {
  await assertOwner("personal_experiments", id, ownerId);
  if (!input.body?.trim()) throw new HttpError(400, "Write a short reflection.");
  const reflectionId = newId();
  await sql(`insert into experiment_reflections (id, owner_id, experiment_id, body, worthwhile) values ($1,$2,$3,$4,$5)`, [
    reflectionId,
    ownerId,
    id,
    input.body.trim(),
    input.worthwhile ?? null,
  ]);
  if (input.result) {
    await sql(`update personal_experiments set result = $2, status = 'completed' where id = $1`, [id, input.result]);
    await maybeMilestone(ownerId, "experiment_complete", "Completed a Life Experiment");
  }
  await audit(ownerId, "experiment.reflect", "personal_experiment", id);
  return listExperiments(ownerId);
}

export async function inviteToExperiment(ownerId: string, experimentId: string, username: string) {
  await assertOwner("personal_experiments", experimentId, ownerId);
  const invitee = await sqlOne<{ id: string }>(`select id from users where username = $1 and deleted_at is null`, [username.toLowerCase()]);
  if (!invitee) throw new HttpError(404, "User not found.");
  await sql(`insert into experiment_invites (id, experiment_id, owner_id, invitee_id) values ($1,$2,$3,$4)`, [
    newId(),
    experimentId,
    ownerId,
    invitee.id,
  ]);
  await sql(
    `insert into notifications (id, user_id, category, title, body, href) values ($1,$2,'experiments',$3,$4,'/experiments')`,
    [newId(), invitee.id, "Experiment invitation", "Someone invited you to try a Life Experiment. Participation is optional."],
  );
}

export async function homeDashboard(ownerId: string) {
  const [journal, goals, experiments, insights, recommendations, checkins, milestones] = await Promise.all([
    sql(`select id, title, body, mood, created_at from journal_entries where owner_id = $1 order by created_at desc limit 5`, [ownerId]),
    sql(`select * from personal_goals where owner_id = $1 and status = 'active' order by created_at desc limit 5`, [ownerId]),
    sql(`select * from personal_experiments where owner_id = $1 and status = 'active' order by created_at desc limit 5`, [ownerId]),
    listInsights(ownerId),
    listRecommendations(ownerId),
    sql(`select * from daily_check_ins where owner_id = $1 order by day desc limit 3`, [ownerId]),
    sql(`select * from milestones where owner_id = $1 order by created_at desc`, [ownerId]),
  ]);
  return { journal, goals, experiments, insights: insights.slice(0, 4), recommendations: recommendations.filter((r) => String((r as { status?: unknown }).status) === "open").slice(0, 4), checkins, milestones };
}

export async function refreshIntelligence(ownerId: string) {
  const result = await recomputeInsights(ownerId);
  await audit(ownerId, "insights.refresh", "personal_insight", undefined, { mode: result.mode });
  return result;
}

export async function correctInsight(ownerId: string, id: string, correction: string) {
  await assertOwner("personal_insights", id, ownerId);
  await sql(`update personal_insights set disputed = true, correction = $2 where id = $1`, [id, correction.trim()]);
  await audit(ownerId, "insight.correct", "personal_insight", id);
}

export async function respondRecommendation(ownerId: string, id: string, action: string, modifiedText?: string) {
  await assertOwner("personal_recommendations", id, ownerId);
  if (!["accept", "dismiss", "modify"].includes(action)) throw new HttpError(400, "Unknown action.");
  const status = action === "accept" ? "accepted" : action === "dismiss" ? "dismissed" : "modified";
  await sql(`update personal_recommendations set status = $2, modified_text = $3 where id = $1`, [id, status, modifiedText ?? null]);
  await audit(ownerId, `recommendation.${action}`, "personal_recommendation", id);
}

async function maybeMilestone(ownerId: string, code: string, title: string) {
  await sql(`insert into milestones (id, owner_id, code, title) values ($1,$2,$3,$4) on conflict (owner_id, code) do nothing`, [
    newId(),
    ownerId,
    code,
    title,
  ]);
}

export async function getPreferences(ownerId: string) {
  return sqlOne(`select * from user_preferences where user_id = $1`, [ownerId]);
}

export function publicizeInsight(row: Record<string, unknown>) {
  return { ...row, sources: parseJson(row.sources_json, []), evidence: parseJson(row.evidence_json, []) };
}
