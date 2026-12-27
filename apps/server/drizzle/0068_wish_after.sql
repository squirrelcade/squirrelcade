ALTER TABLE `my_wishlist` ADD `after` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `my_wishlist` ADD `place_from` integer;--> statement-breakpoint
ALTER TABLE `my_wishlist` ADD `place_to` integer;--> statement-breakpoint
ALTER TABLE `my_wishlist` ADD `contains` text;