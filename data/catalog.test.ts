import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { aliasValuesFor, buildNameAliases, type CatalogEntry, type CatalogSource } from "../src/catalog/aliases";
import catalogJson from "./catalog.json";
import sourcesJson from "./sources.json";

const catalog = catalogJson as CatalogEntry[];
const sources = sourcesJson as CatalogSource[];

// 기준 문서 spec-v1 §8-③: 위스키 60 / 사케 30 / 와인 10
describe("data/catalog.json", () => {
  it("100종, 위스키 60 / 사케 30 / 와인 10", () => {
    assert.equal(catalog.length, 100);
    const count = (c: string) => catalog.filter((e) => e.category === c).length;
    assert.deepEqual([count("whisky"), count("sake"), count("wine")], [60, 30, 10]);
  });

  it("번호 1~100이 빠짐없이 순서대로", () => {
    assert.deepEqual(catalog.map((e) => e.no), Array.from({ length: 100 }, (_, i) => i + 1));
  });

  it("id에 중복이 없고 형식이 맞다", () => {
    const ids = catalog.map((e) => e.id);
    assert.equal(new Set(ids).size, 100);
    for (const id of ids) assert.match(id, /^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("모든 제품에 한·일·영 이름, 용량, 가격대가 있다", () => {
    for (const e of catalog) {
      assert.notEqual(e.nameKo.trim(), "", e.id);
      assert.notEqual(e.nameJa.trim(), "", e.id);
      assert.notEqual(e.nameEn.trim(), "", e.id);
      assert.ok(e.volumeMl > 0, e.id);
      assert.ok(["A", "B", "C"].includes(e.priceBand), e.id);
    }
  });

  it("id 끝의 숫자가 용량과 같다", () => {
    for (const e of catalog) assert.ok(e.id.endsWith(`-${e.volumeMl}`), e.id);
  });

  it("품목과 세부 분류가 맞다", () => {
    for (const e of catalog) {
      const ok =
        (e.category === "whisky" && ["japanese_whisky", "scotch", "bourbon"].includes(e.subcategory)) ||
        (e.category === "sake" && e.subcategory === "sake") ||
        (e.category === "wine" && e.subcategory === "champagne");
      assert.ok(ok, e.id);
    }
  });

  it("모든 제품에 매칭용 별칭이 하나 이상 있다", () => {
    for (const e of catalog) assert.ok(aliasValuesFor(e).length > 0, e.id);
  });

  it("서로 다른 제품이 같은 별칭을 쓰지 않는다 (DB 유일 키와 같은 조건)", () => {
    const owner = new Map<string, string>();
    for (const a of buildNameAliases(catalog)) {
      const prev = owner.get(a.value);
      if (prev && prev !== a.productId) throw new Error(`별칭 "${a.value}": ${prev} / ${a.productId}`);
      owner.set(a.value, a.productId);
    }
  });

  it("카탈로그의 각 제품 이름은 자기 자신에게 매칭된다", async () => {
    const { createMatcher } = await import("../src/catalog/match");
    const { toMatchProducts } = await import("../src/catalog/aliases");
    const m = createMatcher(toMatchProducts(catalog), buildNameAliases(catalog));
    for (const e of catalog) {
      for (const name of [e.nameKo, e.nameJa, e.nameEn]) {
        assert.equal(m({ sourceId: "any", name: `${name} ${e.volumeMl}ml` }), e.id, `${e.id}: ${name}`);
      }
    }
  });
});

describe("data/sources.json", () => {
  it("면세점 4곳, 데일리샷, 일본 체인 3곳, 라쿠텐, 직접 조사, 매대 사진, 사용자 제보, 일본 공항 면세점 4곳", () => {
    assert.deepEqual(
      sources.map((s) => s.id).sort(),
      [
        "biccamera",
        "dailyshot",
        "fuk_dfs",
        "hnd_dfs",
        "hyundai_dfs",
        "kix_dfs",
        "lotte_dfs",
        "manual_survey",
        "nrt_dfs",
        "price_report",
        "rakuten_ichiba",
        "shelf_photo",
        "shilla_dfs",
        "ssg_dfs",
        "yamaya",
        "yodobashi",
      ].sort(),
    );
  });

  it("약관 확인 결과가 있다 (spec §8-⑤)", () => {
    for (const s of sources) {
      assert.ok(["auto", "manual", "off"].includes(s.collect), s.id);
      assert.ok(s.termsNote.length > 0, s.id);
      if (s.collect === "auto") assert.match(s.termsCheckedAt ?? "", /^\d{4}-\d{2}-\d{2}$/, s.id);
    }
  });

  it("robots.txt·약관상 수집하지 않기로 한 곳은 자동 수집이 꺼져 있다", () => {
    const auto = sources.filter((s) => s.collect === "auto").map((s) => s.id).sort();
    // 라쿠텐은 API 키 발급이 막혀 2026-12-18부터 끔 (docs/sources-terms.md)
    // 후쿠오카공항은 이용규약 제12조가 상품 정보 사용을 금지해 끔
    // 하네다·나리타공항은 GitHub 서버 접속이 막혀(403) 2027-01-02부터 끔
    assert.deepEqual(auto, ["kix_dfs", "shilla_dfs"]);
  });

  it("통화가 국가와 맞다", () => {
    for (const s of sources) {
      if (s.country === "JP") assert.equal(s.currency, "JPY", s.id);
      else assert.ok(["USD", "KRW"].includes(s.currency), s.id);
    }
  });
});
