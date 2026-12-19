import { sql } from "drizzle-orm";
import {
  blob,
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const timestampMs = (name: string) => integer(name, { mode: "timestamp_ms" });
const bytes = (name: string) => blob(name, { mode: "buffer" });

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  displayName: text("display_name").notNull(),
  createdAt: timestampMs("created_at").notNull().defaultNow(),
});

export const inviteTokens = sqliteTable("invite_tokens", {
  tokenHash: text("token_hash").primaryKey(),
  label: text("label"),
  expiresAt: timestampMs("expires_at").notNull(),
  usedAt: timestampMs("used_at"),
  createdAt: timestampMs("created_at").notNull().defaultNow(),
});

export const userPasskeys = sqliteTable("user_passkeys", {
  credId: bytes("cred_id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  publicKey: bytes("public_key").notNull(),
  signCount: integer("sign_count").notNull().default(0),
  createdAt: timestampMs("created_at").notNull().defaultNow(),
});

export const userKeyWraps = sqliteTable(
  "user_key_wraps",
  {
    wrapId: text("wrap_id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    wrapKind: text("wrap_kind").$type<"passkey_prf" | "recovery">().notNull(),
    wrapSalt: bytes("wrap_salt").notNull(),
    wrapIv: bytes("wrap_iv").notNull(),
    wrappedKek: bytes("wrapped_kek").notNull(),
    createdAt: timestampMs("created_at").notNull().defaultNow(),
  },
  (table) => [
    check("user_key_wraps_wrap_kind_check", sql`${table.wrapKind} in ('passkey_prf', 'recovery')`),
    uniqueIndex("idx_key_wraps_user_kind").on(table.userId, table.wrapKind),
  ],
);

export const webauthnChallenges = sqliteTable("webauthn_challenges", {
  challenge: text("challenge").primaryKey(),
  kind: text("kind").$type<"register" | "login">().notNull(),
  inviteHash: text("invite_hash"),
  displayName: text("display_name"),
  userId: text("user_id"),
  expiresAt: timestampMs("expires_at").notNull(),
});

export const diaryEntries = sqliteTable(
  "diary_entries",
  {
    entryId: text("entry_id").primaryKey(),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestampMs("created_at").notNull().defaultNow(),
    iv: bytes("iv").notNull(),
    ciphertext: bytes("ciphertext").notNull(),
  },
  (table) => [index("idx_entries_created_at").on(table.createdAt)],
);
