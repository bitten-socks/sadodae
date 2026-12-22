CREATE TYPE "public"."product_origin" AS ENUM('catalog', 'auto', 'reviewed');--> statement-breakpoint
CREATE TABLE "product_candidates" (
	"id" serial PRIMARY KEY NOT NULL,
	"submission_id" uuid,
	"label_text" text NOT NULL,
	"volume_ml" integer,
	"age_years" integer,
	"price_yen" integer,
	"city" "city",
	"store_id" integer,
	"observed_on" date NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"product_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "products" DROP CONSTRAINT "catalog_no_range";--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "catalog_no" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "subcategory" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "name_ja" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "name_en" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "price_band_est" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "origin" "product_origin" DEFAULT 'catalog' NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "names_verified" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "match_names" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "product_candidates" ADD CONSTRAINT "product_candidates_submission_id_shelf_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."shelf_submissions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_candidates" ADD CONSTRAINT "product_candidates_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_candidates" ADD CONSTRAINT "product_candidates_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "product_candidates_status_idx" ON "product_candidates" USING btree ("status");--> statement-breakpoint
ALTER TABLE "product_candidates" ENABLE ROW LEVEL SECURITY;