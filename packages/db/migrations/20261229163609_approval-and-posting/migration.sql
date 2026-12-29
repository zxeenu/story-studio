CREATE TABLE `settings` (
	`name` text PRIMARY KEY,
	`value` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `parts` ADD `cover_at` real;--> statement-breakpoint
ALTER TABLE `parts` ADD `posted_at` integer;--> statement-breakpoint
ALTER TABLE `parts` ADD `posted_url` text;--> statement-breakpoint
ALTER TABLE `videos` ADD `approved_at` integer;