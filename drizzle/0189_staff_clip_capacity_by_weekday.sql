-- Fix desk 0179: a groomer's dog limit can differ by weekday ("Thursdays
-- 6 dogs max, she works 9-3"). JSON text like {"thu":6}, read by
-- shared/weekdayClipCapacity.ts; NULL means the same limit every day.
-- Nullable with no default, so old inserts stay valid: migrate first.
ALTER TABLE `staff` ADD COLUMN `clip_capacity_by_weekday` text NULL;
