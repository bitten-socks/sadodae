// 술 설명과 추천할 일본 술 (spec §9-2 4.7단계). AI가 쓴 글이라 화면에 그렇게 표시한다.
// 출처 사이트의 설명은 가져오지 않는다. 확실하지 않은 술은 지어내지 않고 종류 설명만 보여 준다.
import data from "../../data/descriptions.json";
import type { ListItem } from "./pricing";

export interface Description {
  line?: string; // 한 줄 소개
  taste: string;
  how: string;
  japan: string[]; // 일본에서 곁들일 음식
  home: string[]; // 귀국 후
  label?: string; // 라벨 읽기
  pick?: boolean; // 일본 매장에서 파는 추천 술
}

const products = data.products as Record<string, Description>;
const types = data.types as Record<string, Description>;

/** 그 술의 설명, 없으면 종류 설명(general) */
export function describe(i: Pick<ListItem, "id" | "category" | "subcategory">): Description & { general: boolean } {
  const own = products[i.id];
  return own ? { ...own, general: false } : { ...(types[i.subcategory ?? ""] ?? types[i.category]), general: true };
}

/** 일본에서 살 만한 술: 골라 둔 일본 술 중 국내 가격은 있고 이 도시 가격은 아직 없는 것, 부담 없는 값부터. */
export function japanPicks(items: ListItem[]): ListItem[] {
  return items.filter((i) => products[i.id]?.pick && i.domestic && !i.japan).sort((a, b) => a.domestic!.krw - b.domestic!.krw);
}
