CREATE TABLE `saga_prompts` (
	`id` text PRIMARY KEY,
	`saga_id` text NOT NULL,
	`from_name` text NOT NULL,
	`text` text NOT NULL,
	`story_slug` text,
	`outcome` text DEFAULT '' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_saga_prompts_saga_id_sagas_id_fk` FOREIGN KEY (`saga_id`) REFERENCES `sagas`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `sagas` (
	`id` text PRIMARY KEY,
	`chat_id` integer NOT NULL,
	`chat_title` text,
	`name` text NOT NULL,
	`context` text DEFAULT '' NOT NULL,
	`opened_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
ALTER TABLE `requests` ADD `saga_id` text;--> statement-breakpoint
ALTER TABLE `requests` ADD `remix` integer DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX `saga_prompts_saga` ON `saga_prompts` (`saga_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `sagas_chat` ON `sagas` (`chat_id`,`opened_at`);