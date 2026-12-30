-- Ava (Junkyard Used Parts) and Nora (Used Engine Transmission) switched on, after Amit added their AI keys (2026-12-30) and both
-- passed the tests with the real AI. From now on she also answers texts that waited for an agent, so for every website only what
-- customers send from now on counts: the backlog is left alone.
UPDATE lead_sources SET ai_mode = 'on', ai_since = now() WHERE id IN ('src_junkyardusedparts', 'src_usedenginetransmission') AND ai_mode = 'off';
--> statement-breakpoint
UPDATE lead_sources SET ai_since = now() WHERE ai_mode <> 'off';
