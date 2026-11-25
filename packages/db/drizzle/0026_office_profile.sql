ALTER TABLE "member_profiles" ADD COLUMN "department" text;--> statement-breakpoint
ALTER TABLE "member_profiles" ADD COLUMN "work_phone" text;--> statement-breakpoint
ALTER TABLE "member_profiles" ADD COLUMN "work_phone_visibility" text DEFAULT 'everyone' NOT NULL;--> statement-breakpoint
ALTER TABLE "member_profiles" ADD COLUMN "mobile_phone" text;--> statement-breakpoint
ALTER TABLE "member_profiles" ADD COLUMN "mobile_phone_visibility" text DEFAULT 'admins' NOT NULL;--> statement-breakpoint
ALTER TABLE "member_profiles" ADD COLUMN "email_visibility" text DEFAULT 'everyone' NOT NULL;--> statement-breakpoint
ALTER TABLE "member_profiles" ADD COLUMN "pronouns" text;--> statement-breakpoint
ALTER TABLE "member_profiles" ADD COLUMN "about" text;--> statement-breakpoint
ALTER TABLE "member_profiles" ADD COLUMN "birthday" text;--> statement-breakpoint
ALTER TABLE "member_profiles" ADD COLUMN "birthday_visibility" text DEFAULT 'everyone' NOT NULL;