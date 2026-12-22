ALTER TABLE "fair_prices" ADD COLUMN "duty_free_krw" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "fair_prices" ADD COLUMN "duty_free_source_name" text;--> statement-breakpoint
ALTER TABLE "fair_prices" ADD COLUMN "duty_free_price" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "fair_prices" ADD COLUMN "duty_free_currency" text;--> statement-breakpoint
ALTER TABLE "fair_prices" ADD COLUMN "duty_free_on" date;--> statement-breakpoint
ALTER TABLE "fair_prices" ADD COLUMN "duty_free_url" text;--> statement-breakpoint
ALTER TABLE "fair_prices" ADD COLUMN "retail_krw" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "fair_prices" ADD COLUMN "retail_source_name" text;--> statement-breakpoint
ALTER TABLE "fair_prices" ADD COLUMN "retail_on" date;--> statement-breakpoint
ALTER TABLE "fair_prices" ADD COLUMN "retail_url" text;