// 인식 결과 → 화면에 보일 판정 줄 (spec §4-2). 순수 함수.
// 판정은 3단계와 같은 기준: 면세가(세금 포함 ÷ 1.1)가 국내 기준가보다 20% 이상 싸면 적정가 (§8-②).
import { cleanText, compact } from "../catalog/normalize";
import { domesticLabel, type JapanBest, type ListItem } from "../web/pricing";
import type { Identified } from "./identify";
import { judgeLine, type Judgement, type LineStatus } from "./judge";
import { taxIncludedYen, type ShelfItem } from "./recognize";
import type { StoredItem } from "./confirmLines";

export { summarize, type LineStatus } from "./judge";

/** 목록에 있는 술의 정보 (판정과 담기에 쓰는 것만) */
export interface LineProduct {
  productId: string;
  nameKo: string;
  volumeMl: number;
  domesticKrw: number | null;
  domesticLabel: string; // 면세점가 / 국내 판매가
  retailKrw: number | null; // 국내 판매가 (담기의 절약 기준)
  dutyFreeKrw: number | null; // 면세점가 (담기에서 "한국 면세점이 더 싸요"를 알려 줄 때)
  japan: JapanBest | null; // 이 도시 최저 매장가(있으면)
}

export interface VerdictLine extends Omit<Judgement, "status"> {
  index: number; // 접수 기록(shelf_submissions.items)에서의 자리. 가격을 보낼 때 쓴다
  status: LineStatus;
  /** 하나로 정한 술. 후보를 고르기 전이거나 목록에 없는 술이면 null */
  product: LineProduct | null;
  /** 애매할 때 고를 후보 (최대 3개) */
  choices: LineProduct[];
  readName: string; // 사진에서 읽은 이름 (한국어, 없으면 라벨 글자)
  labelText: string; // 라벨에 적힌 그대로
  readVolumeMl: number | null;
  yen: number | null; // 세금 포함 엔
  note: string;
  confidence: ShelfItem["confidence"];
  /** 사용자에게 "이 가격 맞나요?"를 물어야 함 (확신 낮음·가격 못 읽음) */
  needsConfirm: boolean;
  /** 왜 묻는지 (needsConfirm일 때만) */
  confirmReason: string | null;
}

const ORDER: Record<LineStatus, number> = { fair: 0, normal: 1, expensive: 2, choose: 3, no_domestic: 4, no_price: 5, unlisted: 6 };

/** 확인을 묻는 이유. 물을 필요가 없으면 null */
export function confirmReasonOf(it: Pick<ShelfItem, "price_tax_included" | "price_tax_excluded" | "confidence" | "tax_unsure">): string | null {
  const { price_tax_included: inc, price_tax_excluded: ex } = it;
  if (taxIncludedYen(it) == null) return "가격을 읽지 못했어요";
  if (inc != null && ex != null && inc > 0 && ex > 0) {
    const r = inc / ex;
    if (Math.abs(r - 1.08) < 0.004) return "세금이 8%로 계산된 가격표예요. 2019년 이전의 오래된 가격일 수 있어요";
    if (Math.abs(r - 1.1) > 0.01) return "세금 별도 가격과 포함 가격이 서로 맞지 않아요";
  }
  if (it.tax_unsure) return "세금이 포함된 가격인지 확실하지 않아요. 가격표를 확인해 주세요";
  return it.confidence === "low" ? "글씨가 흐리거나, 어느 병의 가격표인지 확실하지 않아요" : null;
}

const toProduct = (p: ListItem): LineProduct => ({
  productId: p.id,
  nameKo: p.nameKo,
  volumeMl: p.volumeMl,
  domesticKrw: p.domestic?.krw ?? null,
  domesticLabel: p.domestic ? domesticLabel(p.domestic) : "국내 가격",
  retailKrw: p.retail?.krw ?? null,
  dutyFreeKrw: p.dutyFree?.krw ?? null,
  japan: p.japan,
});

/** 읽은 이름이 같은지 볼 때의 글자. 조각이 겹친 곳에서 두 번 읽은 술을 하나로 센다 */
const nameKey = (it: ShelfItem) => compact(cleanText(it.name_ko || it.name_ja || it.name_en));
const readKey = (it: ShelfItem) => `${nameKey(it)}|${it.volume_ml ?? ""}`;

export interface FoundLabel {
  item: ShelfItem;
  found: Identified;
}

/**
 * lines는 화면 순서, items는 같은 순서로 접수 기록에 남길 것(가격을 보낼 때 이것과 견준다).
 * 위스키·사케·와인이 아니거나 이름을 못 읽은 줄은 버린다. 같은 술·같은 가격은 한 줄로.
 * pricedCount = 가격까지 읽힌 서로 다른 술 수 (리워드 최소 인식 수)
 */
export function buildVerdicts(labels: FoundLabel[], byId: Map<string, ListItem>, fxJpy: number): { lines: VerdictLine[]; items: StoredItem[]; count: number; pricedCount: number } {
  const rows = new Map<string, { line: Omit<VerdictLine, "index">; item: ShelfItem; drink: string }>();
  // 용량을 읽은 줄 먼저. 같은 병을 용량 없이 한 번 더 읽은 줄을 거기에 합친다
  const ordered = [...labels].sort((a, b) => Number(a.item.volume_ml == null) - Number(b.item.volume_ml == null));
  for (const { item: it, found } of ordered) {
    const labelText = (it.name_ja || it.name_en || it.name_ko).trim();
    if (it.category === "other" || !labelText) continue;
    const hit = found.kind === "match" ? byId.get(found.id) : undefined;
    const product = hit ? toProduct(hit) : null;
    const choices = found.kind === "choose" ? found.ids.flatMap((id) => byId.get(id) ?? []).map(toProduct) : [];
    const yen = taxIncludedYen(it);
    const drink = product?.productId ?? `?${readKey(it)}`;
    const key = `${drink}:${yen ?? "-"}`;
    if (rows.has(key)) continue;
    if (!product && it.volume_ml == null && [...rows.values()].some((r) => !r.line.product && r.line.yen === yen && nameKey(r.item) === nameKey(it))) continue;
    const confirmReason = confirmReasonOf(it);
    rows.set(key, {
      item: it,
      drink,
      line: {
        product,
        choices,
        readName: it.name_ko.trim() || labelText,
        labelText,
        readVolumeMl: it.volume_ml,
        yen,
        note: it.note,
        confidence: it.confidence,
        needsConfirm: confirmReason != null,
        confirmReason,
        ...judgeLine(yen, product, choices.length > 0, fxJpy),
      },
    });
  }
  const sorted = [...rows.values()].sort(
    ({ line: a }, { line: b }) =>
      ORDER[a.status] - ORDER[b.status] ||
      (b.savingsTaxFree ?? -9) - (a.savingsTaxFree ?? -9) ||
      (a.product?.nameKo ?? a.readName).localeCompare(b.product?.nameKo ?? b.readName, "ko"),
  );
  return {
    lines: sorted.map(({ line }, index) => ({ ...line, index })),
    items: sorted.map(({ line, item }) => ({
      productId: line.product?.productId ?? null,
      yen: line.yen,
      ...(line.product
        ? {}
        : {
            choices: line.choices.map((c) => c.productId),
            read: { label: line.labelText, nameKo: item.name_ko.trim(), nameEn: item.name_en.trim(), category: item.category as "whisky" | "sake" | "wine", volumeMl: item.volume_ml, ageYears: item.age_years },
          }),
    })),
    count: new Set(sorted.map((r) => r.drink)).size,
    pricedCount: new Set(sorted.filter((r) => r.line.yen != null).map((r) => r.drink)).size,
  };
}
