import { sql } from "drizzle-orm";
import {
  bigint,
  bytea,
  check,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").primaryKey(),
  displayName: text("display_name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const inviteTokens = pgTable("invite_tokens", {
  tokenHash: text("token_hash").primaryKey(),
  label: text("label"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const userPasskeys = pgTable("user_passkeys", {
  credId: bytea("cred_id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  publicKey: bytea("public_key").notNull(),
  signCount: bigint("sign_count", { mode: "number" }).notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const userKeyWraps = pgTable(
  "user_key_wraps",
  {
    wrapId: uuid("wrap_id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    wrapKind: text("wrap_kind").$type<"passkey_prf" | "recovery">().notNull(),
    wrapSalt: bytea("wrap_salt").notNull(),
    wrapIv: bytea("wrap_iv").notNull(),
    wrappedKek: bytea("wrapped_kek").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("user_key_wraps_wrap_kind_check", sql`${table.wrapKind} in ('passkey_prf', 'recovery')`),
    uniqueIndex("idx_key_wraps_user_kind").on(table.userId, table.wrapKind),
  ],
);

export const diaryEntries = pgTable(
  "diary_entries",
  {
    entryId: uuid("entry_id").primaryKey(),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    iv: bytea("iv").notNull(),
    ciphertext: bytea("ciphertext").notNull(),
  },
  (table) => [index("idx_entries_created_at").on(table.createdAt)],
);
