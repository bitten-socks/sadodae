-- 카탈로그 번호를 다시 매길 때(제품 빼기·순서 바꾸기) 시드가 한 트랜잭션 안에서
-- 번호를 맞바꿀 수 있도록, catalog_no 유일 검사를 커밋 시점으로 미룬다.
ALTER TABLE "products" DROP CONSTRAINT "products_catalog_no_unique";--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_catalog_no_unique" UNIQUE ("catalog_no") DEFERRABLE INITIALLY DEFERRED;
