CREATE TABLE `pc_release_sync` (
	`id` integer PRIMARY KEY NOT NULL,
	`synced_at` text NOT NULL,
	`games` integer NOT NULL,
	`error` text
);
--> statement-breakpoint
CREATE TABLE `pc_releases` (
	`igdb_id` integer PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`names` text DEFAULT '[]' NOT NULL,
	`day` text NOT NULL,
	`type` text
);
