-- Staff session version: bumped on password change/reset so every other
-- session for that login stops working. NOT NULL with a default, so existing
-- rows read 0 (matching tokens issued before this, which carry no version)
-- and old code's inserts, which never name the column, stay valid.
-- Migrate BEFORE the code that declares it reaches main (CLAUDE.md §6).
ALTER TABLE `users` ADD COLUMN `session_version` INT NOT NULL DEFAULT 0;
