CREATE TABLE `japanese_title_sync` (
	`source` text NOT NULL,
	`platform` text NOT NULL,
	`synced_at` text NOT NULL,
	`version` text,
	`titles` integer NOT NULL,
	`error` text,
	PRIMARY KEY(`source`, `platform`)
);
--> statement-breakpoint
CREATE TABLE `japanese_titles` (
	`source` text NOT NULL,
	`platform` text NOT NULL,
	`key` text NOT NULL,
	`family` text NOT NULL,
	`title` text NOT NULL,
	`latin` text NOT NULL,
	`western` text DEFAULT '[]' NOT NULL,
	`igdb_id` integer,
	`western_id` integer,
	PRIMARY KEY(`platform`, `key`, `source`, `family`)
);
