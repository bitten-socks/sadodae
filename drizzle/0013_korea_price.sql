CREATE TABLE "price_reports" (
	"id" serial PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_on" date NOT NULL,
	"product_id" text NOT NULL,
	"price_krw" integer NOT NULL,
	"promo" boolean DEFAULT false NOT NULL,
	"chain" text,
	"store_name" text,
	"region" text,
	"device_id" text NOT NULL,
	"ip_hash" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"reviewed_at" timestamp with time zone,
	CONSTRAINT "price_report_positive" CHECK ("price_reports"."price_krw" > 0)
);
--> statement-breakpoint
ALTER TABLE "fair_prices" ADD COLUMN "retail_store_count" integer;--> statement-breakpoint
ALTER TABLE "fair_prices" ADD COLUMN "retail_min_krw" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "fair_prices" ADD COLUMN "retail_max_krw" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "fair_prices" ADD COLUMN "retail_promo_krw" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "fair_prices" ADD COLUMN "retail_promo_on" date;--> statement-breakpoint
ALTER TABLE "prices" ADD COLUMN "promo" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "stores" ADD COLUMN "chain" text;--> statement-breakpoint
ALTER TABLE "stores" ADD COLUMN "region" text;--> statement-breakpoint
ALTER TABLE "price_reports" ADD CONSTRAINT "price_reports_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "price_reports_status_idx" ON "price_reports" USING btree ("status");--> statement-breakpoint
CREATE INDEX "price_reports_day_idx" ON "price_reports" USING btree ("created_on");--> statement-breakpoint
ALTER TABLE "price_reports" ENABLE ROW LEVEL SECURITY;