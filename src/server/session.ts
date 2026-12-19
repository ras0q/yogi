import { eq } from "drizzle-orm";
import type { Context, Next } from "hono";
import { deleteCookie, getSignedCookie, setSignedCookie } from "hono/cookie";
import { db } from "./db.ts";
import { env } from "./env.ts";
import { users } from "./tables.ts";

const COOKIE = "yogi_session";

export type SessionUser = {
  id: string;
  display_name: string;
};

export type AppEnv = {
  Bindings: {
    DB: D1Database;
    ORIGIN: string;
    RP_ID: string;
    SESSION_SECRET: string;
  };
  Variables: { user: SessionUser };
};

export async function setSession(c: Context, userId: string): Promise<void> {
  await setSignedCookie(c, COOKIE, userId, env.sessionSecret, {
    httpOnly: true,
    sameSite: "Lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
    secure: env.origin.startsWith("https://"),
  });
}

export function clearSession(c: Context): void {
  deleteCookie(c, COOKIE, { path: "/" });
}

export async function loadUser(c: Context): Promise<SessionUser | null> {
  const userId = await getSignedCookie(c, env.sessionSecret, COOKIE);
  if (!userId) return null;
  const [user] = await db
    .select({ id: users.id, display_name: users.displayName })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return user ?? null;
}

export async function requireUser(c: Context<AppEnv>, next: Next): Promise<Response | void> {
  const user = await loadUser(c);
  if (!user) return c.json({ error: "Unauthorized" }, 401);
  c.set("user", user);
  await next();
}
