// 사진에서 읽은 줄 → 화면에서 견줄 줄 (docs/spec-travel.md §3 가격 확인). 순수 함수.
// 판정은 화면(PriceCheck)이 한다. 가격은 저장하지 않으므로 여기서는 어떤 술인지와 읽은 가격만 정한다.
import { cleanText, compact } from "../catalog/normalize";
import type { StoredItem } from "../shelf/confirmLines";
import type { Identified, KnownProduct } from "../shelf/identify";
import { taxIncludedYen, type ShelfItem } from "../shelf/recognize";
import { confirmReasonOf } from "../shelf/verdict";

export interface PhotoDrink {
  id: string;
  nameKo: string;
  volumeMl: number;
}

export interface PhotoLine {
  drink: PhotoDrink | null; // 하나로 정한 술
  choices: PhotoDrink[]; // 애매할 때 고를 후보
  readName: string;
  readVolumeMl: number | null;
  yen: number | null; // 세금 포함
  /** 왜 다시 확인해야 하는지. 확실하면 null */
  warn: string | null;
}

export function buildPhotoLines(labels: { item: ShelfItem; found: Identified }[], known: KnownProduct[]): { lines: PhotoLine[]; items: StoredItem[] } {
  const byId = new Map(known.map((p) => [p.id, { id: p.id, nameKo: p.names[0] ?? p.id, volumeMl: p.volumeMl }]));
  const seen = new Set<string>();
  const lines: PhotoLine[] = [];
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
