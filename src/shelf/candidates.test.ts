import assert from "node:assert/strict";
import { test } from "node:test";
import { parseDecisions, planCandidates, pricedOf, type Candidate } from "./candidates";

const c = (id: number, x: Partial<Candidate> = {}): Candidate => ({
  id, submissionId: null, labelText: "アラン 10年", nameKo: "아란 10년", nameEn: "Arran 10", category: "whisky", volumeMl: 700, ageYears: 10,
  priceYen: 5000, priceKrw: null, regularKrw: null, promo: false, promoUntil: null, city: "fukuoka", storeId: 1, observedOn: "2026-12-22", status: "pending", productId: null, reviewedAt: null, createdAt: new Date(0), ...x,
});
const existing = [{ id: "yamazaki-12-700", volumeMl: 700, names: ["산토리 야마자키 12년"] }];
const plan = (rows: Candidate[], args: string[]) => planCandidates(rows, parseDecisions(args), existing);

test("승인: 같은 술은 한 번만 만들고 가격은 각각 붙인다", () => {
  const r = plan([c(5, { priceYen: 5200 }), c(3), c(6)], ["--approve", "3,5", "--reject", "6"]);
  assert.deepEqual(r.created.map((p) => [p.id, p.origin, p.nameJa, p.brand]), [["photo-3", "reviewed", "アラン 10年", "아란"]]);
  assert.deepEqual(r.prices.map((x) => [x.candidate.id, x.productId]), [[3, "photo-3"], [5, "photo-3"]]);
});

test("이미 있는 술: 이름이 같거나 --link면 가격만", () => {
  const r = plan([c(1, { nameKo: "산토리 야마자키 12년" }), c(2)], ["--approve", "1", "--link", "2=yamazaki-12-700"]);
  assert.equal(r.created.length, 0);
  assert.deepEqual(r.prices.map((x) => x.productId), ["yamazaki-12-700", "yamazaki-12-700"]);
  assert.throws(() => plan([c(2)], ["--link", "2=nope"]), /목록에 없는 제품/);
});

test("용량·이름이 없거나 비슷한 술이 있으면 멈춘다", () => {
  assert.throws(() => plan([c(1, { volumeMl: null })], ["--approve", "1"]), /--volume 1=700/);
  assert.equal(plan([c(1, { volumeMl: null, nameKo: null })], ["--approve", "1", "--volume", "1=700", "--name", "1=아란 배럴 리저브"]).created[0]!.nameKo, "아란 배럴 리저브");
  const near = c(1, { nameKo: "산토리 야마자키  12년산" });
  assert.throws(() => plan([near], ["--approve", "1"]), /비슷한 술/);
  assert.equal(plan([near], ["--force", "1"]).created.length, 1);
});

test("연수를 고쳐 승인하면 연수도 바뀌고, 연수가 다른 외국어 이름은 버린다", () => {
  const made = (x: Partial<Candidate>, name: string) => plan([c(1, x)], ["--approve", "1", "--name", `1=${name}`]).created[0]!;
  const fixed = made({ nameEn: "Arran 10 Year Old" }, "아란 18년");
  assert.deepEqual([fixed.ageYears, fixed.nameJa, fixed.nameEn, fixed.matchNames], [18, null, null, ["아란 18년"]]);
  assert.equal(made({}, "아란 배럴 리저브").ageYears, null);
  const spelling = made({ nameKo: "아랑", labelText: "アラン" }, "아란"); // 연수를 따로 읽었고 철자만 고침
  assert.deepEqual([spelling.ageYears, spelling.nameJa], [10, "アラン"]);
});

test("매장을 모르는 엔 가격은 매장을 적거나 가격을 빼야 승인된다", () => {
  const row = c(1, { storeId: null });
  assert.throws(() => plan([row], ["--approve", "1"]), /매장을 모릅니다/);
  const none = plan([row], ["--approve", "1", "--no-price", "1"]);
  assert.deepEqual([none.created.length, pricedOf(none).length], [1, 0]);
  const at = (args: string[]) => planCandidates([row], parseDecisions(args), existing, new Map([[7, "fukuoka"], [36, "osaka"]]));
  const ok = at(["--approve", "1", "--store", "1=7"]);
  assert.deepEqual([pricedOf(ok).length, ok.prices[0]!.candidate.storeId], [1, 7]);
  assert.equal(at(["--link", "1=yamazaki-12-700", "--store", "1=7"]).prices[0]!.candidate.storeId, 7);
  assert.throws(() => at(["--approve", "1", "--store", "1=36"]), /지역/);
  assert.equal(plan([c(1, { priceYen: null, priceKrw: 60000, city: null, storeId: null })], ["--approve", "1"]).prices.length, 1); // 국내 가격은 매장을 몰라도 된다
});

test("인자 검사", () => {
  assert.throws(() => parseDecisions(["--approve", "3", "--reject", "3"]), /두 번/);
  assert.throws(() => parseDecisions(["--name", "3=아란"]), /--approve/);
  assert.throws(() => parseDecisions(["--approve", ""]), /번호가 아닙니다/);
  assert.throws(() => parseDecisions(["--link", "yamazaki"]), /번호가 아닙니다/);
  assert.throws(() => parseDecisions(["--foo", "1"]), /모르는 인자/);
});
