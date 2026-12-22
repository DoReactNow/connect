ALTER TABLE "user_prefs" ALTER COLUMN "theme" SET DEFAULT 'light';--> statement-breakpoint
-- "system" was the old default, saved for everyone whether they chose it or not. Light is the default now (2026-12-22);
-- people who picked Dark keep it, and System can be picked again in Settings → Appearance.
UPDATE "user_prefs" SET "theme" = 'light' WHERE "theme" = 'system';
