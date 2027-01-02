import { expect, it } from "vitest";
import { baseSet } from "@/lib/world/baseSet";
import { readLists } from "@/lib/world/items";
import type { ListKind } from "@/lib/world/keys";
import { checkOne, ctxOf } from "@/lib/world/lists/check";
import { KINDS } from "@/lib/world/lists/kinds";
import type { NameRow } from "@/lib/world/lists/spec";
import { readSys } from "@/lib/world/rollRules";
import { readRules } from "@/lib/world/rules";
import { WT } from "@/lib/world/text";

/** 새 세계의 기본 세트(W9-②-다) — 목록 관리가 보는 것과 같은 검사로 고칠 것 0 · 덜 채움 0 */
it("기본 세트 — 모든 항목이 고칠 것 없이 저장되는 모양 · 그 목록이 켜져 있어요 · 안내 글의 수와 같아요", () => {
  let n = 0;
  const { rules, rows } = baseSet(() => `id${++n}`);
  const names: Partial<Record<ListKind, NameRow[]>> = {};
  for (const r of rows) (names[r.kind] ??= []).push([r.id, r.n, 0, ...(typeof r.d.cat === "string" ? [r.d.cat] : [])] as unknown as NameRow);
  const base = { rules: readRules(rules), lists: readLists(rules.lists), sys: readSys(rules.sys), crit: "x2" as const, craft: "prob" as const, grades: [], names, skills: 0, infos: [], flags: [], places: [], tz: [], chars: [] };
  const c = ctxOf(base);
  for (const r of rows) {
    expect(KINDS[r.kind]!.on(base), `${r.kind}이(가) 꺼져 있어요`).toBe(true);
    const got = checkOne(r.kind, r.id, r.n, r.d, c);
    expect(got.faults, `${r.kind} ${r.n}`).toEqual([]);
    expect(got.n, r.kind).toBe(r.n);
    // 저장하고 다시 읽어도 같은 값(떨어져 나가는 칸이 없어요)
    expect(got.d, `${r.kind} ${r.n}`).toEqual(checkOne(r.kind, r.id, got.n, got.d, c).d);
  }
  const count = (k: ListKind) => rows.filter((r) => r.kind === k).length;
  expect([base.lists.cats.length, base.lists.rars.length, count("item"), count("ailment"), count("threshold"), count("madness"), count("gauge"), count("bond_stage"), base.lists.boards.length, base.lists.coin]).toEqual([5, 4, 3, 4, 4, 4, 3, 3, 1, "코인"]);
  expect(WT.baseHas).toMatch(/분류 5 · 희귀도 4 · 아이템 3.*상태이상 4.*문구 4 · 광기 표 4 · 생존 게이지 3 · 유대 단계 3 · 게시판 1/);
  expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
});
