-- Supabase는 public 스키마의 테이블을 REST API(anon 키)로 노출한다.
-- 정책 없이 RLS만 켜서 API로는 읽기·쓰기가 막히게 한다.
-- 서버는 DATABASE_URL(postgres 역할)로 직접 접속하므로 영향받지 않는다.
ALTER TABLE "products" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sources" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "product_aliases" ENABLE ROW LEVEL SECURITY;
