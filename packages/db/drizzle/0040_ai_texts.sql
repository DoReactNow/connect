CREATE TABLE "lead_ai_texts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"lead_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'requested' NOT NULL,
	"text" text,
	"hand_off" text,
	"escalated_at" timestamp with time zone,
	"error" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lead_settings" ADD COLUMN "ai_texts_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lead_settings" ADD COLUMN "ai_wait_seconds" integer DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE "lead_settings" ADD COLUMN "ai_test_phones" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "lead_sources" ADD COLUMN "ai_mode" text DEFAULT 'off' NOT NULL;--> statement-breakpoint
ALTER TABLE "lead_sources" ADD COLUMN "ai_name" text DEFAULT 'Mia' NOT NULL;--> statement-breakpoint
ALTER TABLE "lead_sources" ADD COLUMN "ai_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "last_customer_text_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "last_staff_text_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "ai_paused" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "lead_ai_texts" ADD CONSTRAINT "lead_ai_texts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_ai_texts" ADD CONSTRAINT "lead_ai_texts_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lead_ai_texts_open_uniq" ON "lead_ai_texts" USING btree ("lead_id") WHERE "lead_ai_texts"."status" in ('requested','writing','sending');--> statement-breakpoint
CREATE INDEX "lead_ai_texts_lead_idx" ON "lead_ai_texts" USING btree ("lead_id","created_at");--> statement-breakpoint
CREATE INDEX "lead_ai_texts_todo_idx" ON "lead_ai_texts" USING btree ("created_at") WHERE "lead_ai_texts"."status" in ('requested','writing','sending');--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON lead_ai_texts TO connect_app;
--> statement-breakpoint
ALTER TABLE lead_ai_texts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON lead_ai_texts;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON lead_ai_texts USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
UPDATE lead_sources SET ai_name = CASE id WHEN 'src_junkyardusedparts' THEN 'Ava' WHEN 'src_tagorefusion' THEN 'Claire' WHEN 'src_usedenginetransmission' THEN 'Nora' ELSE ai_name END;
