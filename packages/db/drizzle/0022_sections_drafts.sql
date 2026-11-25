CREATE TABLE "chat_sections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "message_drafts" (
	"organization_id" text NOT NULL,
	"user_id" text NOT NULL,
	"target" text NOT NULL,
	"conversation_id" uuid NOT NULL,
	"body" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "message_drafts_organization_id_user_id_target_pk" PRIMARY KEY("organization_id","user_id","target")
);
--> statement-breakpoint
ALTER TABLE "conversation_members" ADD COLUMN "section_id" uuid;--> statement-breakpoint
ALTER TABLE "chat_sections" ADD CONSTRAINT "chat_sections_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_sections" ADD CONSTRAINT "chat_sections_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_drafts" ADD CONSTRAINT "message_drafts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_drafts" ADD CONSTRAINT "message_drafts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_drafts" ADD CONSTRAINT "message_drafts_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chat_sections_user_idx" ON "chat_sections" USING btree ("organization_id","user_id","position");--> statement-breakpoint
-- A deleted section puts its conversations back in the usual Channels / Direct messages groups
ALTER TABLE "conversation_members" ADD CONSTRAINT "conversation_members_section_id_chat_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."chat_sections"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON chat_sections TO connect_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON message_drafts TO connect_app;
--> statement-breakpoint
ALTER TABLE chat_sections ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON chat_sections;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON chat_sections USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE message_drafts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON message_drafts;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON message_drafts USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
