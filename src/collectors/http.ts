// 수집 대상 사이트에 부담을 주지 않는 fetch (spec §6-3).
// - 요청 사이 최소 간격을 지킨다 (출처마다 다름)
// - 고정 User-Agent로 누가 요청하는지 밝힌다
// - 차단 응답(403·406·429)이면 다시 시도하지 않고 멈춘다. 차단을 우회하지 않는다.

export const USER_AGENT = "SadodaeBot/0.1 (+https://github.com/bitten-socks/sadodae)";

export class BlockedError extends Error {
  constructor(
    public readonly status: number,
    url: string,
  ) {
    super(`차단 응답 ${status}: ${url}`);
    this.name = "BlockedError";
  }
}

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    url: string,
  ) {
    super(`HTTP ${status}: ${url}`);
    this.name = "HttpError";
  }
}

const BLOCK_STATUSES = new Set([403, 406, 429]);

export interface PoliteFetchOptions {
  minIntervalMs: number;
  timeoutMs?: number;
  retries?: number; // 5xx·네트워크 오류일 때만
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function createPoliteFetch(opts: PoliteFetchOptions) {
  const {
    minIntervalMs,
    timeoutMs = 20_000,
    retries = 2,
    fetchImpl = fetch,
    sleep = realSleep,
    now = Date.now,
  } = opts;
  let last = -Infinity;

  async function waitTurn() {
    const wait = last + minIntervalMs - now();
    if (wait > 0) await sleep(wait);
    last = now();
  }

  return async function politeFetch(url: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    if (!headers.has("user-agent")) headers.set("user-agent", USER_AGENT);

    for (let attempt = 0; ; attempt++) {
      await waitTurn();
      let res: Response;
      try {
        res = await fetchImpl(url, { ...init, headers, signal: AbortSignal.timeout(timeoutMs) });
      } catch (err) {
        if (attempt < retries) continue;
        throw err;
      }
      if (res.ok) return res;
      if (BLOCK_STATUSES.has(res.status)) throw new BlockedError(res.status, url);
      if (res.status >= 500 && attempt < retries) {
        await sleep(minIntervalMs * (attempt + 1)); // 서버가 힘들면 더 천천히
        continue;
      }
      throw new HttpError(res.status, url);
    }
  };
}
