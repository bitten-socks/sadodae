import assert from "node:assert/strict";
import { describe, it } from "node:test";
import catalogJson from "../../data/catalog.json";
import { buildNameAliases, toMatchProducts, type CatalogEntry } from "./aliases";
import { createMatcher } from "./match";

const catalog = catalogJson as CatalogEntry[];
const match = createMatcher(toMatchProducts(catalog), buildNameAliases(catalog));

// 출처별 표기 예시는 손으로 만든 것이다. 1단계에서 실제 수집 표기로 바꾼다.
// lotte_dfs = 면세점식 영문, dailyshot = 데일리샷식 한글, biccamera·yamaya = 일본 판매처식
const sameProduct: Array<[string, Array<[string, string]>]> = [
  [
    "hibiki-japanese-harmony-700",
    [
      ["lotte_dfs", "SUNTORY Hibiki Japanese Harmony 43% 700ml"],
      ["dailyshot", "산토리 히비키 하모니 700ml"],
      ["biccamera", "【正規品】サントリー 響 JAPANESE HARMONY 43度 700ml 箱付"],
      ["yamaya", "サントリー 響 ジャパニーズハーモニー 700ml"],
    ],
  ],
  [
    "yamazaki-12-700",
    [
      ["lotte_dfs", "Suntory Yamazaki 12 Years Old Single Malt 700ml"],
      ["dailyshot", "야마자키 12년 700ml"],
      ["biccamera", "サントリー シングルモルトウイスキー 山崎12年 700ml"],
    ],
  ],
  [
    "yamazaki-nv-700",
    [
      ["dailyshot", "산토리 야마자키 싱글몰트 위스키 700ml"],
      ["biccamera", "サントリー シングルモルト 山崎 43度 700ml 箱なし"],
    ],
  ],
  [
    "macallan-12-double-cask-700",
    [
      ["lotte_dfs", "The Macallan Double Cask 12 Years Old 700ml"],
      ["dailyshot", "맥캘란 12년 더블캐스크 700ml"],
      ["yamaya", "ザ・マッカラン 12年 ダブルカスク 40度 700ml 正規品"],
    ],
  ],
  [
    "macallan-12-sherry-oak-700",
    [
      ["lotte_dfs", "MACALLAN 12YO SHERRY OAK 700ML"],
      ["dailyshot", "맥캘란 12년 셰리 오크 700ml"],
      ["biccamera", "マッカラン 12年 シェリーオーク 700ml"],
    ],
  ],
  [
    "glenmorangie-signet-700",
    [
      ["lotte_dfs", "Glenmorangie Signet 46% 700ml"],
      ["dailyshot", "글렌모렌지 시그넷 700ml"],
      ["biccamera", "グレンモーレンジィ シグネット 46度 700ml"],
    ],
  ],
  [
    "balvenie-12-doublewood-700",
    [
      ["lotte_dfs", "The Balvenie 12 Year Old DoubleWood 700ml"],
      ["dailyshot", "발베니 12년 더블우드 700ml"],
      ["yamaya", "バルベニー ダブルウッド 12年 700ml"],
    ],
  ],
  [
    "lagavulin-distillers-edition-700",
    [
      ["lotte_dfs", "Lagavulin Distillers Edition 2008/2024 700ml"],
      ["biccamera", "ラガヴーリン ディスティラーズエディション 16年 700ml"],
    ],
  ],
  [
    "ballantines-30-700",
    [
      ["lotte_dfs", "Ballantine's 30 Year Old 700ml"],
      ["dailyshot", "발렌타인 30년 700ml"],
      ["biccamera", "バランタイン 30年 700ml"],
    ],
  ],
  [
    "johnnie-walker-blue-750",
    [
      ["lotte_dfs", "Johnnie Walker Blue Label 750ml"],
      ["dailyshot", "조니워커 블루라벨 750ml"],
      ["yamaya", "ジョニーウォーカー ブルーラベル 40度 750ml"],
    ],
  ],
  [
    "dassai-45-720",
    [
      ["dailyshot", "닷사이 45 준마이 다이긴조 720ml"],
      ["biccamera", "獺祭 純米大吟醸45 720ml"],
      ["yamaya", "旭酒造 獺祭 純米大吟醸 45 四合瓶"],
    ],
  ],
  [
    "dassai-23-720",
    [
      ["dailyshot", "닷사이 23 720ml"],
      ["biccamera", "獺祭 純米大吟醸 磨き二割三分 720ml 箱付"],
    ],
  ],
  [
    "kubota-manju-720",
    [
      ["dailyshot", "구보타 만쥬 720ml"],
      ["yamaya", "久保田 萬寿 純米大吟醸 720ml"],
      ["biccamera", "朝日酒造 久保田 万寿 720ml"],
    ],
  ],
  [
    "moet-imperial-brut-750",
    [
      ["lotte_dfs", "Moët & Chandon Impérial Brut 750ml"],
      ["dailyshot", "모엣샹동 임페리얼 브뤼 750ml"],
      ["yamaya", "モエ・エ・シャンドン ブリュット アンペリアル 750ml 正規品"],
    ],
  ],
  [
    "moet-rose-imperial-750",
    [
      ["lotte_dfs", "Moet & Chandon Rose Imperial 750ml"],
      ["yamaya", "モエ・エ・シャンドン ロゼ アンペリアル 750ml"],
    ],
  ],
  [
    "dom-perignon-750",
    [
      ["lotte_dfs", "Dom Perignon Vintage 2015 750ml"],
      ["dailyshot", "돔 페리뇽 빈티지 2015 750ml"],
      ["biccamera", "ドン ペリニヨン 2015 750ml"],
    ],
  ],
];

describe("출처마다 다른 표기를 같은 제품으로 묶는다", () => {
  for (const [productId, cases] of sameProduct) {
    for (const [sourceId, name] of cases) {
      it(`${sourceId}: ${name} → ${productId}`, () => {
        assert.equal(match({ sourceId, name }), productId);
      });
    }
  }
});

describe("다른 제품은 묶지 않는다", () => {
  it("용량·숙성 연수가 다르면 null", () => {
    assert.equal(match({ sourceId: "biccamera", name: "サントリー 山崎 12年 180ml" }), null);
    assert.equal(match({ sourceId: "biccamera", name: "サントリー 山崎 18年 700ml" }), null);
  });

  it("변형 표시가 있으면 기본 제품이 아니다", () => {
    assert.equal(match({ sourceId: "lotte_dfs", name: "Laphroaig 10 Year Old Cask Strength 700ml" }), null);
    assert.equal(match({ sourceId: "lotte_dfs", name: "Lagavulin 16 Year Old 700ml" }), "lagavulin-16-700");
  });

  it("로제는 로제 제품으로 간다", () => {
    assert.equal(match({ sourceId: "lotte_dfs", name: "Veuve Clicquot Rosé 750ml" }), "veuve-clicquot-rose-750");
    assert.equal(match({ sourceId: "lotte_dfs", name: "Veuve Clicquot Yellow Label Brut 750ml" }), 
      "veuve-clicquot-yellow-label-750",
    );
  });

  it("제외 단어가 있으면 그 제품이 아니다", () => {
    assert.equal(match({ sourceId: "yamaya", name: "黒龍 純米大吟醸 720ml" }), null);
    assert.equal(match({ sourceId: "yamaya", name: "黒龍 大吟醸 720ml" }), "kokuryu-daiginjo-720");
    assert.equal(match({ sourceId: "yamaya", name: "ブラントン ゴールド シングルバレル 750ml" }), null);
  });

  it("세트·애매한 표기·100종 밖은 null", () => {
    assert.equal(match({ sourceId: "yamaya", name: "山崎 白州 飲み比べセット 700ml" }), null);
    assert.equal(match({ sourceId: "lotte_dfs", name: "The Macallan 12 Years Old 700ml" }), null);
    assert.equal(match({ sourceId: "biccamera", name: "サントリー 角瓶 700ml" }), null);
    assert.equal(match({ sourceId: "dailyshot", name: "몽키 숄더 700ml" }), null);
    assert.equal(match({ sourceId: "dailyshot", name: "" }), null);
  });

  it("히비키 하모니와 블로섬 하모니를 구분한다", () => {
    assert.equal(match({ sourceId: "dailyshot", name: "히비키 블로섬 하모니 2025 700ml" }), 
      "hibiki-blossom-harmony-700",
    );
    assert.equal(match({ sourceId: "biccamera", name: "サントリー 響 BLOSSOM HARMONY 2024 700ml" }), 
      "hibiki-blossom-harmony-700",
    );
  });
});

describe("SKU·JAN·출처 전용 별칭이 이름보다 먼저다", () => {
  const products = toMatchProducts(catalog);
  const aliases = [
    ...buildNameAliases(catalog),
    { productId: "yamazaki-12-700", sourceId: "biccamera", kind: "source_sku" as const, value: "4901777000000" },
    { productId: "hakushu-12-700", sourceId: null, kind: "jan" as const, value: "4901777111111" },
    { productId: "hibiki-blenders-choice-700", sourceId: "yamaya", kind: "name" as const, value: "響bc" },
  ];
  const m = createMatcher(products, aliases);

  it("출처 SKU", () => {
    assert.equal(m({ sourceId: "biccamera", sku: "4901777000000", name: "아무 이름" }), "yamazaki-12-700");
  });
  it("다른 출처의 SKU는 쓰지 않는다", () => {
    assert.equal(m({ sourceId: "yamaya", sku: "4901777000000" }), null);
  });
  it("JAN (하이픈 무시)", () => {
    assert.equal(m({ sourceId: "yamaya", jan: "4901777-111111" }), "hakushu-12-700");
  });
  it("출처 전용 이름 별칭", () => {
    assert.equal(m({ sourceId: "yamaya", name: "響 BC 700ml" }), "hibiki-blenders-choice-700");
    assert.equal(m({ sourceId: "biccamera", name: "響 BC 700ml" }), null);
  });
});

describe("코드 리뷰에서 나온 경우", () => {
  it("블랑톤 스트레이트 프롬 더 배럴은 닛카 프롬 더 배럴이 아니다", () => {
    assert.equal(match({ sourceId: "dailyshot", name: "블랑톤 스트레이트 프롬 더 배럴" }), null);
    assert.equal(match({ sourceId: "yamaya", name: "ブラントン ストレート・フロム・ザ・バレル" }), null);
    assert.equal(match({ sourceId: "yamaya", name: "ニッカ フロム・ザ・バレル 500ml" }), "nikka-from-the-barrel-500");
  });

  it("선물세트·ギフトセット 낱병은 매칭한다", () => {
    assert.equal(match({ sourceId: "dailyshot", name: "발렌타인 21년 선물세트 700ml" }), "ballantines-21-700");
    assert.equal(match({ sourceId: "yamaya", name: "バランタイン 21年 ギフトセット 700ml" }), "ballantines-21-700");
    assert.equal(match({ sourceId: "yamaya", name: "山崎 白州 飲み比べセット 700ml" }), null);
  });

  it("면세점 전용 변형판은 기본 제품이 아니다", () => {
    assert.equal(match({ sourceId: "lotte_dfs", name: "Suntory Hibiki Japanese Harmony Master's Select 700ml" }), null);
    assert.equal(match({ sourceId: "lotte_dfs", name: "Johnnie Walker Blue Label Ghost and Rare 750ml" }), null);
    assert.equal(match({ sourceId: "lotte_dfs", name: "Royal Salute 21 Year Old The Malts Blend 700ml" }), null);
    assert.equal(match({ sourceId: "lotte_dfs", name: "Royal Salute 21 Year Old Signature Blend 700ml" }), "royal-salute-21-700");
  });

  it("짧은 영문 제외 단어는 단어 단위로만 걸린다", () => {
    assert.equal(match({ sourceId: "lotte_dfs", name: "Moët & Chandon Impérial Brut 750ml - Best Price" }), "moet-imperial-brut-750");
    assert.equal(match({ sourceId: "lotte_dfs", name: "Moët & Chandon Ice Impérial 750ml" }), null);
  });
});

// 2026-12-18 신라면세점 실제 수집 표기 (1단계)
describe("면세점 실제 표기: 에디션·마감 변형은 기본 제품이 아니다", () => {
  const cases: Array<[string, string | null]> = [
    ["발렌타인 30년 700ml", "ballantines-30-700"],
    ["조니워커 블루 750ml", "johnnie-walker-blue-750"],
    ["산토리 하쿠슈 DR 700ml", "hakushu-nv-700"],
    ["글렌모렌지 인피니타 18년 700ml", "glenmorangie-18-700"],
    ["닷사이 23 페이퍼 박스 720ml", "dassai-23-720"],
    ["조니워커 블루 라벨 양띠 에디션 750ml", null],
    ["발렌타인 21년 아티스트 에디션 5 700ml", null],
    ["로얄살루트 21년 피티드 블렌드 700ml", null],
    ["글렌피딕 15년 셰리 캐스크 피니쉬 700ml", null],
    ["글렌피딕 18년 벳4 퍼페추얼 컬렉션 700ml", null],
    ["산토리 야마자키 코게이 700ml", null],
    ["카노스케 싱글몰트 2026 리미티드 700ml", null],
    ["시그나토리 글렌리벳 2006 CS 18년 700ml", null],
    ["닷사이 23 원심분리 720ml", null],
    ["발렌타인 21년 글렌버기 700ml", null],
    // 2026-12-18 확인: 면세 전용·다른 퀴베 (웹 검색으로 제조사·판매처 정보 확인)
    ["로얄살루트 21년 빈티지 블렌디드 스카치 위스키 700ml", null], // 21YO Vintage Blend, 면세 전용 한정판
    ["로얄살루트 21년 루나 뉴이어 2026 700ml", "royal-salute-21-700"], // 포장만 다름, 같은 가격
    ["타케츠루 퓨어 몰트 그란데 700ml", null], // 면세 전용 45%
    ["요이치 싱글 몰트 그란데 700ml", null], // 면세 전용 48%
    ["미야기쿄 싱글 몰트 그란데 700ml", null],
    ["하이랜드 파크 18년 스카이오브오크니 700ml", null], // 면세 전용 46%
    ["닷사이 23 팁시 720ml", null], // 獺祭 美酔, 알코올 11% 저도수판
    ["모엣 & 샹동 리저브 임페리얼 750ml", null], // Réserve Impériale, 임페리얼 브뤼와 다른 퀴베
    ["아벨라워 21년 700ml", null],
  ];
  for (const [name, expected] of cases) {
    it(`${name} → ${expected ?? "없음"}`, () => {
      assert.equal(match({ sourceId: "shilla_dfs", name }), expected);
    });
  }

  it("'cs'는 단어일 때만 변형 표시다 (chivas·classic 안의 글자는 아님)", () => {
    assert.equal(match({ sourceId: "shilla_dfs", name: "시바스리갈 18년산 700ml" }), "chivas-regal-18-700");
  });
});

describe("면세점 실제 표기: 한글 표기 차이", () => {
  it("우거다일·옐로우 레이블·뀌베", () => {
    assert.equal(match({ sourceId: "shilla_dfs", name: "아드벡 우거다일 700ml" }), "ardbeg-uigeadail-700");
    assert.equal(match({ sourceId: "shilla_dfs", name: "뵈브 클리코 옐로우 레이블 750ml" }), "veuve-clicquot-yellow-label-750");
    assert.equal(match({ sourceId: "shilla_dfs", name: "볼랭저 스페셜 뀌베 브뤼 750ml" }), "bollinger-special-cuvee-750");
  });

  it("용량이 다르면 다른 제품 (블랑톤 700ml ≠ 카탈로그 750ml)", () => {
    assert.equal(match({ sourceId: "shilla_dfs", name: "블랑톤 오리지널 싱글배럴 700ml" }), null);
  });
});

describe("코드 리뷰 (1단계): 판매 문구와 원래 한정·피니시 제품", () => {
  it("数量限定·お一人様1本限定은 한정판 표시가 아니다", () => {
    assert.equal(match({ sourceId: "rakuten_ichiba", name: "【数量限定】サントリー 山崎12年 700ml" }), "yamazaki-12-700");
    assert.equal(match({ sourceId: "rakuten_ichiba", name: "響 JAPANESE HARMONY 700ml お一人様1本限定" }), "hibiki-japanese-harmony-700");
  });

  it("원래 한정판·피니시인 제품은 그 표시가 있어도 묶인다", () => {
    assert.equal(match({ sourceId: "rakuten_ichiba", name: "サントリー 響 BLOSSOM HARMONY 2025 限定品 700ml" }), "hibiki-blossom-harmony-700");
    assert.equal(
      match({ sourceId: "rakuten_ichiba", name: "グレンモーレンジィ キンタ・ルバン 14年 ポートカスクフィニッシュ 700ml" }),
      "glenmorangie-quinta-ruban-14-700",
    );
    assert.equal(match({ sourceId: "rakuten_ichiba", name: "バルヴェニー 14年 カリビアンカスク フィニッシュ 700ml" }), "balvenie-14-caribbean-cask-700");
  });

  it("한정판 표시는 여전히 막는다", () => {
    assert.equal(match({ sourceId: "rakuten_ichiba", name: "サントリー 山崎 限定 700ml" }), null);
  });

  it("이름으로 자동 추가된 SKU라도 표기가 맞지 않으면 다시 막는다", () => {
    const products = toMatchProducts(catalog);
    const m = createMatcher(products, [
      ...buildNameAliases(catalog),
      { productId: "royal-salute-21-700", sourceId: "shilla_dfs", kind: "source_sku", value: "999" },
    ]);
    assert.equal(m({ sourceId: "shilla_dfs", sku: "999", name: "로얄살루트 21년 700ml" }), "royal-salute-21-700");
    assert.equal(m({ sourceId: "shilla_dfs", sku: "999", name: "로얄살루트 21년 피티드 블렌드 700ml" }), null);
    assert.equal(m({ sourceId: "shilla_dfs", sku: "999" }), "royal-salute-21-700");
  });
});
