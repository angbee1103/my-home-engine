import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GUEST, defineDoor, fixedViewer, type DoorList } from "@/lib/server/door";
import { handleDoorRequest } from "@/lib/server/handle";
import { BUDGET, KB, doorMeter, meteredDb, overBudget } from "../budget/meter";
import { connect } from "./helpers";

/**
 * 예산 재는 틀이 실제로 세는지(24 문서 5-1) — 시험용 문 둘로: 가벼운 목록 / "큰 덩어리를 통째로"(지난 사고의 모양).
 * 진짜 화면의 예산 시험은 그 화면의 문을 만드는 묶음(B4부터)에서 이 틀로 넣어요.
 */
const sql = connect(3);
beforeAll(async () => {
  await sql.unsafe(`
    drop schema if exists t_budget cascade; create schema t_budget;
    create table t_budget.posts (id serial primary key, title text not null, body text not null);
    insert into t_budget.posts (title, body) select '글 ' || g, repeat('가나다라마바사', 700) from generate_series(1, 60) g;
  `);
});
afterAll(async () => {
  await sql.unsafe("drop schema if exists t_budget cascade");
  await sql.end();
});

const doors: DoorList = {
  list_light: defineDoor<null, unknown>({ name: "list_light", mode: "read", open: "anyone", reads: "server", input: () => ({ ok: true, value: null }), run: async (ctx) => ({ ok: true, data: await ctx.tx`select id, title from t_budget.posts order by id desc limit 20` }) }),
  list_heavy: defineDoor<null, unknown>({ name: "list_heavy", mode: "read", open: "anyone", reads: "server", input: () => ({ ok: true, value: null }), run: async (ctx) => ({ ok: true, data: (await ctx.tx`select * from t_budget.posts`).map((r) => ({ id: r.id, title: r.title })) }) }),
};

async function open(name: string, m: ReturnType<typeof doorMeter>) {
  const req = new Request(`http://home.test/api/door/${name}`, { method: "POST", headers: { "content-type": "application/json", host: "home.test", origin: "http://home.test" }, body: '{"args":[]}' });
  const res = await handleDoorRequest(req, name, { doors, db: () => meteredDb(sql, m.onRows), viewer: fixedViewer(GUEST), meter: m.meter, log: () => {} });
  expect(res.status).toBe(200);
}

describe("예산 재는 틀", () => {
  it("가벼운 목록은 화면 예산 안이에요 — 호출 수 · DB에서 받은 양을 세요", async () => {
    const m = doorMeter();
    await open("list_light", m);
    expect(m.used.calls).toBe(1);
    expect(m.used.queries).toBe(2); // 틀의 한 번("지금 보는 사람"을 DB에 알림 — B1) + 문의 한 번
    expect(m.used.dbBytes).toBeGreaterThan(200);
    expect(m.used.dbBytes).toBeLessThan(4 * KB);
    expect(overBudget(m.used, BUDGET.screen, "목록")).toEqual([]);
  });

  it("브라우저로는 조금만 보내도, DB에서 통째로 받으면 걸려요(지난 사고의 모양)", async () => {
    const m = doorMeter();
    await open("list_heavy", m);
    expect(m.used.outBytes).toBeLessThan(4 * KB); // 브라우저가 받는 것은 작아요
    expect(m.used.dbBytes).toBeGreaterThan(BUDGET.screen.dbBytes); // 그런데 DB에서는 본문까지 다 받았어요
    expect(overBudget(m.used, BUDGET.screen, "목록").join(" ")).toContain("DB에서");
  });

  it("같은 문을 여러 번 부르면 호출 수 예산에 걸려요", async () => {
    const m = doorMeter();
    for (let i = 0; i < 6; i++) await open("list_light", m);
    expect(overBudget(m.used, BUDGET.screen, "목록").join(" ")).toContain("list_light×6");
  });
});
