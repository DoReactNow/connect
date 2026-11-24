-- Chat: full-text search column (Postgres built-in search, 'simple' config = works for English + Hinglish words)
ALTER TABLE messages ADD COLUMN IF NOT EXISTS body_tsv tsvector GENERATED ALWAYS AS (to_tsvector('simple', coalesce(body, ''))) STORED;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS messages_body_tsv_idx ON messages USING gin (body_tsv);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON conversations, conversation_members, messages, reactions, pins, attachments, thread_follows, notification_prefs, chat_settings TO connect_app;
--> statement-breakpoint
ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON conversations;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON conversations USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE conversation_members ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON conversation_members;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON conversation_members USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON messages;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON messages USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE reactions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON reactions;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON reactions USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE pins ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON pins;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON pins USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE attachments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON attachments;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON attachments USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE thread_follows ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON thread_follows;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON thread_follows USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE notification_prefs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON notification_prefs;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON notification_prefs USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE chat_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON chat_settings;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON chat_settings USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
