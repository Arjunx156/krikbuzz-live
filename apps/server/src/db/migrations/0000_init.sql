CREATE TABLE "ask_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" uuid,
	"match_id" text,
	"question" text NOT NULL,
	"answer" text NOT NULL,
	"refused" boolean NOT NULL,
	"tools" jsonb,
	"latency_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "balls" (
	"match_id" text NOT NULL,
	"seq" bigint NOT NULL,
	"instance" integer NOT NULL,
	"innings" smallint NOT NULL,
	"over_no" smallint NOT NULL,
	"ball_in_over" smallint NOT NULL,
	"batting_team" text NOT NULL,
	"bowling_team" text NOT NULL,
	"batter" text NOT NULL,
	"non_striker" text NOT NULL,
	"bowler" text NOT NULL,
	"runs_bat" smallint DEFAULT 0 NOT NULL,
	"extra_type" text,
	"extra_runs" smallint DEFAULT 0 NOT NULL,
	"is_legal" boolean NOT NULL,
	"is_free_hit" boolean DEFAULT false NOT NULL,
	"wicket_kind" text,
	"player_out" text,
	"fielder" text,
	"shot_angle" smallint,
	"shot_distance" real,
	"total_runs" integer NOT NULL,
	"total_wkts" smallint NOT NULL,
	"legal_balls" integer NOT NULL,
	"target" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "balls_match_id_seq_pk" PRIMARY KEY("match_id","seq"),
	CONSTRAINT "balls_innings" CHECK ("balls"."innings" in (1, 2)),
	CONSTRAINT "balls_extra_type" CHECK ("balls"."extra_type" in ('wide', 'noball', 'bye', 'legbye')),
	CONSTRAINT "balls_wicket_kind" CHECK ("balls"."wicket_kind" in ('bowled', 'caught', 'lbw', 'runout', 'stumped'))
);
--> statement-breakpoint
CREATE TABLE "chat_messages" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"match_id" text NOT NULL,
	"user_id" uuid NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chat_text_length" CHECK (char_length("chat_messages"."text") between 1 and 280)
);
--> statement-breakpoint
CREATE TABLE "commentary" (
	"match_id" text NOT NULL,
	"seq" bigint NOT NULL,
	"text" text NOT NULL,
	"source" text NOT NULL,
	"provider" text,
	"latency_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commentary_match_id_seq_pk" PRIMARY KEY("match_id","seq"),
	CONSTRAINT "commentary_source" CHECK ("commentary"."source" in ('llm', 'cache', 'template'))
);
--> statement-breakpoint
CREATE TABLE "matches" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"status" text NOT NULL,
	"instance" integer DEFAULT 1 NOT NULL,
	"team_a" text NOT NULL,
	"team_b" text NOT NULL,
	"batting_first" text NOT NULL,
	"innings" smallint DEFAULT 1 NOT NULL,
	"target" integer,
	"last_seq" bigint DEFAULT 0 NOT NULL,
	"ball_ms" integer DEFAULT 2500 NOT NULL,
	"paused" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "matches_status" CHECK ("matches"."status" in ('scheduled', 'live', 'innings_break', 'completed'))
);
--> statement-breakpoint
CREATE TABLE "moderation_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" uuid,
	"match_id" text,
	"text" text NOT NULL,
	"verdict" text NOT NULL,
	"layer" text NOT NULL,
	"reason" text,
	"latency_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "moderation_verdict" CHECK ("moderation_log"."verdict" in ('allow', 'block')),
	CONSTRAINT "moderation_layer" CHECK ("moderation_log"."layer" in ('local', 'llm', 'failsafe'))
);
--> statement-breakpoint
CREATE TABLE "predictions" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"match_id" text NOT NULL,
	"instance" integer NOT NULL,
	"innings" smallint NOT NULL,
	"over_no" smallint NOT NULL,
	"user_id" uuid NOT NULL,
	"bucket" text NOT NULL,
	"points" smallint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "predictions_one_per_over" UNIQUE("match_id","instance","innings","over_no","user_id"),
	CONSTRAINT "predictions_bucket" CHECK ("predictions"."bucket" in ('0-5', '6-10', '11+'))
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"user_id" uuid,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"match_id" text DEFAULT 'demo' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_subscriptions_endpoint_unique" UNIQUE("endpoint")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" text DEFAULT 'fan' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "users_name_length" CHECK (char_length("users"."name") between 1 and 60),
	CONSTRAINT "users_role" CHECK ("users"."role" in ('fan', 'admin'))
);
--> statement-breakpoint
ALTER TABLE "balls" ADD CONSTRAINT "balls_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commentary" ADD CONSTRAINT "commentary_match_id_seq_balls_match_id_seq_fk" FOREIGN KEY ("match_id","seq") REFERENCES "public"."balls"("match_id","seq") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "balls_match_instance_innings" ON "balls" USING btree ("match_id","instance","innings","seq");--> statement-breakpoint
CREATE INDEX "chat_recent" ON "chat_messages" USING btree ("match_id","id" desc);--> statement-breakpoint
CREATE INDEX "predictions_board" ON "predictions" USING btree ("match_id","instance","user_id") WHERE "predictions"."points" is not null;