import { describe, expect, it } from "vitest";
import { buildSeed } from "@/lib/data/fake/seed";
import { DONE, LINE_PLAN } from "../access/plan";
import { SHEET } from "../access/sheet";
import { TABLES, TABLE_PLAN } from "../access/tables";
import { W_DONE, W_LINE_PLAN, W_TABLE_PLAN, wOrder } from "../access/worldPlan";

/**
 * 정답지 ↔ 계획(25 문서 6장 B1 "정답지 파일 전체의 뼈대").
 * - 끝난 묶음의 줄이 정답지에 다 있는지 · 정답지의 줄이 계획에 있는 번호인지 봐요(빠뜨린 채 지나갈 수 없게).
 * - 표도 같아요: DB에 만든 표는 계획에 있는 이름이어야 하고, 끝난 묶음의 표는 다 만들어져 있어야 해요.
 */
const base = (id: string) => id.replace(/-[a-z0-9-]+$/i, "");

describe("정답지의 뼈대", () => {
  it("계획의 줄 번호가 겹치지 않고, 줄마다 묶음 · 쉬운 말이 있어요", () => {
    const ids = LINE_PLAN.map(([id]) => id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const [id, bundle, say] of LINE_PLAN) {
      expect(/^B\d+$/.test(bundle), `${id}의 묶음`).toBe(true);
      expect(say.length, `${id}의 말`).toBeGreaterThan(8);
    }
  });

  it("끝난 묶음의 줄은 정답지에 모두 있어요", () => {
    const have = new Set(SHEET.map((l) => l.id));
    const missing = LINE_PLAN.filter(([, bundle]) => DONE.includes(bundle))
      .map(([id]) => id)
      .filter((id) => !have.has(id) && ![...have].some((h) => h.startsWith(`${id}-`)));
    expect(missing, "끝난 묶음인데 정답지에 없는 줄").toEqual([]);
  });

  it("정답지의 줄은 모두 계획에 있는 번호예요(번호 그대로, 또는 계획의 번호 + 꼬리표)", () => {
    const planned = new Set([...LINE_PLAN, ...W_LINE_PLAN].map(([id]) => id));
    const stray = SHEET.map((l) => l.id).filter((id) => !planned.has(id) && !planned.has(base(id)));
    expect(stray, "계획에 없는 줄 번호").toEqual([]);
  });

  it("정답지의 줄이 켜진 묶음(since)은 계획의 묶음보다 늦지 않아요", () => {
    const order = (b: string) => Number(b.slice(1));
    const plan = new Map(LINE_PLAN.map(([id, bundle]) => [id, bundle]));
    for (const l of SHEET) {
      if (l.since.startsWith("W")) continue; // 세계형 줄은 아래 "세계형 정답지의 뼈대"가 봐요
      const want = plan.get(l.id) ?? plan.get(base(l.id));
      if (want && plan.has(l.id)) expect(order(l.since), `${l.id}: 계획은 ${want}인데 ${l.since}에 켰어요`).toBeLessThanOrEqual(order(want));
    }
  });

  it("아직 안 끝난 묶음의 줄 수를 알려 줘요(보고용)", () => {
    const left = new Map<string, number>();
    for (const [, bundle] of LINE_PLAN) if (!DONE.includes(bundle)) left.set(bundle, (left.get(bundle) ?? 0) + 1);
    const total = LINE_PLAN.length;
    const on = LINE_PLAN.filter(([, b]) => DONE.includes(b)).length;
    console.log(`[정답지] 계획 ${total}줄 가운데 ${on}줄 켬 · 남은 줄: ${[...left].sort((a, b) => Number(a[0].slice(1)) - Number(b[0].slice(1))).map(([b, n]) => `${b} ${n}`).join(" · ")}`);
    expect(on).toBeGreaterThan(0);
  });
});

describe("표의 계획", () => {
  it("계획의 표 이름이 겹치지 않아요", () => {
    const names = TABLE_PLAN.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("만든 표는 모두 계획에 있고, 읽는 길(안쪽 읽기 / 서버 그대로)이 계획과 같아요", () => {
    const plan = new Map([...TABLE_PLAN, ...W_TABLE_PLAN].map((t) => [`app.${t.name}`, t]));
    for (const t of TABLES) {
      const p = plan.get(t.name);
      expect(p, `${t.name} — 계획(tests/access/tables.ts의 TABLE_PLAN)에 먼저 적어요`).toBeTruthy();
      expect(t.since, `${t.name}의 묶음`).toBe(p!.bundle);
      if (p!.read !== "mixed") expect(t.inner, `${t.name}의 읽는 길`).toBe(p!.read === "inner");
    }
  });

  it("가짜 자료의 표(코드의 형 FakeDb)는 하나도 빠짐없이 계획에 있어요", () => {
    const planned = new Set(TABLE_PLAN.map((t) => t.name));
    const fakeTables = Object.keys(buildSeed()).filter((k) => k !== "v");
    expect(fakeTables.length).toBeGreaterThan(30);
    expect(fakeTables.filter((k) => !planned.has(k)), "가짜 자료에는 있는데 계획에 없는 표").toEqual([]);
    // 계획에만 있는 표 = 서버에서 새로 생긴 자리(가짜 자료는 메모리 · 브라우저에 두던 것) — 관리 기록은 B3부터 · 메모의 본 곳은 B7부터 가짜 자료에도 있어요
    expect(TABLE_PLAN.map((t) => t.name).filter((n) => !fakeTables.includes(n)).sort()).toEqual(["files_gone", "home_secrets", "log_chunks", "log_heads", "log_import_parts", "log_imports", "post_passes", "rate_counters", "schema_migrations", "sessions"]);
  });

  it("끝난 묶음의 표는 모두 만들어져 있어요", () => {
    const made = new Set(TABLES.map((t) => t.name));
    // 서버에서 다른 표에 담는 것(as)은 그 표들이 있으면 돼요(예: 로그 줄 → 로그 머리 · 묶음)
    const missing = TABLE_PLAN.filter((t) => DONE.includes(t.bundle) && !(t.as ? t.as.every((n) => made.has(`app.${n}`)) : made.has(`app.${t.name}`))).map((t) => t.name);
    expect(missing).toEqual([]);
  });
});

/**
 * 세계형(V2) 정답지의 뼈대(28 문서 3장 3번 · D11 15장) — 계획은 tests/access/worldPlan.ts.
 * 홈의 뼈대(위)와 같은 약속을 세계형 묶음(W0-3 · W1-1 …)에 걸어요.
 */
describe("세계형 정답지의 뼈대", () => {
  it("계획의 줄 번호가 겹치지 않고(홈의 번호와도), 줄마다 묶음 · 쉬운 말이 있어요", () => {
    const ids = W_LINE_PLAN.map(([id]) => id);
    expect(new Set(ids).size).toBe(ids.length);
    const home = new Set(LINE_PLAN.map(([id]) => id));
    expect(ids.filter((id) => home.has(id)), "홈의 계획과 겹치는 번호").toEqual([]);
    for (const [id, bundle, say] of W_LINE_PLAN) {
      expect(Number.isFinite(wOrder(bundle)), `${id}의 묶음 ${bundle}`).toBe(true);
      expect(say.length, `${id}의 말`).toBeGreaterThan(8);
    }
  });

  it("끝난 세계형 묶음의 줄은 정답지에 모두 있어요", () => {
    const have = new Set(SHEET.map((l) => l.id));
    const missing = W_LINE_PLAN.filter(([, bundle]) => W_DONE.includes(bundle))
      .map(([id]) => id)
      .filter((id) => !have.has(id) && ![...have].some((h) => h.startsWith(`${id}-`)));
    expect(missing, "끝난 묶음인데 정답지에 없는 줄").toEqual([]);
  });

  it("정답지의 세계형 줄은 계획의 묶음보다 늦지 않게 켰어요", () => {
    const plan = new Map(W_LINE_PLAN.map(([id, bundle]) => [id, bundle]));
    for (const l of SHEET.filter((x) => x.since.startsWith("W"))) {
      expect(Number.isFinite(wOrder(l.since)), `${l.id}의 묶음 ${l.since}`).toBe(true);
      const want = plan.get(l.id);
      if (want) expect(wOrder(l.since), `${l.id}: 계획은 ${want}인데 ${l.since}에 켰어요`).toBeLessThanOrEqual(wOrder(want));
    }
  });

  it("세계형 표의 계획: 64개 · 이름은 모두 w_로 시작 · 홈의 표와 안 겹쳐요(D11 5장)", () => {
    const names = W_TABLE_PLAN.map((t) => t.name);
    expect(names.length).toBe(64);
    expect(new Set(names).size).toBe(names.length);
    expect(names.filter((n) => !/^w_[a-z0-9_]+$/.test(n))).toEqual([]);
    const home = new Set(TABLE_PLAN.map((t) => t.name));
    expect(names.filter((n) => home.has(n))).toEqual([]);
    for (const t of W_TABLE_PLAN) expect(Number.isFinite(wOrder(t.bundle)), `${t.name}의 묶음`).toBe(true);
  });

  it("DB의 w_ 표는 세계형 계획에만 · 그 밖의 표는 홈의 계획에만 있어요(이름으로 어느 쪽인지 보이게)", () => {
    const wPlan = new Set(W_TABLE_PLAN.map((t) => `app.${t.name}`));
    const homePlan = new Set(TABLE_PLAN.map((t) => `app.${t.name}`));
    for (const t of TABLES) {
      if (t.name.startsWith("app.w_")) expect(wPlan.has(t.name) && !homePlan.has(t.name), t.name).toBe(true);
      else expect(homePlan.has(t.name) && !wPlan.has(t.name), t.name).toBe(true);
    }
  });

  it("끝난 세계형 묶음의 표는 모두 만들어져 있어요 · 남은 줄 수를 알려 줘요(보고용)", () => {
    const made = new Set(TABLES.map((t) => t.name));
    expect(W_TABLE_PLAN.filter((t) => W_DONE.includes(t.bundle) && !made.has(`app.${t.name}`)).map((t) => t.name)).toEqual([]);
    const on = W_LINE_PLAN.filter(([, b]) => W_DONE.includes(b)).length;
    console.log(`[세계형 정답지] 계획 ${W_LINE_PLAN.length}줄 가운데 ${on}줄 켬 · 표 ${W_TABLE_PLAN.length}개 가운데 ${W_TABLE_PLAN.filter((t) => made.has(`app.${t.name}`)).length}개 만듦`);
  });
});
