CREATE TABLE "lead_access_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"subject_kind" text NOT NULL,
	"subject_id" text NOT NULL,
	"level" text NOT NULL,
	"team_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"location_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"user_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"source_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"see_unassigned" boolean,
	"mask_contact" boolean DEFAULT false NOT NULL,
	"can_export" boolean,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text
);
--> statement-breakpoint
ALTER TABLE "lead_access_rules" ADD CONSTRAINT "lead_access_rules_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_access_rules" ADD CONSTRAINT "lead_access_rules_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lead_access_subject_uniq" ON "lead_access_rules" USING btree ("organization_id","subject_kind","subject_id");--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON lead_access_rules TO connect_app;
--> statement-breakpoint
ALTER TABLE lead_access_rules ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON lead_access_rules;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON lead_access_rules USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
