// 매대 사진 부정 방지·리워드 자격·호출 한도 (spec §4-4, §8-④). 순수 함수.
// 4단계는 자격만 기록하고, 실제 지급(사진 3장 = 이용권 1일)과 하루·여행 상한은 로그인 구현 때 한다.
import { hamming } from "./hash";
import type { ShelfMode } from "./recognize";

export type City = "fukuoka" | "osaka" | "tokyo";
export type Capture = "live" | "file";

/** 리워드 자격에 필요한 "가격까지 읽힌 100종 제품" 수 (spec §4-2 예시값, 2026-12-21 초기값) */
export const MIN_PRICED_FOR_REWARD = 5;
/** 이 거리(비트) 이하면 비슷한 사진으로 본다 */
export const SIMILAR_HASH_DISTANCE = 10;

/** 도시 중심과 반경(km). 촬영 위치가 이 안이어야 자격 */
export const CITY_AREA: Record<City, { lat: number; lng: number; km: number }> = {
  fukuoka: { lat: 33.5902, lng: 130.4017, km: 20 }, // 텐진
  osaka: { lat: 34.6937, lng: 135.5023, km: 25 },
  tokyo: { lat: 35.6812, lng: 139.7671, km: 35 }, // 도쿄역
};

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** 위치가 도시 안인지. 위치를 모르면 null (브라우저에서 계산하고 결과만 보낸다. 좌표는 저장하지 않음) */
export function inCity(city: City, pos: { lat: number; lng: number } | null): boolean | null {
  if (!pos) return null;
  const area = CITY_AREA[city];
  return distanceKm(area, pos) <= area.km;
}

export interface RewardInput {
  mode: ShelfMode;
  capture: Capture;
  inCity: boolean | null;
  pricedCount: number; // 가격까지 읽힌 100종 제품 수(같은 제품은 한 번)
  hash: string | null;
  /** 같은 기기가 그날 이미 낸 사진들의 지문 (매장 이름은 자유롭게 적을 수 있어 매장으로 나누지 않는다) */
  earlierHashes: string[];
}

export type RewardReason = "ok" | "single_mode" | "not_live" | "no_location" | "outside_city" | "too_few" | "no_hash" | "similar_photo";

export const REWARD_REASON_TEXT: Record<RewardReason, string> = {
  ok: "이 사진은 이용권 적립 대상이에요 (로그인 기능이 생기면 지급해요)",
  single_mode: "단품 확인은 적립 대상이 아니에요",
  not_live: "앨범에서 고른 사진은 적립 대상이 아니에요. 카메라로 바로 찍어 주세요",
  no_location: "위치 확인을 허용해야 적립돼요",
  outside_city: "고른 도시 밖에서 찍은 사진은 적립되지 않아요",
  too_few: `인기 100종이 ${MIN_PRICED_FOR_REWARD}병 이상 가격과 함께 보여야 적립돼요`,
  no_hash: "사진 확인 정보를 받지 못해 적립되지 않아요. 다시 찍어 주세요",
  similar_photo: "오늘 비슷한 사진을 이미 찍었어요",
};

/** 첫 번째로 걸린 이유를 돌려준다(모두 맞으면 ok) */
export function rewardDecision(r: RewardInput): { eligible: boolean; reason: RewardReason } {
  const no = (reason: RewardReason) => ({ eligible: false, reason });
  if (r.mode !== "shelf") return no("single_mode");
  if (r.capture !== "live") return no("not_live");
  if (r.inCity == null) return no("no_location");
  if (!r.inCity) return no("outside_city");
  if (r.pricedCount < MIN_PRICED_FOR_REWARD) return no("too_few");
  const hash = r.hash;
  if (!hash) return no("no_hash"); // 지문이 없으면 반복 사진인지 알 수 없다
  if (r.earlierHashes.some((h) => hamming(h, hash) <= SIMILAR_HASH_DISTANCE)) return no("similar_photo");
  return { eligible: true, reason: "ok" };
}

// ── 호출 한도 (호출마다 비용이 든다) ──────────────────────────────

export const DAILY_LIMIT = {
  device: { single: 50, shelf: 30 },
  ip: 100,
  total: 3000,
} as const;

export interface UsageToday {
  device: number; // 이 기기, 이 모드
  ip: number;
  total: number;
}

export type LimitHit = "device" | "ip" | "total";

export const LIMIT_TEXT: Record<LimitHit, string> = {
  device: "오늘 이 기기에서 찍을 수 있는 만큼 다 찍었어요. 내일 다시 이용해 주세요",
  ip: "이 네트워크에서 오늘 인식할 수 있는 만큼 다 썼어요. 내일 다시 이용해 주세요",
  total: "오늘은 인식이 마감됐어요. 내일 다시 이용해 주세요",
};

export function limitHit(mode: ShelfMode, u: UsageToday): LimitHit | null {
  if (u.total >= DAILY_LIMIT.total) return "total";
  if (u.ip >= DAILY_LIMIT.ip) return "ip";
  if (u.device >= DAILY_LIMIT.device[mode]) return "device";
  return null;
}
