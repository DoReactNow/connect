CREATE TABLE "inbox_snoozes" (
	"organization_id" text NOT NULL,
	"user_id" text NOT NULL,
	"item_key" text NOT NULL,
	"until" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inbox_snoozes_organization_id_user_id_item_key_pk" PRIMARY KEY("organization_id","user_id","item_key")
);
--> statement-breakpoint
ALTER TABLE "inbox_snoozes" ADD CONSTRAINT "inbox_snoozes_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbox_snoozes" ADD CONSTRAINT "inbox_snoozes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inbox_snoozes_user_idx" ON "inbox_snoozes" USING btree ("user_id","until");
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON inbox_snoozes TO connect_app;
--> statement-breakpoint
ALTER TABLE inbox_snoozes ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON inbox_snoozes;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON inbox_snoozes USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));