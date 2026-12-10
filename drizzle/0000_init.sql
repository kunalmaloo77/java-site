CREATE TYPE "public"."difficulty" AS ENUM('EASY', 'MEDIUM', 'HARD');--> statement-breakpoint
CREATE TYPE "public"."resource_type" AS ENUM('YOUTUBE', 'ARTICLE');--> statement-breakpoint
CREATE TABLE "curated_resources" (
	"id" serial PRIMARY KEY NOT NULL,
	"module_id" integer NOT NULL,
	"title" text NOT NULL,
	"url" text NOT NULL,
	"resource_type" "resource_type" NOT NULL,
	"source_name" text NOT NULL,
	"duration_label" text NOT NULL,
	"topic_focus" text
);
--> statement-breakpoint
CREATE TABLE "interview_questions" (
	"id" serial PRIMARY KEY NOT NULL,
	"module_id" integer NOT NULL,
	"difficulty" "difficulty" NOT NULL,
	"category" text NOT NULL,
	"question" text NOT NULL,
	"elevator_pitch" text NOT NULL,
	"deep_explanation" text NOT NULL,
	"code_snippet" text,
	"followup_trap" text NOT NULL,
	"is_custom" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "modules" (
	"id" serial PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"order_index" integer NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"concept_markdown" text NOT NULL,
	"java_code_snippet" text NOT NULL,
	"file_name" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "quiz_questions" (
	"id" serial PRIMARY KEY NOT NULL,
	"module_id" integer NOT NULL,
	"question_text" text NOT NULL,
	"code_snippet" text,
	"options" jsonb NOT NULL,
	"correct_option_index" integer NOT NULL,
	"explanation" text NOT NULL,
	"is_custom" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_progress" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_key" text NOT NULL,
	"completed_module_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"completed_subtopics" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"quiz_scores" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"question_statuses" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "curated_resources" ADD CONSTRAINT "curated_resources_module_id_modules_id_fk" FOREIGN KEY ("module_id") REFERENCES "public"."modules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interview_questions" ADD CONSTRAINT "interview_questions_module_id_modules_id_fk" FOREIGN KEY ("module_id") REFERENCES "public"."modules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_questions" ADD CONSTRAINT "quiz_questions_module_id_modules_id_fk" FOREIGN KEY ("module_id") REFERENCES "public"."modules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "curated_resources_module_idx" ON "curated_resources" USING btree ("module_id");--> statement-breakpoint
CREATE INDEX "interview_questions_module_idx" ON "interview_questions" USING btree ("module_id");--> statement-breakpoint
CREATE INDEX "interview_questions_category_idx" ON "interview_questions" USING btree ("category");--> statement-breakpoint
CREATE UNIQUE INDEX "modules_slug_idx" ON "modules" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "quiz_questions_module_idx" ON "quiz_questions" USING btree ("module_id");--> statement-breakpoint
CREATE UNIQUE INDEX "user_progress_user_key_idx" ON "user_progress" USING btree ("user_key");