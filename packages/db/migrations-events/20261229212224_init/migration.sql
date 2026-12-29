CREATE TABLE `events` (
	`id` text PRIMARY KEY,
	`type` text NOT NULL,
	`at` integer NOT NULL,
	`stale_at` integer NOT NULL,
	`payload` text NOT NULL
);
