CREATE TABLE "lead_calls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"lead_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"incoming" boolean DEFAULT false NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"waited_seconds" integer,
	"due_at" timestamp with time zone NOT NULL,
	"extensions" integer DEFAULT 0 NOT NULL,
	"warned_for_at" timestamp with time zone,
	"expired_for_at" timestamp with time zone,
	"ran_out" integer DEFAULT 0 NOT NULL,
	"managers_alerted_at" timestamp with time zone,
	"outcome" text,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lead_settings" ADD COLUMN "tap_to_call_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "lead_settings" ADD COLUMN "call_tap_seconds" integer DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE "lead_settings" ADD COLUMN "call_minutes" integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE "lead_settings" ADD COLUMN "call_extend_minutes" integer DEFAULT 10 NOT NULL;--> statement-breakpoint
ALTER TABLE "lead_settings" ADD COLUMN "call_alert_minutes" integer DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "call_by" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "call_started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "call_due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "call_outcome" text;--> statement-breakpoint
ALTER TABLE "lead_calls" ADD CONSTRAINT "lead_calls_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_calls" ADD CONSTRAINT "lead_calls_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_calls" ADD CONSTRAINT "lead_calls_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lead_calls_open_uniq" ON "lead_calls" USING btree ("lead_id") WHERE "lead_calls"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "lead_calls_due_idx" ON "lead_calls" USING btree ("due_at") WHERE "lead_calls"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "lead_calls_org_started_idx" ON "lead_calls" USING btree ("organization_id","started_at");--> statement-breakpoint
CREATE INDEX "lead_calls_lead_idx" ON "lead_calls" USING btree ("lead_id");--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_call_by_users_id_fk" FOREIGN KEY ("call_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON lead_calls TO connect_app;
--> statement-breakpoint
ALTER TABLE lead_calls ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON lead_calls;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON lead_calls USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
