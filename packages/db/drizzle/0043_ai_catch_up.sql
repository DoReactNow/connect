ALTER TABLE "lead_sources" ADD COLUMN "ai_backlog_before" timestamp with time zone;--> statement-breakpoint
-- Amit, 2026-12-30: also answer whoever is still waiting from the last 48 hours. ai_since is when 0042 went live.
UPDATE lead_sources SET ai_backlog_before = ai_since, ai_since = ai_since - interval '48 hours' WHERE ai_mode <> 'off' AND ai_since IS NOT NULL;
--> statement-breakpoint
UPDATE lead_settings SET ai_texts_since = least(ai_texts_since, now() - interval '72 hours') WHERE ai_texts_since IS NOT NULL;
