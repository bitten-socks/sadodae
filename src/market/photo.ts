// 사진에서 읽은 줄 → 화면에서 견줄 줄 (docs/spec-travel.md §3 가격 확인). 순수 함수.
// 판정은 화면(PriceCheck)이 한다. 접수 기록에 남길 줄(items)도 함께 만든다. 두 배열의 자리는 같다.
import { cleanText, compact } from "../catalog/normalize";
import type { StoredItem } from "../shelf/confirmLines";
import type { Identified } from "../shelf/identify";
import { taxIncludedYen, type ShelfItem } from "../shelf/recognize";
import { confirmReasonOf } from "../shelf/verdict";

export interface PhotoLine<D> {
  drink: D | null; // 하나로 정한 술
  choices: D[]; // 애매할 때 고를 후보
  readName: string;
  readVolumeMl: number | null;
  yen: number | null; // 세금 포함
  /** 왜 다시 확인해야 하는지. 확실하면 null */
  warn: string | null;
}

export function buildPhotoLines<D extends { id: string }>(labels: { item: ShelfItem; found: Identified }[], byId: Map<string, D>): { lines: PhotoLine<D>[]; items: StoredItem[] } {
  const seen = new Set<string>();
  const lines: PhotoLine<D>[] = [];
  const items: StoredItem[] = [];
  for (const { item: it, found } of labels) {
    const label = (it.name_ja || it.name_en || it.name_ko).trim();
    if (it.category === "other" || !label) continue;
    const drink = found.kind === "match" ? (byId.get(found.id) ?? null) : null;
    const choices = found.kind === "choose" ? found.ids.flatMap((id) => byId.get(id) ?? []) : [];
    const yen = taxIncludedYen(it);
    // 같은 술·같은 가격은 한 줄로
    const key = `${drink?.id ?? compact(cleanText(it.name_ko || label))}:${yen ?? "-"}`;
    if (seen.has(key)) continue;
    seen.add(key);
    lines.push({ drink, choices, readName: it.name_ko.trim() || label, readVolumeMl: it.volume_ml, yen, warn: confirmReasonOf(it) });
    items.push({
      productId: drink?.id ?? null,
      yen,
      ...(drink
        ? {}
        : {
            choices: choices.map((c) => c.id),
            read: { label, nameKo: it.name_ko.trim(), nameEn: it.name_en.trim(), category: it.category, volumeMl: it.volume_ml, ageYears: it.age_years },
          }),
    });
  }
  return { lines, items };
}
