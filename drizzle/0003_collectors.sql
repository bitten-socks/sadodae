CREATE TYPE "public"."city" AS ENUM('fukuoka', 'osaka', 'tokyo');--> statement-breakpoint
CREATE TYPE "public"."price_kind" AS ENUM('online', 'manual');--> statement-breakpoint
CREATE TYPE "public"."run_status" AS ENUM('running', 'ok', 'partial', 'failed');--> statement-breakpoint
CREATE TABLE "collect_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"source_id" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"status" "run_status" DEFAULT 'running' NOT NULL,
	"fetched" integer DEFAULT 0 NOT NULL,
	"matched" integer DEFAULT 0 NOT NULL,
	"products_covered" integer DEFAULT 0 NOT NULL,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "fx_rates" (
	"rate_date" date NOT NULL,
	"quote" text NOT NULL,
	"krw_per_unit" numeric(14, 6) NOT NULL,
	"source" text NOT NULL,
	"published_on" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fx_rates_rate_date_quote_pk" PRIMARY KEY("rate_date","quote")
);
--> statement-breakpoint
CREATE TABLE "prices" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"product_id" text NOT NULL,
	"source_id" text NOT NULL,
	"store_id" integer,
	"run_id" integer,
	"collected_on" date NOT NULL,
	"collected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"currency" text NOT NULL,
	"price" numeric(12, 2) NOT NULL,
	"list_price" numeric(12, 2),
	"kind" "price_kind" NOT NULL,
	"tax_included" boolean,
	"source_sku" text NOT NULL,
	"source_name" text NOT NULL,
	"url" text,
	CONSTRAINT "prices_daily_key" UNIQUE NULLS NOT DISTINCT("source_id","store_id","source_sku","collected_on"),
	CONSTRAINT "price_positive" CHECK ("prices"."price" > 0)
);
--> statement-breakpoint
CREATE TABLE "stores" (
	"id" serial PRIMARY KEY NOT NULL,
	"source_id" text NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"city" "city",
	"url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stores_source_code" UNIQUE("source_id","code")
);
--> statement-breakpoint
ALTER TABLE "collect_runs" ADD CONSTRAINT "collect_runs_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prices" ADD CONSTRAINT "prices_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prices" ADD CONSTRAINT "prices_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prices" ADD CONSTRAINT "prices_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prices" ADD CONSTRAINT "prices_run_id_collect_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."collect_runs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stores" ADD CONSTRAINT "stores_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "collect_runs_source_idx" ON "collect_runs" USING btree ("source_id","started_at");--> statement-breakpoint
CREATE INDEX "prices_product_date_idx" ON "prices" USING btree ("product_id","collected_on");--> statement-breakpoint
-- 0001과 같이 RLS만 켜서 Supabase REST API로는 접근할 수 없게 한다.
ALTER TABLE "stores" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "collect_runs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "prices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fx_rates" ENABLE ROW LEVEL SECURITY;
