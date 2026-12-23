CREATE TABLE `other_release_sync` (
	`platform` text PRIMARY KEY NOT NULL,
	`synced_at` text NOT NULL,
	`games` integer NOT NULL,
	`error` text
);
--> statement-breakpoint
CREATE TABLE `other_releases` (
	`igdb_id` integer NOT NULL,
	`platform` text NOT NULL,
	`title` text NOT NULL,
	`names` text DEFAULT '[]' NOT NULL,
	`day` text NOT NULL,
	`type` text,
	PRIMARY KEY(`platform`, `igdb_id`)
);
