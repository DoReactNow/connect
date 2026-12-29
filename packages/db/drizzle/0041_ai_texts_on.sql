-- AI texts switched on for the websites whose AI passed the tests with the real AI: Mia (Junkyard Gold) and Claire (Tagore Fusion).
-- Amit, 2026-12-30: "complete this and make it live". Only customers who write from now on. Ava and Nora stay off (docs/AI_TEXTS.md).
UPDATE lead_sources SET ai_mode = 'on', ai_since = now() WHERE id IN ('src_junkyardgold', 'src_tagorefusion') AND ai_mode = 'off';
--> statement-breakpoint
INSERT INTO lead_settings (organization_id, ai_texts_since)
SELECT DISTINCT organization_id, now() FROM lead_sources WHERE id IN ('src_junkyardgold', 'src_tagorefusion')
ON CONFLICT (organization_id) DO UPDATE SET ai_texts_since = coalesce(lead_settings.ai_texts_since, excluded.ai_texts_since);
