ALTER TABLE `copies` ADD `store` text;--> statement-breakpoint
-- A copy that came in from On the way before this was kept gets its purchase's store, once.
UPDATE `copies` SET `store` = (
  SELECT substr(trim(`c`.`store`), 1, 200) FROM `coming_items` `c`
  WHERE `c`.`copy_id` = `copies`.`id` AND `c`.`status` = 'arrived' AND trim(`c`.`store`) <> ''
  ORDER BY `c`.`id` DESC LIMIT 1
) WHERE `store` IS NULL;
