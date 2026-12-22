import assert from "node:assert/strict";
import { test } from "node:test";
import { parseDecisions, planCandidates, type Candidate } from "./candidates";

const c = (id: number, x: Partial<Candidate> = {}): Candidate => ({
  id, submissionId: null, labelText: "アラン 10年", nameKo: "아란 10년", nameEn: "Arran 10", category: "whisky", volumeMl: 700, ageYears: 10,
  priceYen: 5000, city: "fukuoka", storeId: 1, observedOn: "2026-12-22", status: "pending", productId: null, reviewedAt: null, createdAt: new Date(0), ...x,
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

test("인자 검사", () => {
  assert.throws(() => parseDecisions(["--approve", "3", "--reject", "3"]), /두 번/);
  assert.throws(() => parseDecisions(["--name", "3=아란"]), /--approve/);
  assert.throws(() => parseDecisions(["--approve", ""]), /번호가 아닙니다/);
  assert.throws(() => parseDecisions(["--link", "yamazaki"]), /번호가 아닙니다/);
  assert.throws(() => parseDecisions(["--foo", "1"]), /모르는 인자/);
});
