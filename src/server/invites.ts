import { createHash } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "./db.ts";
import { inviteTokens } from "./tables.ts";

function hashInvite(token: string): string {
  return createHash("sha256").update(token).digest("hex");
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
