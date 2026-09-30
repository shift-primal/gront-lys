CREATE TABLE "case_section" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"case_id" uuid NOT NULL,
	"section_key" text NOT NULL,
	"content" jsonb NOT NULL,
	CONSTRAINT "case_section_school_scope_key" UNIQUE("school_id","id"),
	CONSTRAINT "case_section_key_unique" UNIQUE("school_id","case_id","section_key"),
	CONSTRAINT "case_section_content_object" CHECK (jsonb_typeof(content) = 'object' and octet_length(content::text) <= 65536)
);
--> statement-breakpoint
ALTER TABLE "case_section" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "case_section" ADD CONSTRAINT "case_section_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_section" ADD CONSTRAINT "case_section_case_fk" FOREIGN KEY ("school_id","case_id") REFERENCES "public"."case_file"("school_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "case_section_app_all" ON "case_section" AS PERMISSIVE FOR ALL TO "gront_lys_app" USING (school_id = app_school_id()) WITH CHECK (school_id = app_school_id());--> statement-breakpoint
CREATE POLICY "case_section_app_open_insert" ON "case_section" AS RESTRICTIVE FOR INSERT TO "gront_lys_app" WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "case_section_app_open_update" ON "case_section" AS RESTRICTIVE FOR UPDATE TO "gront_lys_app" USING (not app_school_is_closed()) WITH CHECK (not app_school_is_closed());--> statement-breakpoint
CREATE POLICY "case_section_app_open_delete" ON "case_section" AS RESTRICTIVE FOR DELETE TO "gront_lys_app" USING (not app_school_is_closed());--> statement-breakpoint
ALTER TABLE "case_section" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER case_section_touch BEFORE UPDATE ON "case_section"
  FOR EACH ROW EXECUTE FUNCTION app_touch_row();
--> statement-breakpoint
GRANT SELECT, INSERT ON "case_section" TO gront_lys_app;
--> statement-breakpoint
GRANT UPDATE (content) ON "case_section" TO gront_lys_app;
