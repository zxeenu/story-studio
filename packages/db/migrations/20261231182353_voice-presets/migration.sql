CREATE TABLE `voice_presets` (
	`name` text PRIMARY KEY,
	`voice` text NOT NULL,
	`speed` real
);
--> statement-breakpoint
ALTER TABLE `requests` ADD `style` text;