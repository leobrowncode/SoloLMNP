CREATE TABLE "assets" (
	"id" serial PRIMARY KEY NOT NULL,
	"property_id" integer NOT NULL,
	"key" text NOT NULL,
	"group_label" text DEFAULT '' NOT NULL,
	"label" text NOT NULL,
	"category" text NOT NULL,
	"account" text NOT NULL,
	"depreciation_account" text,
	"gross_cents" bigint NOT NULL,
	"duration_months" integer DEFAULT 0 NOT NULL,
	"service_date" date NOT NULL,
	"prior_depreciation_cents" bigint,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assets_gross_positive" CHECK ("assets"."gross_cents" > 0),
	CONSTRAINT "assets_duration" CHECK ("assets"."duration_months" >= 0)
);
--> statement-breakpoint
CREATE TABLE "carryforwards" (
	"id" serial PRIMARY KEY NOT NULL,
	"fiscal_year_id" integer NOT NULL,
	"kind" text NOT NULL,
	"origin_year" integer NOT NULL,
	"amount_cents" bigint NOT NULL,
	CONSTRAINT "carryforwards_kind" CHECK ("carryforwards"."kind" in ('amortissement', 'deficit')),
	CONSTRAINT "carryforwards_positive" CHECK ("carryforwards"."amount_cents" > 0)
);
--> statement-breakpoint
CREATE TABLE "category_rules" (
	"id" serial PRIMARY KEY NOT NULL,
	"pattern" text NOT NULL,
	"account" text NOT NULL,
	"direction" text DEFAULT 'any' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fiscal_years" (
	"id" serial PRIMARY KEY NOT NULL,
	"property_id" integer NOT NULL,
	"year" integer NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"status" text DEFAULT 'brouillon' NOT NULL,
	"opening_bank_cents" bigint DEFAULT 0 NOT NULL,
	"opening_loan_cents" bigint DEFAULT 0 NOT NULL,
	"opening_deposits_cents" bigint DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fiscal_years_dates" CHECK ("fiscal_years"."start_date" <= "fiscal_years"."end_date"),
	CONSTRAINT "fiscal_years_status" CHECK ("fiscal_years"."status" in ('brouillon', 'verifie', 'declare'))
);
--> statement-breakpoint
CREATE TABLE "properties" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"city" text DEFAULT '' NOT NULL,
	"siret" text DEFAULT '' NOT NULL,
	"regime" text DEFAULT 'reel_simplifie' NOT NULL,
	"activity_start" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" serial PRIMARY KEY NOT NULL,
	"fiscal_year_id" integer NOT NULL,
	"date" date NOT NULL,
	"label" text NOT NULL,
	"amount_cents" bigint NOT NULL,
	"account" text,
	"note" text DEFAULT '' NOT NULL,
	"piece" text DEFAULT '' NOT NULL,
	"source" text DEFAULT 'manuel' NOT NULL,
	"import_id" text,
	"group_id" text,
	"source_amount_cents" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transactions_amount_not_zero" CHECK ("transactions"."amount_cents" <> 0),
	CONSTRAINT "transactions_source" CHECK ("transactions"."source" in ('manuel', 'csv', 'ventilation'))
);
--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carryforwards" ADD CONSTRAINT "carryforwards_fiscal_year_id_fiscal_years_id_fk" FOREIGN KEY ("fiscal_year_id") REFERENCES "public"."fiscal_years"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fiscal_years" ADD CONSTRAINT "fiscal_years_property_id_properties_id_fk" FOREIGN KEY ("property_id") REFERENCES "public"."properties"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_fiscal_year_id_fiscal_years_id_fk" FOREIGN KEY ("fiscal_year_id") REFERENCES "public"."fiscal_years"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assets_property_key" ON "assets" USING btree ("property_id","key");--> statement-breakpoint
CREATE UNIQUE INDEX "carryforwards_unique" ON "carryforwards" USING btree ("fiscal_year_id","kind","origin_year");--> statement-breakpoint
CREATE UNIQUE INDEX "fiscal_years_property_year" ON "fiscal_years" USING btree ("property_id","year");--> statement-breakpoint
CREATE INDEX "transactions_year_date" ON "transactions" USING btree ("fiscal_year_id","date");