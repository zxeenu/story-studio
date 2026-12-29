CREATE TABLE `posts` (
	`video_id` text NOT NULL,
	`part` integer NOT NULL,
	`channel` text NOT NULL,
	`caption` text,
	`posted_at` integer,
	`url` text,
	CONSTRAINT `posts_pk` PRIMARY KEY(`video_id`, `part`, `channel`),
	CONSTRAINT `fk_posts_video_id_part_parts_video_id_number_fk` FOREIGN KEY (`video_id`,`part`) REFERENCES `parts`(`video_id`,`number`) ON DELETE CASCADE
);
--> statement-breakpoint
-- Written by hand: until now, TikTok was the only place to post.
INSERT INTO `posts` (`video_id`, `part`, `channel`, `posted_at`, `url`)
SELECT `video_id`, `number`, 'tiktok', `posted_at`, `posted_url` FROM `parts` WHERE `posted_at` IS NOT NULL OR `posted_url` IS NOT NULL;--> statement-breakpoint
ALTER TABLE `parts` DROP COLUMN `posted_at`;--> statement-breakpoint
ALTER TABLE `parts` DROP COLUMN `posted_url`;