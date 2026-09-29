CREATE TABLE "licence_class" (
	"code" text PRIMARY KEY NOT NULL,
	"label" text NOT NULL,
	"sort_order" integer NOT NULL,
	"deputy_area" text,
	CONSTRAINT "licence_class_sort_order_unique" UNIQUE("sort_order"),
	CONSTRAINT "licence_class_deputy_area_valid" CHECK (deputy_area in ('mc', 'am146', 'tractor'))
);
--> statement-breakpoint
CREATE TABLE "member" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"school_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"user_id" uuid,
	"given_name" text,
	"family_name" text,
	"role" text NOT NULL,
	"status" text NOT NULL,
	"anonymised_at" timestamp with time zone,
	CONSTRAINT "member_school_scope_key" UNIQUE("school_id","id"),
	CONSTRAINT "member_role_valid" CHECK (role in ('faglig_leder', 'deputy_lead', 'teacher', 'office')),
	CONSTRAINT "member_status_valid" CHECK (status in ('no_login', 'invited', 'active', 'deactivated')),
	CONSTRAINT "member_login_matches_status" CHECK ((user_id is null) = (status = 'no_login' or anonymised_at is not null)),
	CONSTRAINT "member_named_unless_anonymised" CHECK (anonymised_at is not null or (given_name is not null and family_name is not null)),
	CONSTRAINT "member_anonymised_is_deactivated" CHECK (anonymised_at is null or status = 'deactivated')
);
--> statement-breakpoint
ALTER TABLE "member" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "school" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"slug" text NOT NULL,
	"display_name" text NOT NULL,
	"org_number" char(9) NOT NULL,
	"legal_name" text,
	"approval_reference" text,
	"visit_street" text,
	"visit_postcode" text,
	"visit_city" text,
	"postal_street" text,
	"postal_postcode" text,
	"postal_city" text,
	"contact_name" text,
	"contact_phone" text,
	"contact_email" text,
	"status" text DEFAULT 'active' NOT NULL,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "school_slug_unique" UNIQUE("slug"),
	CONSTRAINT "school_slug_format" CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) between 3 and 48),
	CONSTRAINT "school_org_number_valid" CHECK (is_valid_org_number(org_number)),
	CONSTRAINT "school_visit_postcode_format" CHECK (visit_postcode ~ '^\d{4}$'),
	CONSTRAINT "school_postal_postcode_format" CHECK (postal_postcode ~ '^\d{4}$'),
	CONSTRAINT "school_status_valid" CHECK (status in ('active', 'suspended', 'closed')),
	CONSTRAINT "school_closed_at_matches_status" CHECK ((closed_at is not null) = (status = 'closed'))
);
--> statement-breakpoint
ALTER TABLE "school" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "system_admin" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"last_school_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "member" ADD CONSTRAINT "member_school_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member" ADD CONSTRAINT "member_user_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "system_admin" ADD CONSTRAINT "system_admin_user_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_last_school_fk" FOREIGN KEY ("last_school_id") REFERENCES "public"."school"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "member_one_per_account" ON "member" USING btree ("school_id","user_id") WHERE user_id is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "member_one_faglig_leder" ON "member" USING btree ("school_id") WHERE role = 'faglig_leder' and status in ('invited', 'active');--> statement-breakpoint
CREATE INDEX "member_user_id_idx" ON "member" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "user_email_lower_unique" ON "user" USING btree (lower("email"));--> statement-breakpoint
CREATE VIEW "public"."platform_member" AS (select "id", "school_id", "user_id", "role", "status", "anonymised_at", "created_at" from "member");--> statement-breakpoint
CREATE POLICY "member_app_select" ON "member" AS PERMISSIVE FOR SELECT TO "gront_lys_app" USING (school_id = app_school_id() or (app_school_id() is null and user_id = app_user_id()));--> statement-breakpoint
CREATE POLICY "member_app_insert" ON "member" AS PERMISSIVE FOR INSERT TO "gront_lys_app" WITH CHECK (school_id = app_school_id());--> statement-breakpoint
CREATE POLICY "member_app_update" ON "member" AS PERMISSIVE FOR UPDATE TO "gront_lys_app" USING (school_id = app_school_id()) WITH CHECK (school_id = app_school_id());--> statement-breakpoint
CREATE POLICY "member_platform_all" ON "member" AS PERMISSIVE FOR ALL TO "gront_lys_platform" USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY "school_app_select" ON "school" AS PERMISSIVE FOR SELECT TO "gront_lys_app" USING (id = app_school_id() or (app_school_id() is null and exists (select 1 from member m where m.school_id = school.id and m.user_id = app_user_id() and m.status = 'active')));--> statement-breakpoint
CREATE POLICY "school_app_update" ON "school" AS PERMISSIVE FOR UPDATE TO "gront_lys_app" USING (id = app_school_id()) WITH CHECK (id = app_school_id());--> statement-breakpoint
CREATE POLICY "school_platform_all" ON "school" AS PERMISSIVE FOR ALL TO "gront_lys_platform" USING (true) WITH CHECK (true);