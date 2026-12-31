CREATE TABLE `updates` (
	`id` text PRIMARY KEY,
	`type` text NOT NULL,
	`at` integer NOT NULL,
	`chat_id` integer NOT NULL,
	`message_id` integer NOT NULL,
	`text` text,
	`seen_at` integer
);
--> statement-breakpoint
CREATE INDEX `updates_unseen` ON `updates` (`seen_at`,`at`);