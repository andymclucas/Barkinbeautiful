-- Who changed which salon's subscription from the Groomigo admin screen,
-- and when: suspended, switched back on, trial extended, made free, plan
-- set. A new table, so nothing existing reads or writes it until the code
-- that does merges; apply 0184 and this one before that code.
CREATE TABLE `groomigo_admin_events` (
  `id` int AUTO_INCREMENT NOT NULL,
  `tenant_id` int NOT NULL,
  `actor_user_id` int NOT NULL,
  `action` varchar(40) NOT NULL,
  `detail` text,
  `created_at` timestamp NOT NULL DEFAULT (now()),
  CONSTRAINT `groomigo_admin_events_id` PRIMARY KEY(`id`),
  KEY `idx_groomigo_admin_events_tenant` (`tenant_id`, `created_at`)
);
