CREATE TABLE "lead_sales" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"external_id" text NOT NULL,
	"lead_id" uuid NOT NULL,
	"matched_by" text NOT NULL,
	"amount" numeric(12, 2) DEFAULT 0 NOT NULL,
	"order_day" date NOT NULL,
	"sold_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lead_sales" ADD CONSTRAINT "lead_sales_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_sales" ADD CONSTRAINT "lead_sales_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lead_sales_org_external_uniq" ON "lead_sales" USING btree ("organization_id","external_id");--> statement-breakpoint
CREATE INDEX "lead_sales_lead_idx" ON "lead_sales" USING btree ("lead_id");--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON lead_sales TO connect_app;
--> statement-breakpoint
ALTER TABLE lead_sales ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON lead_sales;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON lead_sales USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
