CREATE TABLE `admins` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`password_hash` text NOT NULL,
	`disabled` integer DEFAULT false NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`last_login_at` text,
	CONSTRAINT "admins_name_not_empty" CHECK(length(trim("admins"."name")) > 0),
	CONSTRAINT "admins_disabled_bool" CHECK("admins"."disabled" in (0, 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `admins_name_unique` ON `admins` (lower("name"));--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`actor` text NOT NULL,
	`action` text NOT NULL,
	`entity` text,
	`entity_id` text,
	`details` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	CONSTRAINT "audit_log_details_json" CHECK("audit_log"."details" is null or json_valid("audit_log"."details"))
);
--> statement-breakpoint
CREATE INDEX `audit_log_created_idx` ON `audit_log` (`created_at`);--> statement-breakpoint
CREATE INDEX `audit_log_entity_idx` ON `audit_log` (`entity`,`entity_id`);--> statement-breakpoint
CREATE TABLE `events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`starts_at` text NOT NULL,
	`ends_at` text,
	`location_name` text,
	`address` text,
	`description` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`rsvp_enabled` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	CONSTRAINT "events_title_not_empty" CHECK(length(trim("events"."title")) > 0),
	CONSTRAINT "events_ends_after_start" CHECK("events"."ends_at" is null or "events"."ends_at" >= "events"."starts_at"),
	CONSTRAINT "events_rsvp_enabled_bool" CHECK("events"."rsvp_enabled" in (0, 1))
);
--> statement-breakpoint
CREATE INDEX `events_order_idx` ON `events` (`sort_order`,`starts_at`);--> statement-breakpoint
CREATE TABLE `guests` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`household_id` integer NOT NULL,
	`first_name` text NOT NULL,
	`last_name` text DEFAULT '' NOT NULL,
	`is_child` integer DEFAULT false NOT NULL,
	`is_companion` integer DEFAULT false NOT NULL,
	`diet` text DEFAULT 'standard' NOT NULL,
	`allergies` text,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "guests_first_name_not_empty" CHECK(length(trim("guests"."first_name")) > 0),
	CONSTRAINT "guests_diet_valid" CHECK("guests"."diet" in ('standard', 'vegetarisch', 'vegan', 'pescetarisch', 'kinder')),
	CONSTRAINT "guests_is_child_bool" CHECK("guests"."is_child" in (0, 1)),
	CONSTRAINT "guests_is_companion_bool" CHECK("guests"."is_companion" in (0, 1))
);
--> statement-breakpoint
CREATE INDEX `guests_household_idx` ON `guests` (`household_id`,`sort_order`);--> statement-breakpoint
CREATE TABLE `household_events` (
	`household_id` integer NOT NULL,
	`event_id` integer NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	PRIMARY KEY(`household_id`, `event_id`),
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `household_events_event_idx` ON `household_events` (`event_id`);--> statement-breakpoint
CREATE TABLE `household_responses` (
	`household_id` integer PRIMARY KEY NOT NULL,
	`message` text,
	`submitted_at` text,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "household_responses_version_positive" CHECK("household_responses"."version" >= 1),
	CONSTRAINT "household_responses_message_length" CHECK("household_responses"."message" is null or length("household_responses"."message") <= 4000)
);
--> statement-breakpoint
CREATE TABLE `households` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`display_name` text NOT NULL,
	`code_hash` text NOT NULL,
	`code_hint` text,
	`encrypted_code` text,
	`can_post` integer DEFAULT false NOT NULL,
	`can_upload` integer DEFAULT false NOT NULL,
	`max_companions` integer DEFAULT 0 NOT NULL,
	`children_allowed` integer DEFAULT false NOT NULL,
	`notes` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	CONSTRAINT "households_name_not_empty" CHECK(length(trim("households"."display_name")) > 0),
	CONSTRAINT "households_max_companions_range" CHECK("households"."max_companions" between 0 and 20),
	CONSTRAINT "households_can_post_bool" CHECK("households"."can_post" in (0, 1)),
	CONSTRAINT "households_can_upload_bool" CHECK("households"."can_upload" in (0, 1)),
	CONSTRAINT "households_children_allowed_bool" CHECK("households"."children_allowed" in (0, 1)),
	CONSTRAINT "households_version_positive" CHECK("households"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `households_code_hash_unique` ON `households` (`code_hash`);--> statement-breakpoint
CREATE TABLE `login_attempts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`ip_hash` text NOT NULL,
	`scope` text NOT NULL,
	`success` integer NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	CONSTRAINT "login_attempts_scope_valid" CHECK("login_attempts"."scope" in ('guest', 'admin')),
	CONSTRAINT "login_attempts_success_bool" CHECK("login_attempts"."success" in (0, 1))
);
--> statement-breakpoint
CREATE INDEX `login_attempts_ip_created_idx` ON `login_attempts` (`ip_hash`,`created_at`);--> statement-breakpoint
CREATE INDEX `login_attempts_scope_created_idx` ON `login_attempts` (`scope`,`created_at`);--> statement-breakpoint
CREATE TABLE `pages` (
	`slug` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`body_md` text DEFAULT '' NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	CONSTRAINT "pages_slug_format" CHECK("pages"."slug" <> '' and "pages"."slug" not glob '*[^a-z0-9-]*')
);
--> statement-breakpoint
CREATE TABLE `photos` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`blob_pathname` text NOT NULL,
	`thumb_pathname` text,
	`width` integer,
	`height` integer,
	`bytes` integer NOT NULL,
	`thumb_bytes` integer DEFAULT 0 NOT NULL,
	`content_type` text NOT NULL,
	`caption` text,
	`album` text,
	`uploader_kind` text NOT NULL,
	`uploader_admin_id` integer,
	`uploader_household_id` integer,
	`status` text DEFAULT 'ausstehend' NOT NULL,
	`reviewed_at` text,
	`reviewed_by_admin_id` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`uploader_admin_id`) REFERENCES `admins`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`uploader_household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`reviewed_by_admin_id`) REFERENCES `admins`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "photos_status_valid" CHECK("photos"."status" in ('ausstehend', 'freigegeben', 'abgelehnt')),
	CONSTRAINT "photos_uploader_kind_valid" CHECK("photos"."uploader_kind" in ('admin', 'household')),
	CONSTRAINT "photos_bytes_non_negative" CHECK("photos"."bytes" >= 0 and "photos"."thumb_bytes" >= 0),
	CONSTRAINT "photos_content_type_image" CHECK("photos"."content_type" like 'image/%'),
	CONSTRAINT "photos_dimensions_positive" CHECK(("photos"."width" is null or "photos"."width" > 0) and ("photos"."height" is null or "photos"."height" > 0)),
	CONSTRAINT "photos_uploader_consistent" CHECK(("photos"."uploader_kind" = 'admin' and "photos"."uploader_household_id" is null)
        or ("photos"."uploader_kind" = 'household' and "photos"."uploader_admin_id" is null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `photos_blob_pathname_unique` ON `photos` (`blob_pathname`);--> statement-breakpoint
CREATE INDEX `photos_status_created_idx` ON `photos` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `photos_album_idx` ON `photos` (`album`);--> statement-breakpoint
CREATE INDEX `photos_uploader_household_idx` ON `photos` (`uploader_household_id`);--> statement-breakpoint
CREATE TABLE `posts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`slug` text NOT NULL,
	`excerpt` text,
	`body_md` text DEFAULT '' NOT NULL,
	`cover_photo_id` integer,
	`author_kind` text NOT NULL,
	`author_admin_id` integer,
	`author_household_id` integer,
	`status` text DEFAULT 'entwurf' NOT NULL,
	`published_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`cover_photo_id`) REFERENCES `photos`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`author_admin_id`) REFERENCES `admins`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`author_household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "posts_title_not_empty" CHECK(length(trim("posts"."title")) > 0),
	CONSTRAINT "posts_slug_format" CHECK("posts"."slug" <> '' and "posts"."slug" not glob '*[^a-z0-9-]*'),
	CONSTRAINT "posts_status_valid" CHECK("posts"."status" in ('entwurf', 'veröffentlicht')),
	CONSTRAINT "posts_author_kind_valid" CHECK("posts"."author_kind" in ('admin', 'household')),
	CONSTRAINT "posts_author_consistent" CHECK(("posts"."author_kind" = 'admin' and "posts"."author_household_id" is null)
        or ("posts"."author_kind" = 'household' and "posts"."author_admin_id" is null)),
	CONSTRAINT "posts_published_has_date" CHECK("posts"."status" <> 'veröffentlicht' or "posts"."published_at" is not null)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `posts_slug_unique` ON `posts` (`slug`);--> statement-breakpoint
CREATE INDEX `posts_status_published_idx` ON `posts` (`status`,`published_at`);--> statement-breakpoint
CREATE INDEX `posts_author_household_idx` ON `posts` (`author_household_id`);--> statement-breakpoint
CREATE TABLE `rsvps` (
	`guest_id` integer NOT NULL,
	`event_id` integer NOT NULL,
	`status` text DEFAULT 'offen' NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`updated_by_session` text,
	PRIMARY KEY(`guest_id`, `event_id`),
	FOREIGN KEY (`guest_id`) REFERENCES `guests`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`updated_by_session`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "rsvps_status_valid" CHECK("rsvps"."status" in ('offen', 'zugesagt', 'abgesagt'))
);
--> statement-breakpoint
CREATE INDEX `rsvps_event_status_idx` ON `rsvps` (`event_id`,`status`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`subject_kind` text NOT NULL,
	`household_id` integer,
	`admin_id` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`expires_at` text NOT NULL,
	`last_seen_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	`user_agent` text,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`admin_id`) REFERENCES `admins`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "sessions_subject_kind_valid" CHECK("sessions"."subject_kind" in ('admin', 'household')),
	CONSTRAINT "sessions_subject_consistent" CHECK(("sessions"."subject_kind" = 'household' and "sessions"."household_id" is not null and "sessions"."admin_id" is null)
        or ("sessions"."subject_kind" = 'admin' and "sessions"."admin_id" is not null and "sessions"."household_id" is null)),
	CONSTRAINT "sessions_user_agent_length" CHECK("sessions"."user_agent" is null or length("sessions"."user_agent") <= 200)
);
--> statement-breakpoint
CREATE INDEX `sessions_household_idx` ON `sessions` (`household_id`);--> statement-breakpoint
CREATE INDEX `sessions_admin_idx` ON `sessions` (`admin_id`);--> statement-breakpoint
CREATE INDEX `sessions_expires_idx` ON `sessions` (`expires_at`);--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
