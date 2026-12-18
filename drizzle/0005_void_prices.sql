ALTER TABLE "prices" ADD COLUMN "voided_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "prices" ADD COLUMN "void_reason" text;