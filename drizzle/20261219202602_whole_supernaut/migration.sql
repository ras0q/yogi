CREATE TABLE `diary_entries` (
	`entry_id` text PRIMARY KEY,
	`author_id` text NOT NULL,
	`created_at` integer DEFAULT (cast((julianday('now') - 2440587.5)*86400000 as integer)) NOT NULL,
	`iv` blob NOT NULL,
	`ciphertext` blob NOT NULL,
	CONSTRAINT `fk_diary_entries_author_id_users_id_fk` FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE TABLE `invite_tokens` (
	`token_hash` text PRIMARY KEY,
	`label` text,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`created_at` integer DEFAULT (cast((julianday('now') - 2440587.5)*86400000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `user_key_wraps` (
	`wrap_id` text PRIMARY KEY,
	`user_id` text NOT NULL,
	`wrap_kind` text NOT NULL,
	`wrap_salt` blob NOT NULL,
	`wrap_iv` blob NOT NULL,
	`wrapped_kek` blob NOT NULL,
	`created_at` integer DEFAULT (cast((julianday('now') - 2440587.5)*86400000 as integer)) NOT NULL,
	CONSTRAINT `fk_user_key_wraps_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE,
	CONSTRAINT "user_key_wraps_wrap_kind_check" CHECK("wrap_kind" in ('passkey_prf', 'recovery'))
);
--> statement-breakpoint
CREATE TABLE `user_passkeys` (
	`cred_id` blob PRIMARY KEY,
	`user_id` text NOT NULL UNIQUE,
	`public_key` blob NOT NULL,
	`sign_count` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast((julianday('now') - 2440587.5)*86400000 as integer)) NOT NULL,
	CONSTRAINT `fk_user_passkeys_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY,
	`display_name` text NOT NULL,
	`created_at` integer DEFAULT (cast((julianday('now') - 2440587.5)*86400000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `webauthn_challenges` (
	`challenge` text PRIMARY KEY,
	`kind` text NOT NULL,
	`invite_hash` text,
	`display_name` text,
	`user_id` text,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_entries_created_at` ON `diary_entries` (`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_key_wraps_user_kind` ON `user_key_wraps` (`user_id`,`wrap_kind`);
