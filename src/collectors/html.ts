// 목록 화면 HTML에서 글자를 꺼내는 작은 도구 (공항 면세점 수집기용)
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", yen: "¥" };

export function decodeHtml(s: string): string {
  return s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (all, dec, hex, name) => {
    if (dec) return String.fromCodePoint(Number(dec));
    if (hex) return String.fromCodePoint(parseInt(hex, 16));
    return ENTITIES[name.toLowerCase()] ?? all;
  });
}

/** 태그를 지우고 공백을 하나로 */
export const textOf = (html: string | undefined): string =>
  decodeHtml((html ?? "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

/** "¥19,000", "￥87,450" → 19000. 숫자 하나가 아니면 null */
export function yenOf(text: string): number | null {
  const m = text.match(/^[¥￥]\s*([\d,]+)$/);
  return m ? Number(m[1].replace(/,/g, "")) : null;
}
