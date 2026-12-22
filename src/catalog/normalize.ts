// 출처마다 다른 제품 표기를 비교할 수 있는 형태로 바꾼다.
// 예) "【正規品】サントリー 響 JAPANESE HARMONY 43度 700ml 箱付"
//     → name "サントリー響japaneseharmony", volumeMl 700, ageYears null

/** 표기에서 지우는 군더더기 (판매처가 붙이는 문구). 비교 전에 소문자·NFKC 처리된 문자열에 적용한다. */
const NOISE_WORDS = [
  "箱なし",
  "箱無し",
  "箱付き",
  "箱付",
  "箱入り",
  "化粧箱",
  "カートン付",
  "正規品",
  "並行輸入品",
  "並行品",
  "送料無料",
  "ギフトセット",
  "ギフト",
  "gift set",
  "giftset",
  "gift box",
  "giftbox",
  "with box",
  "no box",
  "정품",
  "선물세트",
  "케이스",
  "박스",
];

/** 이 단어가 있으면 낱병이 아니므로 매칭하지 않는다. */
export const BUNDLE_WORDS = [
  "セット",
  "飲み比べ",
  "ミニチュア",
  "ミニボトル",
  "miniature",
  "세트",
  "미니어처",
];

const SAKE_BOTTLES: Array<[RegExp, number]> = [
  [/四合瓶/, 720],
  [/一升瓶/, 1800],
];

// 용량: 700ml, 700 ml, 0.7l, 70cl, 750mℓ, 1.8리터 …
const VOLUME_RE = /(\d+(?:\.\d+)?)\s*(ml|mℓ|ミリリットル|ミリ|밀리리터|밀리|cl|l|ℓ|リットル|리터)(?![a-z])/i;

// 숙성 연수: 12年, 12 years old, 12yo, 12년. 4자리 연도(2024年)는 제외한다.
const AGE_RE = /(?<!\d)(\d{1,2})\s*(?:年|years?\s*old|years?|yrs?|y\.o\.|yo|년)(?![a-z])/gi;

// 도수: 43度, 43%, 43도. 사케 정미율(磨き45%, 精米歩合39%)은 제품을 가르는 숫자라 남긴다.
const ABV_RE = /(?<!(?:磨き|精米歩合)\s*)(?<![\d.])\d+(?:\.\d+)?\s*(?:%|度|도)/g;

/** 전각→반각, 악센트 제거, 소문자. */
export function baseNormalize(input: string): string {
  return input
    .normalize("NFKC")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // Moët → Moet (일본어 탁점은 NFD에서 ゙로 분리되므로 아래에서 다시 합친다)
    .normalize("NFC")
    .toLowerCase();
}

export function extractVolumeMl(input: string): number | null {
  const s = baseNormalize(input);
  for (const [re, ml] of SAKE_BOTTLES) if (re.test(s)) return ml;
  const m = s.match(VOLUME_RE);
  if (!m) return null;
  const n = parseFloat(m[1]);
  const unit = m[2];
  if (/^(ml|mℓ|ミリリットル|ミリ|밀리리터|밀리)$/.test(unit)) return Math.round(n);
  if (unit === "cl") return Math.round(n * 10);
  return Math.round(n * 1000); // l, ℓ, リットル, 리터
}

export function extractAgeYears(input: string): number | null {
  const s = baseNormalize(input);
  const m = [...s.matchAll(AGE_RE)];
  if (m.length === 0) return null;
  return parseInt(m[0][1], 10);
}

/** 괄호 문구와 군더더기("선물세트", "ギフト")를 지운 뒤 검사한다. "선물세트"는 낱병 선물 포장이라 세트로 보지 않는다. */
export function hasBundleWord(input: string): boolean {
  const s = cleanText(input);
  return BUNDLE_WORDS.some((w) => s.includes(w));
}

/**
 * 괄호 【】[] 안 문구, 용량, 도수, 군더더기를 지우고 숙성 연수는 숫자만 남긴다(山崎 12年 → 山崎 12).
 * 공백은 남긴다. 별칭을 조각으로 나눌 때 쓴다.
 */
export function cleanText(input: string): string {
  let s = baseNormalize(input);
  s = s.replace(/【[^】]*】|\[[^\]]*\]|〔[^〕]*〕/g, " ");
  for (const [re] of SAKE_BOTTLES) s = s.replace(re, " ");
  s = s.replace(new RegExp(VOLUME_RE.source, "gi"), " ");
  s = s.replace(ABV_RE, " ");
  s = s.replace(AGE_RE, "$1");
  for (const w of NOISE_WORDS) s = s.split(w).join(" ");
  return s.replace(/\s+/g, " ").trim();
}

/** 도수 표기(43%, 46도)를 지운다. */
export const stripAbv = (input: string): string => baseNormalize(input).replace(ABV_RE, " ");

/** 도수. 없으면 null. */
export function extractAbv(input: string): number | null {
  const [m] = baseNormalize(input).matchAll(ABV_RE);
  return m ? parseFloat(m[0]) : null;
}

/** 글자(모든 언어)와 숫자만 남긴다. 일본어 장음 'ー'는 글자로 남긴다. */
export function compact(input: string): string {
  return input.replace(/[^\p{L}\p{N}ー]/gu, "");
}

/** 비교용 이름: cleanText 후 공백·기호를 모두 지운다. */
export function normalizeName(input: string): string {
  return compact(cleanText(input));
}
