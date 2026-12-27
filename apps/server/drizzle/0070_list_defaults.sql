-- New installs start with a lighter variety penalty and longer lists (D310); an install in use keeps the numbers it has.
INSERT OR IGNORE INTO `settings` (`key`, `value`, `updated_at`) SELECT 'wishlist.platformListSize', COALESCE((SELECT `value` FROM `settings` WHERE `key` = 'wishlist.perPlatformMax'), '20'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE EXISTS (SELECT 1 FROM `users`);
--> statement-breakpoint
INSERT OR IGNORE INTO `settings` (`key`, `value`, `updated_at`) SELECT 'wishlist.perPlatformMax', '20', strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE EXISTS (SELECT 1 FROM `users`);
--> statement-breakpoint
INSERT OR IGNORE INTO `settings` (`key`, `value`, `updated_at`) SELECT 'wishlist.consoleDiversityPenalty', '5', strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE EXISTS (SELECT 1 FROM `users`);
--> statement-breakpoint
INSERT OR IGNORE INTO `settings` (`key`, `value`, `updated_at`) SELECT 'wishlist.franchiseDiversityPenalty', '3', strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE EXISTS (SELECT 1 FROM `users`);
