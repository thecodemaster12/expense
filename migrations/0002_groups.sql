CREATE TABLE `transaction_groups` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `transactions` ADD `group_id` integer REFERENCES transaction_groups(id);--> statement-breakpoint
CREATE INDEX `transactions_group_idx` ON `transactions` (`group_id`);