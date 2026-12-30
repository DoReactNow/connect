ALTER TABLE "lead_ai_texts" ADD COLUMN "name" text;--> statement-breakpoint
-- Amit, 2026-12-30: one name, Mia, on all four websites. Customers already texting with another name keep that one.
UPDATE lead_ai_texts t SET name = s.ai_name FROM leads l JOIN lead_sources s ON s.id = l.source_id WHERE l.id = t.lead_id AND t.text IS NOT NULL;
--> statement-breakpoint
UPDATE lead_sources SET ai_name = 'Mia' WHERE id IN ('src_junkyardgold', 'src_junkyardusedparts', 'src_tagorefusion', 'src_usedenginetransmission');
