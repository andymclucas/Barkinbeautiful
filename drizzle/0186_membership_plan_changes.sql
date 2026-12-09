-- A membership moving to another plan (upgrade or downgrade), now or on a
-- chosen day. One row per change, kept after it is applied so the record
-- shows what the client was on before. A new table, so nothing existing
-- reads or writes it until the code that does merges; apply this first.
CREATE TABLE `membership_plan_changes` (
  `id` int AUTO_INCREMENT NOT NULL,
  `tenant_id` int NOT NULL,
  `membership_id` int NOT NULL,
  `from_tier` varchar(20) NOT NULL,
  `from_service_type` varchar(20) NOT NULL,
  `from_name` varchar(255) NOT NULL,
  `from_price` decimal(10,2) NOT NULL,
  `to_tier` varchar(20) NOT NULL,
  `to_service_type` varchar(20) NOT NULL,
  `to_name` varchar(255) NOT NULL,
  `to_price` decimal(10,2) NOT NULL,
  `to_interval_weeks` int,
  `effective_on` varchar(10) NOT NULL,
  `status` enum('scheduled','applied','cancelled','failed') NOT NULL DEFAULT 'scheduled',
  `note` varchar(500),
  `created_by_user_id` int,
  `applied_at` timestamp NULL,
  `created_at` timestamp NOT NULL DEFAULT (now()),
  CONSTRAINT `membership_plan_changes_id` PRIMARY KEY(`id`),
  KEY `idx_plan_changes_due` (`status`, `effective_on`),
  KEY `idx_plan_changes_membership` (`membership_id`)
);
