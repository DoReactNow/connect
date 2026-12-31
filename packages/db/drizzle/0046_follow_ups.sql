ALTER TABLE "lead_settings" ADD COLUMN "ai_follow_ups_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "ai_done_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "ai_done_why" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "ai_not_before" timestamp with time zone;--> statement-breakpoint
-- Amit, 2026-12-31: she follows up until the customer buys or says stop. On wherever she already texts.
UPDATE lead_settings SET ai_follow_ups_since = now() WHERE ai_texts_since IS NOT NULL;