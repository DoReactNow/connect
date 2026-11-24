GRANT SELECT, INSERT, UPDATE, DELETE ON locations, teams, team_members, member_profiles, org_settings, ip_rules, projects, project_members, tasks, task_assignees, task_watchers, task_checklist, task_dependencies, task_comments, task_attachments, task_activity, task_automations, task_templates, user_prefs TO connect_app;
--> statement-breakpoint
-- Task search (same as chat)
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS search_tsv tsvector GENERATED ALWAYS AS (to_tsvector('simple', coalesce(title,'') || ' ' || coalesce(description,''))) STORED;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS tasks_search_idx ON tasks USING gin (search_tsv);
--> statement-breakpoint
-- JD Fusion's task prefix
INSERT INTO org_settings (organization_id, task_prefix) SELECT id, 'JD' FROM organizations WHERE id = 'org_jdfusion' ON CONFLICT DO NOTHING;
--> statement-breakpoint
ALTER TABLE locations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON locations;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON locations USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE teams ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON teams;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON teams USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE team_members ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON team_members;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON team_members USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE member_profiles ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON member_profiles;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON member_profiles USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE org_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON org_settings;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON org_settings USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE ip_rules ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON ip_rules;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON ip_rules USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON projects;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON projects USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE project_members ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON project_members;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON project_members USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON tasks;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON tasks USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE task_assignees ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON task_assignees;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON task_assignees USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE task_watchers ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON task_watchers;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON task_watchers USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE task_checklist ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON task_checklist;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON task_checklist USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE task_dependencies ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON task_dependencies;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON task_dependencies USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE task_comments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON task_comments;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON task_comments USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE task_attachments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON task_attachments;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON task_attachments USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE task_activity ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON task_activity;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON task_activity USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE task_automations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON task_automations;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON task_automations USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
--> statement-breakpoint
ALTER TABLE task_templates ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON task_templates;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON task_templates USING (organization_id = current_setting('app.org_id', true)) WITH CHECK (organization_id = current_setting('app.org_id', true));
