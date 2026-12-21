import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { W_DONE, wOrder } from "../access/worldPlan";
import { SCENES } from "../world/feature/scenes";
import { LAB_MPC_KEYS, LAB_PLACE_FLAGS, LAB_PLACE_ITEMS, LAB_PLACE_KEYS, labMpcs, labPlaceEntries, labPlaces, type LabPlaceKey } from "@/lib/world/labPlaces";
import { readMpc } from "@/lib/world/mpcs";

const placeIds0 = (ids: { place: (k: LabPlaceKey) => string }) => new Set(LAB_PLACE_KEYS.map((k) => ids.place(k)));
import { readEntry, walk } from "@/lib/world/engine/blocks";
import { readPlace } from "@/lib/world/engine/places";

/**
 * 기능 테스트 세계(10 문서 3장 G) — 장면 계획의 틀 · 끝난 묶음의 장면이 진짜 문 위의 대본으로 있나 · 재료(장소 연습실)가 가리키는 것이 다 있나.
 * 대본 자체는 DB 시험에서 돌아요(tests/db/world-place.test.ts · world-run · world-happen).
 */
describe("기능 테스트 세계 — 틀", () => {
  it("장면 번호는 안 겹치고 · 묶음 이름이 바른 모양 · 10 문서 3장 G의 장면 열세 가지가 다 있어요", () => {
    expect(new Set(SCENES.map((s) => s.n)).size).toBe(SCENES.length);
    expect(SCENES.filter((s) => Number.isNaN(wOrder(s.bundle)))).toEqual([]);
    expect(SCENES.filter((s) => s.n <= 13)).toHaveLength(13);
  });

  it("끝난 묶음의 장면은 모두 진짜 문 위의 대본이 있어요(묶음을 끝낼 때 여기서 걸려요)", () => {
    const done = SCENES.filter((s) => W_DONE.includes(s.bundle));
    expect(done.filter((s) => !s.real).map((s) => `${s.n} · ${s.bundle}`)).toEqual([]);
    for (const s of done) {
      expect(existsSync(s.real!), `${s.n}: ${s.real}`).toBe(true);
      expect(readFileSync(s.real!, "utf8").includes(`장면 ${s.n}`), `${s.real}에 "장면 ${s.n}" 대본`).toBe(true);
    }
  });

  it("재료(장소 연습실)가 가리키는 것이 다 있어요 — 장소 · 플래그 · 아이템 · 블록 번호 안 겹침 · 읽어도 그대로", () => {
    const keys: LabPlaceKey[] = [...LAB_PLACE_KEYS];
    const ids = { place: (k: LabPlaceKey) => `pl-${k}`, flag: (k: string) => `fl-${k}`, item: (k: string) => `it-${k}`, mpc: (k: string) => `mp-${k}` };
    const mpcIds = new Set(LAB_MPC_KEYS.map((k) => ids.mpc(k)));
    // 연습 MPC(W6-①)가 가리키는 장소 · 아이템도 다 있어요
    for (const m of labMpcs(ids)) {
      const got = readMpc(ids.mpc(m.key), m.name, m.data);
      expect(placeIds0(ids).has(got.place), `${m.key}: 장소`).toBe(true);
      for (const r of [...got.sell, ...got.buy, ...got.likes, ...got.hates]) if (!r.i.startsWith("cat:")) expect(LAB_PLACE_ITEMS.some((i) => ids.item(i.key) === r.i), `${m.key}: ${r.i}`).toBe(true);
    }
    const made = labPlaces(ids);
    expect(made.places.map((p) => p.key).sort()).toEqual([...keys].sort());
    const placeIds = new Set(keys.map((k) => ids.place(k)));
    for (const l of made.links) expect(placeIds.has(l.a) && placeIds.has(l.b), `${l.a} → ${l.b}`).toBe(true);
    // 장소 칸은 읽는 문을 지나도 그대로(막혔을 때 문구 · 해금 · 비용 · 핀)
    for (const p of made.places) {
      const got = readPlace({ id: ids.place(p.key), name: p.name, kind: p.kind, ord: 0, rev: 1, data: p.data, is_area: p.isArea === true, area_id: p.area ? ids.place(p.area) : null });
      expect(got.isArea, p.key).toBe(p.isArea === true);
      expect(got.name, p.key).toBe(p.name);
      if (p.data.conds) expect(got.conds.length, p.key).toBe((p.data.conds as unknown[]).length);
      if (p.data.unlock) expect(got.unlock, p.key).toBe(p.data.unlock);
    }
    const flags = new Set(LAB_PLACE_FLAGS.map((f) => ids.flag(f.key)));
    const items = new Set(LAB_PLACE_ITEMS.map((i) => ids.item(i.key)));
    const blockIds: string[] = [];
    const bad: string[] = [];
    for (const e of labPlaceEntries(ids, "p-")) {
      const r = readEntry({ id: e.key, place_id: ids.place(e.place), name: e.name, kind: e.kind, ord: 0, rev: 1, data: e.data });
      expect(r.name, e.key).toBe(e.name);
      walk(r.blocks, (b) => {
        blockIds.push(b.id);
        if (b.t === "move" && !placeIds.has(b.v.place)) bad.push(`${e.key}: 장소 ${b.v.place}`);
        if ((b.t === "gain" || b.t === "lose") && b.v.kind === "item" && !items.has(b.v.name)) bad.push(`${e.key}: 아이템 ${b.v.name}`);
        if (b.t === "flag" && !flags.has(b.v.name)) bad.push(`${e.key}: 플래그 ${b.v.name}`);
        if (b.t === "cond" && b.v.what === "flag" && !flags.has(b.v.name)) bad.push(`${e.key}: 플래그 ${b.v.name}`);
        if (b.t === "cond" && b.v.what === "bond" && !mpcIds.has(b.v.name)) bad.push(`${e.key}: MPC ${b.v.name}`);
        if ((b.t === "shop" && !mpcIds.has(b.v.shop)) || (b.t === "gift" && !mpcIds.has(b.v.mpc))) bad.push(`${e.key}: MPC`);
        if (b.t === "effect") for (const f of b.v.list) if (f.k === "favor" && !mpcIds.has(f.pick)) bad.push(`${e.key}: 호감도 ${f.pick}`);
      });
    }
    expect(bad).toEqual([]);
    expect(new Set(blockIds).size).toBe(blockIds.length);
  });
});
