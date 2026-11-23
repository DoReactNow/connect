-- Tenant guard (row-level security), the "second guard" from docs/STACK.md.
-- App code that serves a user runs inside withOrg(orgId, …), which switches to the non-superuser role
-- connect_app and sets app.org_id. Postgres then hides every row of another organisation, even if a query
-- forgets its WHERE organization_id = … filter. System jobs (migrations, intake, worker) run as the owner.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'connect_app') THEN
    CREATE ROLE connect_app NOLOGIN;
  END IF;
END $$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO connect_app;
--> statement-breakpoint
GRANT SELECT ON users, members, organizations, organization_domains TO connect_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON leads, lead_events, lead_sources, lead_source_members, lead_settings, member_status, notifications, org_features TO connect_app;
--> statement-breakpoint
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON leads;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON leads USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE lead_events ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON lead_events;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON lead_events USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE lead_sources ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON lead_sources;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON lead_sources USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE lead_source_members ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON lead_source_members;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON lead_source_members USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE lead_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON lead_settings;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON lead_settings USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE member_status ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON member_status;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON member_status USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON notifications;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON notifications USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE org_features ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON org_features;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON org_features USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
