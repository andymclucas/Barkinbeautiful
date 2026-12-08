-- Switching a salon off from the Groomigo admin screen (Andy, 07/12/2026:
-- "a system that houses all the salon data so subs can be switched on and
-- off"). Until now the only lock was an ended trial, and that only bites
-- once Groomigo's billing is open, so nothing could switch a salon off.
--
-- suspended_at NULL means on. A suspended salon can still sign in, read
-- why, and export its records; the app is closed to it otherwise.
-- Barkin' Beautiful (tenant 1) can never be suspended, in code.
--
-- Nullable, no default, one statement: old code never names these, and a
-- single ALTER cannot half-apply (CLAUDE.md section 6). Apply BEFORE the
-- code that reads them merges.
ALTER TABLE `tenants`
  ADD `suspended_at` timestamp NULL,
  ADD `suspended_reason` varchar(255);
