CREATE TABLE `requests` (
	`id` text PRIMARY KEY,
	`state` text NOT NULL,
	`from_name` text NOT NULL,
	`chat_id` integer NOT NULL,
	`message_id` integer NOT NULL,
	`text` text NOT NULL,
	`stale_at` integer NOT NULL,
	`story_slug` text,
	`video_id` text,
	`sent_parts` integer DEFAULT 0 NOT NULL,
	`tries` integer DEFAULT 0 NOT NULL,
	`error` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL
);
