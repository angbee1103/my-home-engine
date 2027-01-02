/** 목록 관리 · 블록 편집기 · 시험 플레이의 바탕(이름표 · 규칙) — 줄에서 셈만 해요(W9-②). 서버와 시험 플레이가 같이 써요 */
import { combatSetOf } from "../battleSet";
import { craftSetOf } from "../crafts";
import { readDayRules } from "../day";
import { readLists } from "../items";
import type { ListKind } from "../keys";
import type { Raw } from "../kit/raw";
import { readSys } from "../rollRules";
import { readRules } from "../rules";
import type { ListBase, NameRow } from "./spec";

export function listBaseOf(rules0: unknown, o: { skills: number; names: readonly Raw[]; flags: readonly Raw[]; places: readonly Raw[]; chars: readonly Raw[]; infos?: readonly Raw[] }): ListBase {
  const raw = (rules0 && typeof rules0 === "object" ? rules0 : {}) as Raw;
  const names: ListBase["names"] = {};
  for (const r of o.names) {
    const row: NameRow = [r.id as string, r.name as string, (r.draft === true ? 1 : 0) + (r.hidden === true ? 2 : 0) + (r.by_g === true ? 4 : 0), ...(typeof r.cat === "string" ? ([r.cat] as const) : [])] as unknown as NameRow;
    (names[r.kind as ListKind] ??= []).push(row);
  }
  const craft = craftSetOf(raw);
  const day = readDayRules(raw);
  const two = (l: readonly Raw[]) => l.map((r) => ({ id: r.id as string, n: r.name as string }));
  return {
    rules: readRules(raw), lists: readLists(raw.lists), sys: readSys(raw.sys), crit: combatSetOf(raw).crEff, craft: craft.craftHow, grades: craft.craftOn ? [...craft.craftN] : [],
    names, skills: o.skills, flags: two(o.flags), infos: two(o.infos ?? []), places: o.places.map((r) => ({ id: r.id as string, n: r.name as string, ...(r.is_area === true ? { k: "a" as const } : r.kind === "camp" ? { k: "c" as const } : r.kind === "danger" ? { k: "d" as const } : {}) })), tz: day.tzOn ? [...day.tzN] : [], chars: two(o.chars),
  };
}
