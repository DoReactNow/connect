CREATE TABLE "lead_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"lead_id" uuid NOT NULL,
	"type" text NOT NULL,
	"actor_user_id" text,
	"actor_label" text,
	"data" jsonb,
	"synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lead_settings" (
	"organization_id" text PRIMARY KEY NOT NULL,
	"timezone" text DEFAULT 'Asia/Kolkata' NOT NULL,
	"shift_start" text DEFAULT '20:00' NOT NULL,
	"shift_end" text DEFAULT '06:00' NOT NULL,
	"shift_days" integer[] DEFAULT '{1,2,3,4,5,6}'::integer[] NOT NULL,
	"reply_limit_minutes" integer DEFAULT 15 NOT NULL,
	"alert_owners" boolean DEFAULT true NOT NULL,
	"alert_user_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"alert_assignee" boolean DEFAULT true NOT NULL,
	"reassign_on_miss" boolean DEFAULT false NOT NULL,
	"repeat_every_minutes" integer,
	"timed_kinds" text[] DEFAULT '{quote,order_request,checkout}'::text[] NOT NULL,
	"notify_admins_on_new" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text
);
--> statement-breakpoint
CREATE TABLE "lead_source_members" (
	"organization_id" text NOT NULL,
	"source_id" text NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lead_source_members_source_id_user_id_pk" PRIMARY KEY("source_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "lead_sources" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"short" text NOT NULL,
	"domain" text NOT NULL,
	"secret" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"assignment_mode" text DEFAULT 'manual' NOT NULL,
	"rr_last_user_id" text,
	"sync_url" text,
	"sync_enabled" boolean DEFAULT false NOT NULL,
	"last_received_at" timestamp with time zone,
	"last_sync_ok_at" timestamp with time zone,
	"last_sync_error_at" timestamp with time zone,
	"last_sync_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lead_webhook_events" (
	"event_id" text PRIMARY KEY NOT NULL,
	"source_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"source_id" text NOT NULL,
	"external_id" text NOT NULL,
	"ref" text,
	"number" integer NOT NULL,
	"kind" text DEFAULT 'quote' NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"status_updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"status_source" text DEFAULT 'site' NOT NULL,
	"name" text,
	"phone" text,
	"email" text,
	"part_type" text,
	"vehicle" text,
	"vin" text,
	"zip" text,
	"city" text,
	"state" text,
	"customer_timezone" text,
	"message" text,
	"admin_url" text,
	"site_assigned_to" text,
	"assigned_to" text,
	"assigned_at" timestamp with time zone,
	"duplicate_of_id" uuid,
	"timed" boolean DEFAULT false NOT NULL,
	"reply_due_at" timestamp with time zone,
	"first_reply_at" timestamp with time zone,
	"first_reply_by" text,
	"first_reply_channel" text,
	"missed_at" timestamp with time zone,
	"miss_count" integer DEFAULT 0 NOT NULL,
	"next_miss_check_at" timestamp with time zone,
	"follow_up_at" timestamp with time zone,
	"follow_up_notified_at" timestamp with time zone,
	"test" boolean DEFAULT false NOT NULL,
	"deleted_at" timestamp with time zone,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "member_status" (
	"organization_id" text NOT NULL,
	"user_id" text NOT NULL,
	"status" text DEFAULT 'available' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_status_organization_id_user_id_pk" PRIMARY KEY("organization_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "lead_events" ADD CONSTRAINT "lead_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_events" ADD CONSTRAINT "lead_events_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_events" ADD CONSTRAINT "lead_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_settings" ADD CONSTRAINT "lead_settings_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_settings" ADD CONSTRAINT "lead_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_source_members" ADD CONSTRAINT "lead_source_members_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_source_members" ADD CONSTRAINT "lead_source_members_source_id_lead_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."lead_sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_source_members" ADD CONSTRAINT "lead_source_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lead_sources" ADD CONSTRAINT "lead_sources_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_source_id_lead_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."lead_sources"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_assigned_to_users_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_status" ADD CONSTRAINT "member_status_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_status" ADD CONSTRAINT "member_status_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lead_events_lead_idx" ON "lead_events" USING btree ("lead_id","created_at");--> statement-breakpoint
CREATE INDEX "lead_sources_org_idx" ON "lead_sources" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "leads_source_external_uniq" ON "leads" USING btree ("source_id","external_id");--> statement-breakpoint
CREATE UNIQUE INDEX "leads_org_number_uniq" ON "leads" USING btree ("organization_id","number");--> statement-breakpoint
CREATE INDEX "leads_org_received_idx" ON "leads" USING btree ("organization_id","received_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "leads_org_assigned_idx" ON "leads" USING btree ("organization_id","assigned_to");--> statement-breakpoint
CREATE INDEX "leads_due_idx" ON "leads" USING btree ("next_miss_check_at") WHERE "leads"."first_reply_at" is null and "leads"."timed";--> statement-breakpoint
CREATE INDEX "leads_followup_idx" ON "leads" USING btree ("follow_up_at") WHERE "leads"."follow_up_notified_at" is null;--> statement-breakpoint
CREATE INDEX "leads_org_phone_idx" ON "leads" USING btree ("organization_id","phone");--> statement-breakpoint
CREATE INDEX "leads_org_email_idx" ON "leads" USING btree ("organization_id","email");