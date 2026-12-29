CREATE TABLE `assets` (
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`credit` text NOT NULL,
	CONSTRAINT `assets_pk` PRIMARY KEY(`kind`, `name`)
);
--> statement-breakpoint
CREATE TABLE `done` (
	`step` text PRIMARY KEY,
	`at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `parts` (
	`video_id` text NOT NULL,
	`number` integer NOT NULL,
	`file` text NOT NULL,
	`duration` real NOT NULL,
	`description` text NOT NULL,
	CONSTRAINT `parts_pk` PRIMARY KEY(`video_id`, `number`),
	CONSTRAINT `fk_parts_video_id_videos_id_fk` FOREIGN KEY (`video_id`) REFERENCES `videos`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `stories` (
	`slug` text PRIMARY KEY,
	`version` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `story_versions` (
	`story_slug` text NOT NULL,
	`version` integer NOT NULL,
	`origin` text NOT NULL,
	`content` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	CONSTRAINT `story_versions_pk` PRIMARY KEY(`story_slug`, `version`),
	CONSTRAINT `fk_story_versions_story_slug_stories_slug_fk` FOREIGN KEY (`story_slug`) REFERENCES `stories`(`slug`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `videos` (
	`id` text PRIMARY KEY,
	`story_slug` text,
	`story_version` integer,
	`title` text NOT NULL,
	`draft` integer NOT NULL,
	`music` integer NOT NULL,
	`background` text,
	`snapshot` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`finished_at` integer,
	CONSTRAINT `fk_videos_story_slug_stories_slug_fk` FOREIGN KEY (`story_slug`) REFERENCES `stories`(`slug`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE INDEX `videos_created` ON `videos` (`created_at`);