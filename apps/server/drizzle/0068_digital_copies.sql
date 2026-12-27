CREATE TABLE `digital_copies` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`platform_id` integer NOT NULL,
	`title` text NOT NULL,
	`title_key` text NOT NULL,
	`no_disc` integer DEFAULT false NOT NULL,
	`added_at` text NOT NULL,
	FOREIGN KEY (`platform_id`) REFERENCES `platforms`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `digital_copies_key_idx` ON `digital_copies` (`platform_id`,`title_key`);