import { sValidator } from "@hono/standard-validator";
import { desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import * as v from "valibot";
import { db } from "../db.ts";
import { requireUser, type AppEnv } from "../session.ts";
import { diaryEntries, userKeyWraps, users } from "../tables.ts";

const bytes = v.pipe(
  v.string(),
  v.base64(),
  v.transform((value) => Buffer.from(value, "base64")),
);

const SaveWrapsSchema = v.object({
  wraps: v.pipe(
    v.array(
      v.object({
        wrap_kind: v.picklist(["passkey_prf", "recovery"]),
        wrap_salt: v.pipe(
          bytes,
          v.check((value) => value.length >= 16),
        ),
        wrap_iv: v.pipe(
          bytes,
          v.check((value) => value.length === 12),
        ),
        wrapped_kek: v.pipe(
          bytes,
          v.check((value) => value.length >= 16),
        ),
      }),
    ),
    v.minLength(1),
  ),
});

const CreateEntrySchema = v.object({
  entry_id: v.pipe(v.string(), v.uuid()),
  iv: v.pipe(
    bytes,
    v.check((value) => value.length === 12),
  ),
  ciphertext: v.pipe(
    bytes,
    v.check((value) => value.length >= 16),
  ),
});

function json<TSchema extends v.GenericSchema>(schema: TSchema) {
  return sValidator("json", schema, (result, c) => {
    if (!result.success) return c.json({ error: "invalid request" }, 400);
  });
}

export const diary = new Hono<AppEnv>()
  .get("/key-wraps", requireUser, async (c) => {
    const user = c.get("user");
    const rows = await db
      .select({
        wrapId: userKeyWraps.wrapId,
        wrapKind: userKeyWraps.wrapKind,
        wrapSalt: userKeyWraps.wrapSalt,
        wrapIv: userKeyWraps.wrapIv,
        wrappedKek: userKeyWraps.wrappedKek,
      })
      .from(userKeyWraps)
      .where(eq(userKeyWraps.userId, user.id));
    return c.json({
      wraps: rows.map((row) => ({
        wrap_id: row.wrapId,
        wrap_kind: row.wrapKind,
        wrap_salt: row.wrapSalt.toString("base64"),
        wrap_iv: row.wrapIv.toString("base64"),
        wrapped_kek: row.wrappedKek.toString("base64"),
      })),
    });
  })
  .post("/key-wraps", requireUser, json(SaveWrapsSchema), async (c) => {
    const user = c.get("user");
    const body = c.req.valid("json");
    const writes = body.wraps.map((item) => {
      const wrapId = crypto.randomUUID();
      return db
        .insert(userKeyWraps)
        .values({
          wrapId,
          userId: user.id,
          wrapKind: item.wrap_kind,
          wrapSalt: item.wrap_salt,
          wrapIv: item.wrap_iv,
          wrappedKek: item.wrapped_kek,
        })
        .onConflictDoUpdate({
          target: [userKeyWraps.userId, userKeyWraps.wrapKind],
          set: {
            wrapId,
            wrapSalt: item.wrap_salt,
            wrapIv: item.wrap_iv,
            wrappedKek: item.wrapped_kek,
            createdAt: new Date(),
          },
        });
    });
    const [first, ...rest] = writes;
    if (!first) throw new Error("wraps are required");
    await db.batch([first, ...rest]);
    return c.json({ ok: true });
  })
  .get("/entries", requireUser, async (c) => {
    const rows = await db
      .select({
        entryId: diaryEntries.entryId,
        authorId: diaryEntries.authorId,
        authorDisplayName: users.displayName,
        createdAt: diaryEntries.createdAt,
        iv: diaryEntries.iv,
        ciphertext: diaryEntries.ciphertext,
      })
      .from(diaryEntries)
      .innerJoin(users, eq(users.id, diaryEntries.authorId))
      .orderBy(desc(diaryEntries.createdAt));
    return c.json({
      entries: rows.map((row) => ({
        entry_id: row.entryId,
        author_id: row.authorId,
        author_display_name: row.authorDisplayName,
        created_at: row.createdAt.toISOString(),
        iv: row.iv.toString("base64"),
        ciphertext: row.ciphertext.toString("base64"),
      })),
    });
  })
  .post("/entries", requireUser, json(CreateEntrySchema), async (c) => {
    const user = c.get("user");
    const body = c.req.valid("json");
    await db.insert(diaryEntries).values({
      entryId: body.entry_id,
      authorId: user.id,
      iv: body.iv,
      ciphertext: body.ciphertext,
    });
    return c.json({ entry_id: body.entry_id }, 201);
  });
