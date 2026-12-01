-- The steps a new salon finishes before it gets into Groomigo (Andy,
-- 01/12/2026: "ABN, company details - business owner - all the details
-- need to be entered before they can enter the platform", then whether
-- they are moving from MoeGo, PetLinks and the like).
--
-- tenants already holds the trading name, ABN, address, phone and email.
-- These are the rest. All nullable with no default, in ONE statement:
-- old code never names them and old inserts stay valid, and a single
-- ALTER cannot half-apply (CLAUDE.md section 6).
--
-- onboarded_at NULL means "still has to finish /welcome". 0182 marks
-- every salon that already exists as done, so nobody running today is
-- shut out. Apply 0181 AND 0182 BEFORE the code that reads them merges.
ALTER TABLE `tenants`
  ADD `legal_name` varchar(255),
  ADD `gst_registered` boolean,
  ADD `owner_mobile` varchar(32),
  ADD `migration_source` varchar(32),
  ADD `migration_plan` varchar(32),
  ADD `onboarded_at` timestamp NULL;
