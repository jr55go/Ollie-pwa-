import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { databaseKind, ready, sqlOne } from "@/server/db";
import { probeDgx } from "@/server/dgx";
import {
  clearSessionCookie,
  errorResponse,
  HttpError,
  json,
  rateLimit,
  readBody,
  requireUser,
  sessionCookie,
} from "@/server/http";
import { answerCircle, answerPersonal } from "@/server/intelligence";
import {
  completeOnboarding,
  getProfile,
  loginDemo,
  loginUser,
  logoutSession,
  registerUser,
  updateProfile,
} from "@/server/services/identity";
import {
  correctInsight,
  createExperiment,
  createGoal,
  createJournal,
  deleteJournal,
  getJournal,
  homeDashboard,
  inviteToExperiment,
  listCheckins,
  listExperiments,
  listGoals,
  listJournal,
  refreshIntelligence,
  reflectExperiment,
  respondRecommendation,
  saveCheckin,
  updateExperiment,
  updateGoal,
  updateJournal,
} from "@/server/services/personal";
import { listInsights, listRecommendations } from "@/server/intelligence";
import {
  acceptInvitation,
  actOnFriendRequest,
  addCircleMember,
  blockUser,
  createActivity,
  createChallenge,
  createCircle,
  createCircleGoal,
  createInvitation,
  createPoll,
  getCircle,
  listActivities,
  listChallenges,
  listCircleGoals,
  listCircles,
  listFriends,
  listInvitations,
  listMessages,
  listPolls,
  listShares,
  postMessage,
  reactToMessage,
  removeFriend,
  reportTarget,
  revokeInvitation,
  revokeShare,
  searchUsers,
  sendFriendRequest,
  shareWithCircle,
  updateActivity,
  updateCircle,
  updateCircleMember,
  votePoll,
} from "@/server/services/social";
import {
  createCommunity,
  createEvent,
  createPublicActivity,
  exploreHome,
  getCommunity,
  joinCommunity,
  postToCommunity,
  publishProfile,
} from "@/server/services/explore";
import {
  connectProvider,
  disconnectProvider,
  importManual,
  listConnections,
  syncProvider,
} from "@/server/services/connectors";
import {
  auditLog,
  deleteAccount,
  exportData,
  listNotifications,
  markNotificationsRead,
  privacyOverview,
  updateNotificationPrefs,
  updatePrivacy,
} from "@/server/services/privacyCenter";
import { parseJson } from "@/server/crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ slug: string[] }> };

async function handle(request: Request, slug: string[]) {
  await ready();
  const method = request.method.toUpperCase();
  const path = slug.join("/");
  const url = new URL(request.url);

  if (path === "system/health" && method === "GET") {
    await sqlOne(`select 1 as ok`);
    return json({ ok: true, database: databaseKind() });
  }
  if (path === "system/dgx-status" && method === "GET") {
    return json(await probeDgx());
  }

  if (path === "auth/register" && method === "POST") {
    rateLimit(`register:${request.headers.get("x-forwarded-for") || "local"}`, 10);
    const body = await readBody<{ email: string; password: string; username: string; displayName: string }>(request);
    const session = await registerUser(body);
    const response = json({ user: session.user });
    response.cookies.set(sessionCookie(session.token));
    return response;
  }
  if (path === "auth/login" && method === "POST") {
    rateLimit(`login:${request.headers.get("x-forwarded-for") || "local"}`, 20);
    const body = await readBody<{ email: string; password: string }>(request);
    const session = await loginUser(body.email, body.password);
    const response = json({ user: session.user });
    response.cookies.set(sessionCookie(session.token));
    return response;
  }
  if (path === "auth/demo" && method === "POST") {
    const body = await readBody<{ username: string }>(request);
    const session = await loginDemo(body.username);
    const response = json({ user: session.user });
    response.cookies.set(sessionCookie(session.token));
    return response;
  }
  if (path === "auth/logout" && method === "POST") {
    const token = (await cookies()).get("ollie_session")?.value || (await cookies()).get("olmec_session")?.value;
    if (token) await logoutSession(token);
    const response = json({ ok: true });
    response.cookies.set(clearSessionCookie());
    response.cookies.set({ ...clearSessionCookie(), name: "olmec_session" });
    return response;
  }
  if (path === "auth/me" && method === "GET") {
    const user = await requireUser();
    const profile = await getProfile(user.id);
    return json({
      user,
      profile: profile
        ? { ...profile, interests: parseJson(profile.interests_json, []), publicFields: parseJson(profile.public_fields_json, {}) }
        : null,
    });
  }

  if (path.startsWith("invites/") && path.endsWith("/accept") && method === "POST") {
    const user = await requireUser();
    const token = slug[1];
    return json(await acceptInvitation(user.id, token));
  }

  const user = await requireUser();

  if (path === "profile" && method === "PATCH") {
    const body = await readBody<{ displayName?: string; bio?: string; interests?: string[]; discoverable?: boolean; circleInterestShare?: boolean }>(request);
    return json(await updateProfile(user.id, body));
  }
  if (path === "onboarding" && method === "POST") {
    const body = await readBody<{ interests?: string[]; bio?: string; discoverable?: boolean }>(request);
    await completeOnboarding(user.id, body);
    return json({ ok: true });
  }
  if (path === "home" && method === "GET") return json(await homeDashboard(user.id));

  if (path === "journal" && method === "GET") return json(await listJournal(user.id, url.searchParams.get("q") || undefined));
  if (path === "journal" && method === "POST") return json(await createJournal(user.id, await readBody(request)));
  if (slug[0] === "journal" && slug[1] && method === "GET") return json(await getJournal(user.id, slug[1]));
  if (slug[0] === "journal" && slug[1] && method === "PATCH") return json(await updateJournal(user.id, slug[1], await readBody(request)));
  if (slug[0] === "journal" && slug[1] && method === "DELETE") {
    await deleteJournal(user.id, slug[1]);
    return json({ ok: true });
  }

  if (path === "checkins" && method === "GET") return json(await listCheckins(user.id));
  if (path === "checkins" && method === "POST") return json(await saveCheckin(user.id, await readBody(request)));
  if (path === "goals" && method === "GET") return json(await listGoals(user.id));
  if (path === "goals" && method === "POST") return json(await createGoal(user.id, await readBody(request)));
  if (slug[0] === "goals" && slug[1] && method === "PATCH") return json(await updateGoal(user.id, slug[1], await readBody(request)));

  if (path === "insights" && method === "GET") return json(await listInsights(user.id));
  if (path === "insights/refresh" && method === "POST") return json(await refreshIntelligence(user.id));
  if (slug[0] === "insights" && slug[2] === "correct" && method === "POST") {
    const body = await readBody<{ correction: string }>(request);
    await correctInsight(user.id, slug[1], body.correction || "");
    return json({ ok: true });
  }
  if (path === "recommendations" && method === "GET") return json(await listRecommendations(user.id));
  if (slug[0] === "recommendations" && slug[1] && method === "POST") {
    const body = await readBody<{ action: string; modifiedText?: string }>(request);
    await respondRecommendation(user.id, slug[1], body.action, body.modifiedText);
    return json({ ok: true });
  }

  if (path === "experiments" && method === "GET") return json(await listExperiments(user.id));
  if (path === "experiments" && method === "POST") return json(await createExperiment(user.id, await readBody(request)));
  if (slug[0] === "experiments" && slug[1] && !slug[2] && method === "PATCH") {
    return json(await updateExperiment(user.id, slug[1], await readBody(request)));
  }
  if (slug[0] === "experiments" && slug[2] === "reflect" && method === "POST") {
    return json(await reflectExperiment(user.id, slug[1], await readBody(request)));
  }
  if (slug[0] === "experiments" && slug[2] === "invite" && method === "POST") {
    const body = await readBody<{ username: string }>(request);
    await inviteToExperiment(user.id, slug[1], body.username);
    return json({ ok: true });
  }

  if (path === "assistant" && method === "POST") {
    const body = await readBody<{ message: string }>(request);
    return json(await answerPersonal(user.id, body.message || ""));
  }

  if (path === "friends" && method === "GET") return json(await listFriends(user.id));
  if (path === "friends/search" && method === "GET") return json(await searchUsers(user.id, url.searchParams.get("q") || ""));
  if (path === "friends/requests" && method === "POST") {
    const body = await readBody<{ username: string }>(request);
    return json(await sendFriendRequest(user.id, body.username));
  }
  if (slug[0] === "friends" && slug[1] === "requests" && slug[2] && slug[3] && method === "POST") {
    await actOnFriendRequest(user.id, slug[2], slug[3]);
    return json({ ok: true });
  }
  if (slug[0] === "friends" && slug[1] && method === "DELETE") {
    await removeFriend(user.id, slug[1]);
    return json({ ok: true });
  }
  if (path === "blocks" && method === "POST") {
    const body = await readBody<{ userId: string }>(request);
    await blockUser(user.id, body.userId);
    return json({ ok: true });
  }
  if (path === "reports" && method === "POST") {
    const body = await readBody<{ targetType: string; targetId: string; reason: string }>(request);
    return json(await reportTarget(user.id, body.targetType, body.targetId, body.reason));
  }

  if (path === "invitations" && method === "GET") return json(await listInvitations(user.id));
  if (path === "invitations" && method === "POST") return json(await createInvitation(user.id, await readBody(request)));
  if (slug[0] === "invitations" && slug[2] === "revoke" && method === "POST") {
    await revokeInvitation(user.id, slug[1]);
    return json({ ok: true });
  }

  if (path === "circles" && method === "GET") return json(await listCircles(user.id));
  if (path === "circles" && method === "POST") return json(await createCircle(user.id, await readBody(request)));
  if (slug[0] === "circles" && slug[1] && !slug[2] && method === "GET") return json(await getCircle(user.id, slug[1]));
  if (slug[0] === "circles" && slug[1] && !slug[2] && method === "PATCH") return json(await updateCircle(user.id, slug[1], await readBody(request)));
  if (slug[0] === "circles" && slug[2] === "members" && !slug[3] && method === "POST") {
    const body = await readBody<{ username: string; role?: string }>(request);
    return json(await addCircleMember(user.id, slug[1], body.username, body.role));
  }
  if (slug[0] === "circles" && slug[2] === "members" && slug[3] && method === "PATCH") {
    return json(await updateCircleMember(user.id, slug[1], slug[3], await readBody(request)));
  }
  if (slug[0] === "circles" && slug[2] === "messages" && !slug[3] && method === "GET") {
    return json(await listMessages(user.id, slug[1], url.searchParams.get("after") || undefined));
  }
  if (slug[0] === "circles" && slug[2] === "messages" && !slug[3] && method === "POST") {
    return json(await postMessage(user.id, slug[1], await readBody(request)));
  }
  if (slug[0] === "circles" && slug[2] === "messages" && slug[4] === "react" && method === "POST") {
    const body = await readBody<{ emoji?: string }>(request);
    await reactToMessage(user.id, slug[1], slug[3], body.emoji || "👍");
    return json({ ok: true });
  }
  if (slug[0] === "circles" && slug[2] === "polls" && !slug[3] && method === "GET") return json(await listPolls(user.id, slug[1]));
  if (slug[0] === "circles" && slug[2] === "polls" && !slug[3] && method === "POST") {
    const body = await readBody<{ question: string; options: string[] }>(request);
    return json(await createPoll(user.id, slug[1], body.question, body.options || []));
  }
  if (slug[0] === "circles" && slug[2] === "polls" && slug[4] === "vote" && method === "POST") {
    const body = await readBody<{ optionId: string }>(request);
    return json(await votePoll(user.id, slug[1], slug[3], body.optionId));
  }
  if (slug[0] === "circles" && slug[2] === "activities" && method === "GET") return json(await listActivities(user.id, slug[1]));
  if (slug[0] === "circles" && slug[2] === "activities" && method === "POST") {
    return json(await createActivity(user.id, slug[1], await readBody(request)));
  }
  if (slug[0] === "circles" && slug[2] === "activities" && slug[3] && method === "PATCH") {
    const body = await readBody<{ status: string }>(request);
    return json(await updateActivity(user.id, slug[1], slug[3], body.status));
  }
  if (slug[0] === "circles" && slug[2] === "goals" && method === "GET") return json(await listCircleGoals(user.id, slug[1]));
  if (slug[0] === "circles" && slug[2] === "goals" && method === "POST") {
    const body = await readBody<{ title: string; details?: string }>(request);
    return json(await createCircleGoal(user.id, slug[1], body.title, body.details));
  }
  if (slug[0] === "circles" && slug[2] === "challenges" && method === "GET") return json(await listChallenges(user.id, slug[1]));
  if (slug[0] === "circles" && slug[2] === "challenges" && method === "POST") {
    const body = await readBody<{ title: string; details?: string }>(request);
    return json(await createChallenge(user.id, slug[1], body.title, body.details));
  }
  if (slug[0] === "circles" && slug[2] === "shares" && method === "GET") return json(await listShares(user.id, slug[1]));
  if (slug[0] === "circles" && slug[2] === "share" && method === "POST") {
    const body = await readBody<{ resourceType: string; resourceId: string }>(request);
    await shareWithCircle(user.id, slug[1], body.resourceType, body.resourceId);
    return json({ ok: true });
  }
  if (slug[0] === "circles" && slug[2] === "share" && method === "DELETE") {
    const body = await readBody<{ resourceType: string; resourceId: string }>(request);
    await revokeShare(user.id, slug[1], body.resourceType, body.resourceId);
    return json({ ok: true });
  }
  if (slug[0] === "circles" && slug[2] === "ai" && method === "POST") {
    const body = await readBody<{ message: string }>(request);
    const membership = await getCircle(user.id, slug[1]);
    if (!membership) throw new HttpError(404, "Circle not found.");
    return json(await answerCircle(slug[1], user.id, body.message || ""));
  }

  if (path === "explore" && method === "GET") return json(await exploreHome(user.id));
  if (path === "explore/communities" && method === "POST") return json(await createCommunity(user.id, await readBody(request)));
  if (slug[0] === "explore" && slug[1] === "communities" && slug[2] && !slug[3] && method === "GET") return json(await getCommunity(slug[2]));
  if (slug[0] === "explore" && slug[1] === "communities" && slug[3] === "join" && method === "POST") {
    return json(await joinCommunity(user.id, slug[2]));
  }
  if (slug[0] === "explore" && slug[1] === "communities" && slug[3] === "posts" && method === "POST") {
    const body = await readBody<{ body: string }>(request);
    return json(await postToCommunity(user.id, slug[2], body.body || ""));
  }
  if (path === "explore/profile" && method === "POST") {
    const body = await readBody<{ publish: boolean }>(request);
    await publishProfile(user.id, Boolean(body.publish));
    return json({ ok: true });
  }
  if (path === "explore/events" && method === "POST") return json(await createEvent(user.id, await readBody(request)));
  if (path === "explore/activities" && method === "POST") return json(await createPublicActivity(user.id, await readBody(request)));

  if (path === "connections" && method === "GET") return json(await listConnections(user.id));
  if (slug[0] === "connections" && slug[1] && slug[2] === "connect" && method === "POST") {
    return json(await connectProvider(user.id, slug[1]));
  }
  if (slug[0] === "connections" && slug[1] && slug[2] === "sync" && method === "POST") {
    return json(await syncProvider(user.id, slug[1]));
  }
  if (slug[0] === "connections" && slug[1] && slug[2] === "disconnect" && method === "POST") {
    const body = await readBody<{ deleteImports?: boolean }>(request);
    return json(await disconnectProvider(user.id, slug[1], body.deleteImports !== false));
  }
  if (slug[0] === "connections" && slug[1] && slug[2] === "import" && method === "POST") {
    const body = await readBody<{ records: { title: string }[] }>(request);
    return json(await importManual(user.id, slug[1], body.records || []));
  }

  if (path === "privacy" && method === "GET") return json(await privacyOverview(user.id));
  if (path === "privacy" && method === "PATCH") return json(await updatePrivacy(user.id, await readBody(request)));
  if (path === "privacy/audit" && method === "GET") return json(await auditLog(user.id));
  if (path === "privacy/export" && method === "GET") return json(await exportData(user.id));
  if (path === "privacy/delete" && method === "POST") {
    await deleteAccount(user.id);
    const response = json({ ok: true });
    response.cookies.set(clearSessionCookie());
    response.cookies.set({ ...clearSessionCookie(), name: "olmec_session" });
    return response;
  }

  if (path === "notifications" && method === "GET") return json(await listNotifications(user.id));
  if (path === "notifications" && method === "PATCH") {
    const body = await readBody<{ markRead?: boolean; notify?: Record<string, boolean>; quietStart?: string; quietEnd?: string }>(request);
    if (body.markRead) await markNotificationsRead(user.id);
    if (body.notify) await updateNotificationPrefs(user.id, body.notify, body.quietStart, body.quietEnd);
    return json(await listNotifications(user.id));
  }

  throw new HttpError(404, "Not found.");
}

export async function GET(request: Request, ctx: Ctx) {
  try {
    return await handle(request, (await ctx.params).slug);
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(request: Request, ctx: Ctx) {
  try {
    return await handle(request, (await ctx.params).slug);
  } catch (error) {
    return errorResponse(error);
  }
}
export async function PATCH(request: Request, ctx: Ctx) {
  try {
    return await handle(request, (await ctx.params).slug);
  } catch (error) {
    return errorResponse(error);
  }
}
export async function DELETE(request: Request, ctx: Ctx) {
  try {
    return await handle(request, (await ctx.params).slug);
  } catch (error) {
    return errorResponse(error);
  }
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204 });
}
