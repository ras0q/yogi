import { sValidator } from "@hono/standard-validator";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import { and, eq, gt, isNull, lte } from "drizzle-orm";
import { Hono } from "hono";
import * as v from "valibot";
import { db } from "../db.ts";
import { env } from "../env.ts";
import { findValidInvite } from "../invites.ts";
import { clearSession, loadUser, setSession, type AppEnv } from "../session.ts";
import { inviteTokens, userPasskeys, users, webauthnChallenges } from "../tables.ts";

const PRF_SALT_UTF8 = "yogi.prf.v1";
const nonempty = v.pipe(v.string(), v.minLength(1));

const RegisterOptionsSchema = v.object({
  invite_token: nonempty,
  display_name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(64)),
});

const WebAuthnCeremonySchema = v.looseObject({
  response: v.looseObject({
    clientDataJSON: nonempty,
  }),
});

const LoginVerifySchema = v.looseObject({
  id: nonempty,
  response: v.looseObject({
    clientDataJSON: nonempty,
  }),
});

const ClientDataSchema = v.object({
  challenge: nonempty,
});

type RegisterChallenge = {
  kind: "register";
  inviteHash: string;
  displayName: string;
  userId: string;
  expiresAt: number;
};

type LoginChallenge = {
  kind: "login";
  expiresAt: number;
};

type Challenge = RegisterChallenge | LoginChallenge;

async function putChallenge(challenge: string, value: Challenge): Promise<void> {
  await db.delete(webauthnChallenges).where(lte(webauthnChallenges.expiresAt, new Date()));
  await db.insert(webauthnChallenges).values({
    challenge,
    kind: value.kind,
    inviteHash: value.kind === "register" ? value.inviteHash : null,
    displayName: value.kind === "register" ? value.displayName : null,
    userId: value.kind === "register" ? value.userId : null,
    expiresAt: new Date(value.expiresAt),
  });
}

async function takeChallenge(challenge: string): Promise<Challenge | null> {
  const [row] = await db
    .delete(webauthnChallenges)
    .where(eq(webauthnChallenges.challenge, challenge))
    .returning();
  if (!row || row.expiresAt.getTime() <= Date.now()) return null;
  if (row.kind === "register") {
    if (!row.inviteHash || !row.displayName || !row.userId) return null;
    return {
      kind: "register",
      inviteHash: row.inviteHash,
      displayName: row.displayName,
      userId: row.userId,
      expiresAt: row.expiresAt.getTime(),
    };
  }
  return { kind: "login", expiresAt: row.expiresAt.getTime() };
}

function withPrf<T extends { challenge: string; extensions?: unknown }>(options: T): T {
  return {
    ...options,
    extensions: {
      ...(options.extensions as Record<string, unknown> | undefined),
      prf: { eval: { first: isoBase64URL.fromBuffer(new TextEncoder().encode(PRF_SALT_UTF8)) } },
    },
  };
}

function challengeFromClientData(clientDataJSON: string): string {
  const json: unknown = JSON.parse(
    Buffer.from(isoBase64URL.toBuffer(clientDataJSON)).toString("utf8"),
  );
  return v.parse(ClientDataSchema, json).challenge;
}

function toUint8Array(value: Buffer): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(value.byteLength);
  copy.set(value);
  return copy;
}

function json<TSchema extends v.GenericSchema>(schema: TSchema) {
  return sValidator("json", schema, (result, c) => {
    if (!result.success) return c.json({ error: "invalid request" }, 400);
  });
}

export const auth = new Hono<AppEnv>()
  .post("/auth/passkeys/register/options", json(RegisterOptionsSchema), async (c) => {
    const body = c.req.valid("json");
    const invite = await findValidInvite(body.invite_token);
    if (!invite) return c.json({ error: "invite token is invalid" }, 400);

    const userId = crypto.randomUUID();
    const options = withPrf(
      await generateRegistrationOptions({
        rpName: env.rpName,
        rpID: env.rpId,
        userName: body.display_name,
        userDisplayName: body.display_name,
        userID: new TextEncoder().encode(userId),
        attestationType: "none",
        authenticatorSelection: {
          residentKey: "required",
          requireResidentKey: true,
          userVerification: "required",
        },
      }),
    );
    await putChallenge(options.challenge, {
      kind: "register",
      inviteHash: invite.token_hash,
      displayName: body.display_name,
      userId,
      expiresAt: Date.now() + 5 * 60 * 1000,
    });
    return c.json(options);
  })
  .post("/auth/passkeys/register/verify", json(WebAuthnCeremonySchema), async (c) => {
    const body = c.req.valid("json");
    const challenge = challengeFromClientData(body.response.clientDataJSON);
    const stored = await takeChallenge(challenge);
    if (!stored || stored.kind !== "register")
      return c.json({ error: "challenge is invalid" }, 400);

    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response: body as unknown as Parameters<typeof verifyRegistrationResponse>[0]["response"],
        expectedChallenge: challenge,
        expectedOrigin: env.origin,
        expectedRPID: env.rpId,
      });
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : "registration failed" }, 400);
    }
    if (!verification.verified || !verification.registrationInfo) {
      return c.json({ error: "registration failed" }, 400);
    }

    const { credential } = verification.registrationInfo;
    try {
      const consumed = await db
        .update(inviteTokens)
        .set({ usedAt: new Date() })
        .where(
          and(
            eq(inviteTokens.tokenHash, stored.inviteHash),
            isNull(inviteTokens.usedAt),
            gt(inviteTokens.expiresAt, new Date()),
          ),
        )
        .returning({ tokenHash: inviteTokens.tokenHash });
      if (consumed.length === 0) throw new Error("invite token is invalid");
      await db.batch([
        db.insert(users).values({
          id: stored.userId,
          displayName: stored.displayName,
        }),
        db.insert(userPasskeys).values({
          credId: Buffer.from(isoBase64URL.toBuffer(credential.id)),
          userId: stored.userId,
          publicKey: Buffer.from(credential.publicKey),
          signCount: credential.counter,
        }),
      ]);
    } catch (error) {
      return c.json({ error: error instanceof Error ? error.message : "registration failed" }, 400);
    }

    await setSession(c, stored.userId);
    return c.json({ id: stored.userId, display_name: stored.displayName });
  })
  .post("/auth/passkeys/login/options", async (c) => {
    const options = withPrf(
      await generateAuthenticationOptions({
        rpID: env.rpId,
        userVerification: "required",
      }),
    );
    await putChallenge(options.challenge, {
      kind: "login",
      expiresAt: Date.now() + 5 * 60 * 1000,
    });
    return c.json(options);
  })
  .post("/auth/passkeys/login/verify", json(LoginVerifySchema), async (c) => {
    const body = c.req.valid("json");
    const challenge = challengeFromClientData(body.response.clientDataJSON);
    const stored = await takeChallenge(challenge);
    if (!stored || stored.kind !== "login") return c.json({ error: "challenge is invalid" }, 400);

    const credId = Buffer.from(isoBase64URL.toBuffer(body.id));
    const [passkey] = await db
      .select()
      .from(userPasskeys)
      .where(eq(userPasskeys.credId, credId))
      .limit(1);
    if (!passkey) return c.json({ error: "unknown credential" }, 400);

    let verification;
    try {
      verification = await verifyAuthenticationResponse({
        response: body as unknown as Parameters<typeof verifyAuthenticationResponse>[0]["response"],
        expectedChallenge: challenge,
        expectedOrigin: env.origin,
        expectedRPID: env.rpId,
        credential: {
          id: isoBase64URL.fromBuffer(toUint8Array(passkey.credId)),
          publicKey: toUint8Array(passkey.publicKey),
          counter: passkey.signCount,
        },
      });
    } catch (error) {
      return c.json(
        { error: error instanceof Error ? error.message : "authentication failed" },
        400,
      );
    }
    if (!verification.verified) return c.json({ error: "authentication failed" }, 400);

    await db
      .update(userPasskeys)
      .set({ signCount: verification.authenticationInfo.newCounter })
      .where(eq(userPasskeys.credId, credId));

    const [user] = await db
      .select({ id: users.id, display_name: users.displayName })
      .from(users)
      .where(eq(users.id, passkey.userId))
      .limit(1);
    if (!user) throw new Error("user missing for passkey");
    await setSession(c, user.id);
    return c.json(user);
  })
  .get("/auth/me", async (c) => {
    const user = await loadUser(c);
    if (!user) return c.json({ error: "Unauthorized" }, 401);
    return c.json(user);
  })
  .post("/auth/logout", (c) => {
    clearSession(c);
    return c.json({ ok: true });
  });
