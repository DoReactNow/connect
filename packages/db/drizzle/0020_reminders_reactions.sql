CREATE TABLE "message_reminders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"user_id" text NOT NULL,
	"message_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"remind_at" timestamp with time zone NOT NULL,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notification_prefs" ALTER COLUMN "mobile_off" SET DEFAULT '{reactions}'::text[];--> statement-breakpoint
ALTER TABLE "notification_prefs" ALTER COLUMN "desktop_off" SET DEFAULT '{reactions}'::text[];--> statement-breakpoint
ALTER TABLE "notification_prefs" ADD COLUMN "reactions" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "message_reminders" ADD CONSTRAINT "message_reminders_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_reminders" ADD CONSTRAINT "message_reminders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_reminders" ADD CONSTRAINT "message_reminders_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_reminders" ADD CONSTRAINT "message_reminders_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "message_reminders_due_idx" ON "message_reminders" USING btree ("remind_at") WHERE "message_reminders"."sent_at" is null;--> statement-breakpoint
CREATE INDEX "message_reminders_user_idx" ON "message_reminders" USING btree ("organization_id","user_id","remind_at");
--> statement-breakpoint
-- Reaction pushes start off on desktop and phone for everyone (the bell / Activity still shows them).
UPDATE notification_prefs SET mobile_off = array_append(mobile_off, 'reactions') WHERE NOT ('reactions' = ANY(mobile_off));
--> statement-breakpoint
UPDATE notification_prefs SET desktop_off = array_append(desktop_off, 'reactions') WHERE NOT ('reactions' = ANY(desktop_off));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON message_reminders TO connect_app;
--> statement-breakpoint
ALTER TABLE message_reminders ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON message_reminders;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON message_reminders USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));