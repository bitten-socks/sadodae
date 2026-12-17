CREATE TYPE "public"."alias_kind" AS ENUM('name', 'source_sku', 'jan');--> statement-breakpoint
CREATE TYPE "public"."category" AS ENUM('whisky', 'sake', 'wine');--> statement-breakpoint
CREATE TYPE "public"."country" AS ENUM('KR', 'JP');--> statement-breakpoint
CREATE TYPE "public"."price_band" AS ENUM('A', 'B', 'C');--> statement-breakpoint
CREATE TYPE "public"."subcategory" AS ENUM('japanese_whisky', 'scotch', 'bourbon', 'sake', 'champagne');--> statement-breakpoint
CREATE TABLE "product_aliases" (
	"id" serial PRIMARY KEY NOT NULL,
	"product_id" text NOT NULL,
	"source_id" text,
	"kind" "alias_kind" NOT NULL,
	"value" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_aliases_key" UNIQUE NULLS NOT DISTINCT("source_id","kind","value")
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" text PRIMARY KEY NOT NULL,
	"catalog_no" integer NOT NULL,
	"category" "category" NOT NULL,
	"subcategory" "subcategory" NOT NULL,
	"brand" text NOT NULL,
	"name_ko" text NOT NULL,
	"name_ja" text NOT NULL,
	"name_en" text NOT NULL,
	"volume_ml" integer NOT NULL,
	"age_years" integer,
	"price_band_est" "price_band" NOT NULL,
	"is_limited" boolean DEFAULT false NOT NULL,
	"is_borderline" boolean DEFAULT false NOT NULL,
	"note" text,
	"match_excludes" text[] DEFAULT '{}'::text[] NOT NULL,
	"image_url" text,
	"image_source" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "products_catalog_no_unique" UNIQUE("catalog_no"),
	CONSTRAINT "catalog_no_range" CHECK ("products"."catalog_no" between 1 and 100),
	CONSTRAINT "volume_positive" CHECK ("products"."volume_ml" > 0)
);
--> statement-breakpoint
CREATE TABLE "sources" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"country" "country" NOT NULL,
	"currency" text NOT NULL,
	"url" text NOT NULL,
	"terms_checked_at" timestamp with time zone,
	"terms_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "product_aliases" ADD CONSTRAINT "product_aliases_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_aliases" ADD CONSTRAINT "product_aliases_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_aliases_product_idx" ON "product_aliases" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "products_category_idx" ON "products" USING btree ("category");