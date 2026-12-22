ALTER TABLE "product_candidates" ADD COLUMN "name_ko" text;--> statement-breakpoint
ALTER TABLE "product_candidates" ADD COLUMN "name_en" text;--> statement-breakpoint
ALTER TABLE "product_candidates" ADD COLUMN "category" "category";--> statement-breakpoint
ALTER TABLE "product_candidates" ADD COLUMN "reviewed_at" timestamp with time zone;