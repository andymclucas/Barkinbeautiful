-- Ticket 0166: days closed to new clients in online booking. A new table,
-- so nothing existing reads or writes it until the code that does merges;
-- apply this first.
CREATE TABLE `online_booking_closed_dates` (
  `id` int AUTO_INCREMENT NOT NULL,
  `tenant_id` int NOT NULL,
  `date` varchar(10) NOT NULL,
  `created_by_user_id` int,
  `created_at` timestamp NOT NULL DEFAULT (now()),
  CONSTRAINT `online_booking_closed_dates_id` PRIMARY KEY(`id`),
  UNIQUE KEY `uniq_online_booking_closed_date` (`tenant_id`, `date`)
);
