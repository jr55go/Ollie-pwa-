import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSessionUser, type SessionUser } from "./services/identity";

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

export function errorResponse(error: unknown) {
  if (error instanceof HttpError) {
    return json({ error: error.message }, error.status);
  }
  if (error instanceof Error && error.message.includes("DATABASE_URL")) {
    return json({ error: error.message }, 503);
  }
  console.error(error);
  return json({ error: "Something went wrong." }, 500);
}

export async function readBody<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new HttpError(400, "Expected a JSON body.");
  }
}

export async function requireUser(): Promise<SessionUser> {
  const jar = await cookies();
  const token = jar.get("ollie_session")?.value || jar.get("olmec_session")?.value;
  if (!token) throw new HttpError(401, "Sign in required.");
  const user = await getSessionUser(token);
  if (!user) throw new HttpError(401, "Sign in required.");
  return user;
}

export async function optionalUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const token = jar.get("ollie_session")?.value || jar.get("olmec_session")?.value;
  if (!token) return null;
  return getSessionUser(token);
}

export function sessionCookie(token: string) {
  const secure = process.env.NODE_ENV === "production";
  return {
    name: "ollie_session",
    value: token,
    httpOnly: true,
    sameSite: "lax" as const,
    secure,
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  };
}

export function clearSessionCookie() {
  return {
    name: "ollie_session",
    value: "",
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  };
}

const hits = new Map<string, { count: number; reset: number }>();

export function rateLimit(key: string, limit = 30, windowMs = 60_000) {
  const now = Date.now();
  const current = hits.get(key);
  if (!current || current.reset < now) {
    hits.set(key, { count: 1, reset: now + windowMs });
    return;
  }
  current.count += 1;
  if (current.count > limit) {
    throw new HttpError(429, "Too many requests. Try again shortly.");
  }
}
