-- Fix desk 0189: a ready-for-pickup text held until a time staff choose.
-- A new table, so nothing existing reads or writes it until the code that
-- does merges; apply this first.
CREATE TABLE `scheduled_pickup_texts` (
  `id` int AUTO_INCREMENT NOT NULL,
  `tenant_id` int NOT NULL,
  `appointment_id` int NOT NULL,
  `client_id` int NOT NULL,
  `recipient_type` varchar(16) NOT NULL,
  `contact_id` int,
  `send_at` timestamp NOT NULL,
  `status` varchar(16) NOT NULL DEFAULT 'pending',
  `created_by_user_id` int,
  `created_at` timestamp NOT NULL DEFAULT (now()),
  `sent_at` timestamp NULL,
  `note` varchar(255),
  CONSTRAINT `scheduled_pickup_texts_id` PRIMARY KEY(`id`),
  KEY `idx_scheduled_pickup_texts_due` (`status`, `send_at`),
  KEY `idx_scheduled_pickup_texts_client` (`tenant_id`, `client_id`, `status`)
);
