import { createHash, randomBytes } from "node:crypto";
import { and, count, eq, gt, isNull } from "drizzle-orm";
import { db } from "./db.ts";
import { inviteTokens } from "./tables.ts";

function hashInvite(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createInvite(label?: string): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await db.insert(inviteTokens).values({
    tokenHash: hashInvite(token),
    label: label ?? null,
    expiresAt,
  });
  return { token, expiresAt };
}

export async function findValidInvite(token: string): Promise<{ token_hash: string } | null> {
  const tokenHash = hashInvite(token);
  const [invite] = await db
    .select({ token_hash: inviteTokens.tokenHash })
    .from(inviteTokens)
    .where(
      and(
        eq(inviteTokens.tokenHash, tokenHash),
        isNull(inviteTokens.usedAt),
        gt(inviteTokens.expiresAt, new Date()),
      ),
    )
    .limit(1);
  return invite ?? null;
}

export async function ensureBootstrapInvite(): Promise<void> {
  const [row] = await db
    .select({ n: count() })
    .from(inviteTokens)
    .where(and(isNull(inviteTokens.usedAt), gt(inviteTokens.expiresAt, new Date())));
  if ((row?.n ?? 0) !== 0) return;
  const invite = await createInvite("bootstrap");
  console.log(`Bootstrap invite token: ${invite.token}`);
}
