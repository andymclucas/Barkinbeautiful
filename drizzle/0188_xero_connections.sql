-- Xero plan stage 2: a salon's link to its own Xero organisation. A new
-- table, so nothing existing reads or writes it until the code that does
-- merges; apply this first.
CREATE TABLE `xero_connections` (
  `id` int AUTO_INCREMENT NOT NULL,
  `tenant_id` int NOT NULL,
  `xero_tenant_id` varchar(64),
  `xero_tenant_name` varchar(255),
  `available_orgs` text,
  `access_token_enc` text NOT NULL,
  `refresh_token_enc` text NOT NULL,
  `access_token_expires_at` timestamp NOT NULL,
  `scopes` varchar(500),
  `connected_by_user_id` int,
  `connected_at` timestamp NOT NULL DEFAULT (now()),
  `updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `xero_connections_id` PRIMARY KEY(`id`),
  UNIQUE KEY `uniq_xero_connection_tenant` (`tenant_id`)
);
