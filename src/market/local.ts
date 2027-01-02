// 지역 술: 고른 지역과 그 근처에서 만든 사케·일본소주 (data/local-drinks.json, docs/spec-travel.md §3).
// 가격이 없어도 보여 준다. 만든 곳과 일본어 이름을 확인한 술만 싣고, 확인하지 못한 용량은 비워 둔다.
import data from "../../data/local-drinks.json";
import type { City } from "./city";

export type LocalKind = "sake" | "shochu";

export interface LocalDrink {
  city: City;
  /** true = 도시 밖 근처 산지(고베·교토·사가·섬 등). 도시 안에서 만든 술 뒤에 보인다 */
  near: boolean;
  kind: LocalKind;
  nameKo: string;
  /** 매장에서 라벨과 맞춰 볼 이름 */
  nameJa: string;
  volumeMl: number | null;
  place: string;
  maker: string;
  line: string;
  /** 근거 자료 (data의 sources) */
  sources: string[];
  /** DB에 등록된 술이면 그 id. 가격과 술 화면이 이어진다 */
  productId: string | null;
}

export const LOCAL_KINDS: { id: LocalKind; label: string }[] = [
  { id: "sake", label: "사케" },
  { id: "shochu", label: "일본소주" },
];

const AREA: Record<City, string> = { osaka: "오사카와 근처", fukuoka: "후쿠오카와 규슈", tokyo: "도쿄와 섬" };
const sources: Record<string, { name: string; url: string }> = data.sources;
const drinks = data.drinks as LocalDrink[];

export const LOCAL_CHECKED_ON = data.checkedOn;
export const localTitle = (city: City) => `${AREA[city]}에서 만든 술`;
export const allLocalDrinks = drinks;

/** 도시 안에서 만든 술 먼저, 그다음 근처 산지. 같은 묶음 안에서는 파일에 적은 순서 */
export function localDrinks(city: City, kind: LocalKind | null = null): LocalDrink[] {
  return drinks.filter((d) => d.city === city && (!kind || d.kind === kind)).sort((a, b) => Number(a.near) - Number(b.near));
}

/** 고를 수 있는 종류. 한 가지뿐인 지역(오사카)은 빈 목록이라 버튼을 숨긴다 */
export function localKinds(city: City) {
  const kinds = LOCAL_KINDS.filter((k) => drinks.some((d) => d.city === city && d.kind === k.id));
  return kinds.length > 1 ? kinds : [];
}

/** 보여 준 술의 자료 (겹치는 자료는 한 번만) */
export const localSources = (list: LocalDrink[]) => [...new Set(list.flatMap((d) => d.sources))].map((id) => sources[id]);
