ALTER TABLE "push_subscriptions" ADD COLUMN "until_instance" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD COLUMN "last_sent_at" timestamp with time zone;