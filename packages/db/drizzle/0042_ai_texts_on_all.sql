-- Ava (Junkyard Used Parts) and Nora (Used Engine Transmission) switched on, after Amit added their AI keys (2026-12-30) and both
-- passed the tests with the real AI. Only customers who write from now on.
UPDATE lead_sources SET ai_mode = 'on', ai_since = now() WHERE id IN ('src_junkyardusedparts', 'src_usedenginetransmission') AND ai_mode = 'off';
