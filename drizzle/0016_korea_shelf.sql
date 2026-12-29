ALTER TABLE "shelf_submissions" ALTER COLUMN "city" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "price_reports" ADD COLUMN "promo_until" date;--> statement-breakpoint
ALTER TABLE "price_reports" ADD COLUMN "submission_id" uuid;--> statement-breakpoint
ALTER TABLE "product_candidates" ADD COLUMN "price_krw" integer;--> statement-breakpoint
ALTER TABLE "product_candidates" ADD COLUMN "regular_krw" integer;--> statement-breakpoint
ALTER TABLE "product_candidates" ADD COLUMN "promo" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "product_candidates" ADD COLUMN "promo_until" date;--> statement-breakpoint
ALTER TABLE "price_reports" ADD CONSTRAINT "price_reports_submission_id_shelf_submissions_id_fk" FOREIGN KEY ("submission_id") REFERENCES "public"."shelf_submissions"("id") ON DELETE set null ON UPDATE no action;