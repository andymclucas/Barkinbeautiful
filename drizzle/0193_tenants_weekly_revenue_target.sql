-- The salon's own weekly revenue target, for the expected-revenue card on
-- Analytics (fix desk 0200, Lauren 29/12/2026: "my aim from Greg was
-- $15,600 per week"). Separate from staff.revenue_target, which is per
-- person and does not sum to the salon's goal.
-- Nullable with no default: old code never names it and old inserts stay
-- valid. Migrate BEFORE the code that declares it reaches main (CLAUDE.md §6).
ALTER TABLE `tenants` ADD COLUMN `weekly_revenue_target` DECIMAL(10,2) NULL;
