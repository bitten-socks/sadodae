// 출처(신라면세점)에서 받은 이미지가 없는 술에 쓰는 이미지 (data/product-images.json).
// sameDrink: 같은 술의 다른 용량 병. openLicense: 저작자를 밝히면 쓸 수 있는 공개 사진 — 상세 화면에 저작자와 라이선스를 적는다.
// DB에 이미지가 들어오면 그쪽을 쓴다.
import data from "../../data/product-images.json";

const sameDrink: Record<string, string> = data.sameDrink;
const openLicense: Record<string, { url: string; credit: string; page: string }> = data.openLicense;

export interface ImageRow {
  id: string;
  volumeMl: number;
  imageUrl: string | null;
  imageSource: string | null;
}

/** 이미지를 빌려 올 술의 id. 없으면 null */
export const imageDonor = (p: ImageRow): string | null => (p.imageUrl ? null : (sameDrink[p.id] ?? null));

export function productImage(p: ImageRow, donor?: ImageRow): { imageUrl: string | null; imageSource: string | null } {
  if (p.imageUrl) return { imageUrl: p.imageUrl, imageSource: p.imageSource };
  if (donor?.imageUrl) {
    const note = donor.volumeMl === p.volumeMl ? "" : `(${donor.volumeMl}ml 병)`;
    return { imageUrl: donor.imageUrl, imageSource: donor.imageSource?.replace(/(\s+https?:\/\/|$)/, `${note}$1`) ?? null };
  }
  const o = openLicense[p.id];
  return o ? { imageUrl: o.url, imageSource: `${o.credit} ${o.page}` } : { imageUrl: null, imageSource: null };
}
