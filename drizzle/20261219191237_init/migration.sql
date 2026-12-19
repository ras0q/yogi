CREATE TABLE "diary_entries" (
	"entry_id" uuid PRIMARY KEY,
	"author_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"iv" bytea NOT NULL,
	"ciphertext" bytea NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invite_tokens" (
	"token_hash" text PRIMARY KEY,
	"label" text,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_key_wraps" (
	"wrap_id" uuid PRIMARY KEY,
	"user_id" uuid NOT NULL,
	"wrap_kind" text NOT NULL,
	"wrap_salt" bytea NOT NULL,
	"wrap_iv" bytea NOT NULL,
	"wrapped_kek" bytea NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_key_wraps_wrap_kind_check" CHECK ("wrap_kind" in ('passkey_prf', 'recovery'))
);
--> statement-breakpoint
CREATE TABLE "user_passkeys" (
	"cred_id" bytea PRIMARY KEY,
	"user_id" uuid NOT NULL UNIQUE,
	"public_key" bytea NOT NULL,
	"sign_count" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY,
	"display_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "idx_entries_created_at" ON "diary_entries" ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_key_wraps_user_kind" ON "user_key_wraps" ("user_id","wrap_kind");--> statement-breakpoint
ALTER TABLE "diary_entries" ADD CONSTRAINT "diary_entries_author_id_users_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "user_key_wraps" ADD CONSTRAINT "user_key_wraps_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "user_passkeys" ADD CONSTRAINT "user_passkeys_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;