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
CREATE TABLE `scenes` (
	`id` integer PRIMARY KEY,
	`story_slug` text NOT NULL,
	`position` integer NOT NULL,
	`text` text NOT NULL,
	`background` text,
	`emphasis` text NOT NULL,
	`break_after` integer NOT NULL,
	CONSTRAINT `fk_scenes_story_slug_stories_slug_fk` FOREIGN KEY (`story_slug`) REFERENCES `stories`(`slug`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `stories` (
	`slug` text PRIMARY KEY,
	`title` text NOT NULL,
	`voice` text NOT NULL,
	`background` text NOT NULL,
	`music` text,
	`recap` text,
	`hashtags` text NOT NULL,
	`target_seconds` real NOT NULL,
	`min_seconds` real NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `videos` (
	`id` text PRIMARY KEY,
	`story_slug` text,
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
CREATE UNIQUE INDEX `scenes_story_position` ON `scenes` (`story_slug`,`position`);--> statement-breakpoint
CREATE INDEX `videos_created` ON `videos` (`created_at`);