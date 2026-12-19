CREATE TABLE "fair_prices" (
	"computed_on" date NOT NULL,
	"product_id" text NOT NULL,
	"area" text NOT NULL,
	"status" text NOT NULL,
	"hold_reason" text,
	"savings_rate" numeric(6, 4),
	"multi_bottle" boolean NOT NULL,
	"store_count" integer NOT NULL,
	"fx_jpy" numeric(14, 6) NOT NULL,
	"fx_usd" numeric(14, 6) NOT NULL,
	"domestic_krw" numeric(12, 2),
	"domestic_source_id" text,
	"domestic_source_name" text,
	"domestic_price" numeric(12, 2),
	"domestic_currency" text,
	"domestic_on" date,
	"domestic_url" text,
	"best_store_key" text,
	"best_store_name" text,
	"best_source_id" text,
	"best_price_yen" numeric(12, 2),
	"best_tax_free_yen" numeric(12, 2),
	"best_krw" numeric(12, 2),
	"best_on" date,
	"best_url" text,
	"trend_from_on" date,
	"trend_span_days" integer,
	"trend_shop_krw" numeric(12, 2),
	"trend_fx_krw" numeric(12, 2),
	"domestic_min_90d" numeric(12, 2),
	"domestic_max_90d" numeric(12, 2),
	"domestic_days_90d" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fair_prices_computed_on_product_id_area_pk" PRIMARY KEY("computed_on","product_id","area"),
	CONSTRAINT "fair_status" CHECK ("fair_prices"."status" in ('fair', 'not_fair', 'hold'))
);
--> statement-breakpoint
CREATE TABLE "fair_store_prices" (
	"computed_on" date NOT NULL,
	"product_id" text NOT NULL,
	"store_key" text NOT NULL,
	"area" text NOT NULL,
	"store_id" integer,
	"store_name" text NOT NULL,
	"source_id" text NOT NULL,
	"source_sku" text NOT NULL,
	"price_yen" numeric(12, 2) NOT NULL,
	"tax_free_yen" numeric(12, 2) NOT NULL,
	"krw" numeric(12, 2) NOT NULL,
	"observed_on" date NOT NULL,
	"url" text,
	"savings_rate" numeric(6, 4),
	"within_city" boolean NOT NULL,
	"fair" boolean NOT NULL,
	CONSTRAINT "fair_store_prices_computed_on_product_id_store_key_pk" PRIMARY KEY("computed_on","product_id","store_key")
);
--> statement-breakpoint
ALTER TABLE "fair_prices" ADD CONSTRAINT "fair_prices_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fair_store_prices" ADD CONSTRAINT "fair_store_prices_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fair_store_prices" ADD CONSTRAINT "fair_store_prices_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fair_prices_area_idx" ON "fair_prices" USING btree ("computed_on","area");--> statement-breakpoint
ALTER TABLE "fair_prices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "fair_store_prices" ENABLE ROW LEVEL SECURITY;
