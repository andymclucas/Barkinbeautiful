-- Days closed to everyone in online booking, beside the days closed to new
-- clients (0187). Existing rows keep their meaning through the default.
-- Additive: the old code never names the column. Apply before the code merges.
ALTER TABLE `online_booking_closed_dates` ADD COLUMN `closed_to` varchar(16) NOT NULL DEFAULT 'new_clients';
