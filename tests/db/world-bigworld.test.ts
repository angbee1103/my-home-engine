import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import { LAB_BIG, LAB_BIG_ENTRY, LAB_BIG_KEY } from "@/lib/world/labBig";
import { PLT } from "@/lib/world/textPlace";
import type { MsgPage, PlacesView } from "@/lib/world/types";
import { R, seedPlay } from "../seed/playSeed";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { seedState } from "../seed/stateSeed";
import { W, clearWorlds, seedWorlds } from "../seed/worldSeed";
import { browserKit, restoreDb, snapshotDb, type Snap } from "./browser";
import { connect } from "./helpers";
import { fakeLiveEnv } from "./live";
import { memoryStore } from "./memStore";

/**
 * 큰 세계 재기(W5-② · D11-W5-1 11-5 ② · D11-W5-2 2장 ②) — 장소 100곳(지역 10 · 안쪽 50 · 바깥 40) · 방 30개 세계에서
 * 문마다 LAB_BIG.calls번 불러 걸린 시간을 재요. 작업 공간 · 자동 시험의 값(같은 컴퓨터 / 같은 데이터 센터)이고, 진짜 길의 값은 시험용 홈의 [큰 세계 재기]가 재요.
 * 끝(BIG_MS)은 "느려져 쓸 수 없게 된 것"을 잡는 넉넉한 끝이에요 — 표는 BIG_OUT 파일(있으면)과 시험 기록에 남겨요.
 */
const sql = connect(4);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);
const env = fakeLiveEnv();
/** 문 하나의 가운데 값 끝(ms) — 작업 공간에서 수십 ms라 스무 배 넘게 남겨요 */
const BIG_MS = 1500;
let seq = 0;
const key = () => `t-big-${String(++seq).padStart(15, "0")}`;
let snap: Snap;
let gm: InstanceType<typeof Browser>;
const call = async (door: string, ...args: unknown[]) => (await gm.call(door, ...args)).body as { ok: boolean; data?: unknown };

beforeAll(async () => {
  snap = await snapshotDb(sql);
  _setStorageForTests(memoryStore());
});
beforeEach(async () => {
  await restoreDb(sql, snap);
  await sql`update app.home_private set delegates = ${sql.json(delegatesOf("all"))}`;
  await sql`delete from app.rate_counters`;
  await seedWorlds(sql);
  await seedPlay(sql);
  await seedState(sql);
  env.set();
  process.env.WORLD_LAB = "1";
  gm = new Browser();
  await gm.signIn("member1", false);
});
afterAll(async () => {
  env.clear();
  delete process.env.WORLD_LAB;
  await clearWorlds(sql);
  await restoreDb(sql, snap);
  await sql.end();
});

const mid = (ms: number[]) => [...ms].sort((a, b) => a - b)[Math.floor(ms.length / 2)]!;
async function time(name: string, f: () => Promise<{ ok: boolean }>, out: string[][]): Promise<void> {
  const ms: number[] = [];
  for (let i = 0; i < LAB_BIG.calls; i++) {
    const t0 = performance.now();
    const r = await f();
    ms.push(Math.round(performance.now() - t0));
    expect(r.ok, `${name} ${JSON.stringify(r).slice(0, 200)}`).toBe(true);
  }
  const s = [...ms].sort((a, b) => a - b);
  out.push([name, String(mid(ms)), String(s[0]), String(s[s.length - 1])]);
  expect(mid(ms), `${name} 가운데 값`).toBeLessThan(BIG_MS);
}

describe("큰 세계 재기 — 장소 100곳 · 방 30개(W5-②)", () => {
  it("놓고 · 문마다 열 번 불러 재고 · 다시 누르면 다 지워요", async () => {
    const made = await call("w_lab", R.open, "bigworld", null, key());
    expect(made).toEqual({ ok: true, data: { n: LAB_BIG.areas * (LAB_BIG.inner + 1) + LAB_BIG.outer } });
    const big = await sql`select id, is_area, area_id from app.w_places where world_id = ${W.guest} and starts_with(data ->> 'lab_key', ${LAB_BIG_KEY})`;
    expect(big.length).toBe(100);
    expect(big.filter((p) => p.is_area).length).toBe(LAB_BIG.areas);
    const ids = big.map((p) => p.id as string);
    expect((await sql`select count(*)::int as n from app.w_rooms where place_id = any(${ids})`)[0]!.n).toBe(LAB_BIG.rooms);

    // 겹마다 보이는 것(GM 쪽은 해금 전도 다 봐요) — 바깥: 바깥 장소 40 + 지역 10 · 지역 하나의 안: 5
    const out = (await call("w_places", W.guest, R.open, "")).data as PlacesView;
    const outerBig = out.list.filter((p) => ids.includes(p.id));
    expect(outerBig.length).toBe(LAB_BIG.outer + LAB_BIG.areas);
    const area = outerBig.find((p) => p.area)!;
    const inside = (await call("w_places", W.guest, R.open, area.id)).data as PlacesView;
    expect(inside.list.length).toBe(LAB_BIG.inner);
    const entry = (await sql`select id from app.w_entries where world_id = ${W.guest} and name = ${LAB_BIG_ENTRY}`)[0]!.id as string;

    const rows: string[][] = [];
    await time("w_play", () => call("w_play", W.guest), rows);
    await time("w_places 바깥", () => call("w_places", W.guest, R.open, ""), rows);
    await time("w_places 지역", () => call("w_places", W.guest, R.open, area.id), rows);
    await time("w_entries", () => call("w_entries", R.open), rows);
    await time("w_press 해금", () => call("w_press", R.open, entry, null, 1, key()), rows);
    const table = [["문", "가운데(ms)", "가장 빠름", "가장 느림"], ...rows].map((r) => r.join("\t")).join("\n");
    console.log(`\n[큰 세계 재기 · ${process.env.CI ? "자동 시험" : "작업 공간"}]\n${table}\n`);
    if (process.env.BIG_OUT) writeFileSync(process.env.BIG_OUT, table);

    // 해금 알림 줄 — 첫 누름에 열린 방 가운데 "거리 40"이 보이게 된 방에(바깥 겹의 방 20 · 같은 줄은 한 번만)
    const line = PLT.line.unlock(`거리 ${LAB_BIG.outer}`);
    const bigRooms = (await sql`select id from app.w_rooms where place_id = any(${ids}) order by name`).map((r) => r.id as string);
    let got = 0;
    for (const rm of bigRooms) {
      const lines = ((await call("w_msgs", rm, null)).data as MsgPage).lines.map((l) => l.text);
      expect(lines.filter((t) => t === line).length, rm).toBeLessThanOrEqual(1);
      if (lines.includes(line)) got++;
    }
    expect(got).toBeGreaterThanOrEqual(LAB_BIG.rooms - LAB_BIG.areas);

    // 다시 누르면 지워요
    expect(await call("w_lab", R.open, "bigworld", null, key())).toEqual({ ok: true, data: { n: 0 } });
    expect((await sql`select count(*)::int as n from app.w_places where world_id = ${W.guest} and starts_with(data ->> 'lab_key', ${LAB_BIG_KEY})`)[0]!.n).toBe(0);
    expect((await sql`select count(*)::int as n from app.w_rooms where id = any(${bigRooms})`)[0]!.n).toBe(0);
    expect((await sql`select count(*)::int as n from app.w_entries where world_id = ${W.guest} and name = ${LAB_BIG_ENTRY}`)[0]!.n).toBe(0);
  }, 300_000);

  it("GM 쪽이 아니면 없는 것과 같아요 · 진짜 홈(연습실 꺼짐)에서도", async () => {
    const m = new Browser();
    await m.signIn("co", false);
    expect((await m.call("w_lab", R.open, "bigworld", null, key())).body).toEqual({ ok: false, error: "notfound" });
    delete process.env.WORLD_LAB;
    expect(await call("w_lab", R.open, "bigworld", null, key())).toEqual({ ok: false, error: "notfound" });
    expect((await sql`select count(*)::int as n from app.w_places where starts_with(data ->> 'lab_key', ${LAB_BIG_KEY})`)[0]!.n).toBe(0);
  });
});
