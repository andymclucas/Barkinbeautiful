-- Every salon that existed before the /welcome steps counts as set up,
-- so none of them is shut out of the app when the gate ships.
--
-- The cut-off is midnight UTC on 01/12/2026, the day the steps were
-- built: Barkin' Beautiful and every earlier sign-up are marked done.
-- Andy's TEST Groomigo Salon was created that afternoon and is
-- deliberately left to go through the steps. Barkin' Beautiful (tenant 1)
-- is exempt in code as well (shared/salonOnboarding.ts).
UPDATE `tenants` SET `onboarded_at` = `created_at`
WHERE `onboarded_at` IS NULL AND `created_at` < '2026-12-01 00:00:00';
