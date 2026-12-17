import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

// Supabase Transaction pooler(포트 6543)는 prepared statement를 지원하지 않는다.
function createDb(url: string) {
  const client = postgres(url, { prepare: false, max: 5 });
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
