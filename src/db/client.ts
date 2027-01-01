import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

// Supabase Transaction pooler(포트 6543)는 prepared statement를 지원하지 않는다.
function createDb(url: string) {
  // 한 연결에 쿼리를 겹쳐 보내면(기본 100) 풀러에서 응답이 끊겨 화면이 끝없이 멈춘다 (2027-01-01 재현). 하나씩 보낸다.
  const client = postgres(url, { prepare: false, max: 5, max_pipeline: 1 });
  return drizzle(client, { schema });
}

type Db = ReturnType<typeof createDb>;

const globalForDb = globalThis as unknown as { __sadodaeDb?: Db };

/** DATABASE_URL이 없으면 null. 화면에서 안내 문구를 보여주기 위해 예외 대신 null을 돌려준다. */
export function getDb(): Db | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  globalForDb.__sadodaeDb ??= createDb(url);
  return globalForDb.__sadodaeDb;
}
