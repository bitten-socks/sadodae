CREATE TYPE "public"."shelf_capture" AS ENUM('live', 'file');--> statement-breakpoint
CREATE TYPE "public"."shelf_mode" AS ENUM('single', 'shelf');--> statement-breakpoint
CREATE TYPE "public"."shelf_status" AS ENUM('pending', 'ok', 'failed', 'refused');--> statement-breakpoint
ALTER TYPE "public"."price_kind" ADD VALUE 'shelf';--> statement-breakpoint
CREATE TABLE "shelf_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_on" date NOT NULL,
	"mode" "shelf_mode" NOT NULL,
	"device_id" text NOT NULL,
	"ip_hash" text NOT NULL,
	"city" "city" NOT NULL,
	"store_id" integer,
	"capture" "shelf_capture" NOT NULL,
	"in_city" boolean,
	"image_hash" text,
	"model" text NOT NULL,
	"status" "shelf_status" DEFAULT 'pending' NOT NULL,
	"recognized_count" integer DEFAULT 0 NOT NULL,
	"priced_count" integer DEFAULT 0 NOT NULL,
	"usd" numeric(10, 6),
	"reward_eligible" boolean DEFAULT false NOT NULL,
	"reward_reason" text,
	"confirmed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "shelf_submissions" ADD CONSTRAINT "shelf_submissions_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shelf_submissions_device_idx" ON "shelf_submissions" USING btree ("device_id","created_on");--> statement-breakpoint
CREATE INDEX "shelf_submissions_ip_idx" ON "shelf_submissions" USING btree ("ip_hash","created_on");--> statement-breakpoint
CREATE INDEX "shelf_submissions_day_idx" ON "shelf_submissions" USING btree ("created_on");--> statement-breakpoint
-- RLS만 켜고 정책은 두지 않는다 (0001과 같은 이유: Supabase REST API로 읽기·쓰기 차단, 서버는 직접 접속)
ALTER TABLE "shelf_submissions" ENABLE ROW LEVEL SECURITY;
