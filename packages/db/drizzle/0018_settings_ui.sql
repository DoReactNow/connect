ALTER TABLE "notification_prefs" ADD COLUMN "mobile_off" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_prefs" ADD COLUMN "desktop_off" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "user_prefs" ADD COLUMN "clock" text DEFAULT '12h' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_prefs" ADD COLUMN "week_start" text DEFAULT 'mon' NOT NULL;