/** GM 도구의 칸이 그리는 것 — 한 벌(Sheet)과 규칙에서 셈만 해요. 서버(server/tool.ts)와 시험 플레이(try/panel.ts)가 같이 써요 */
import { usedSlots } from "../engine/bag";
import { ACT_SYS } from "../engine/acts";
import { dayKey } from "../engine/dayKey";
import { ACTS } from "../engine/effects";
import { favorOn } from "../engine/mpc";
import type { Kit, Sheet } from "../engine/types";
import { BARS } from "../keys";
import type { WorldKit } from "../kit/make";
import { readPet } from "../pets";
import { ACT_NAME } from "../textTime";
import { TL } from "../textTool";
import { valsOf } from "./apply";
import type { Named, ToolBase, ToolChar, ToolVal } from "./form";

/** 목록의 줄 가운데 칸이 쓰는 것 — g = 등급마다 효과가 다른 아이템의 등급 수 · pet = 펫의 칸 묶음 */
export type ToolRow = { id: string; kind: string; name: string; cat: string | null; g: number | null; pet: unknown };

export function baseView(w: Pick<WorldKit, "kit" | "rules" | "lists" | "sys" | "dayRules">, rows: readonly ToolRow[], o: Pick<ToolBase, "chars" | "rooms" | "flags" | "entries" | "day" | "logs">): ToolBase {
  const { kit, rules, lists, sys } = w;
  const of = (k: string): Named[] => rows.filter((r) => r.kind === k).map((r) => ({ id: r.id, n: r.name }));
  return {
    chars: o.chars, rooms: o.rooms,
    bars: BARS.filter((k) => rules.bars[k].on).map((k) => ({ k, n: rules.bars[k].n, end: rules.bars[k].end })),
    stats: rules.stats.map((s) => ({ id: s.id, n: s.n })), traits: rules.traits.map((s) => ({ id: s.id, n: s.n })), total: rules.total,
    coin: lists.coin, bag: rules.bag, revive: Math.max(1, rules.reviveV),
    gauges: (kit.live?.gauges ?? []).map((g) => ({ id: g.id, n: g.n })), ails: sys.ailment ? of("ailment") : [], mads: sys.madness ? of("madness") : [],
    items: rows.filter((r) => r.kind === "item").map((r) => ({ id: r.id, n: r.name, cat: lists.cats.find((c) => c.id === r.cat)?.n ?? "", ...((r.g ?? 0) > 1 ? { g: r.g! } : {}) })),
    grades: kit.craft?.craftOn ? [...kit.craft.craftN] : [],
    mpcs: (kit.mpcs ?? []).filter((m) => favorOn(m, kit.loveW)).map((m) => ({ id: m.id, n: m.n, st: m.stages.map((s) => ({ n: s.n, a: s.a })) })),
    bond: sys.bond ? { n: kit.bond!.set.name, max: kit.bond!.set.max, st: kit.bond!.stages.map((s) => ({ n: s.n, at: s.at })) } : null,
    quests: sys.quest ? of("quest") : null,
    pets: sys.pet ? rows.filter((r) => r.kind === "pet").map((r) => ({ id: r.id, n: r.name, hp: readPet(r.id, r.name, r.pet).hp })) : null,
    acts: ACTS.filter((k) => sys[ACT_SYS[k]] && (rules.acts[k] ?? 0) > 0).map((k) => ({ k, n: ACT_NAME[k], max: rules.acts[k] })),
    flags: o.flags, entries: o.entries,
    tz: w.dayRules.tzOn ? [...w.dayRules.tzN] : [], day: o.day, logs: o.logs,
  };
}
/** 지금 세는 횟수의 열쇠인가 — "하루 N번"은 오늘(실제 하루 · 세계 일차)의 것만. 지난날의 줄은 돌려줄 것이 없어요 */
export const liveMarks = (v: Record<string, ToolVal>, h: number, now: number, day: number): Record<string, ToolVal> =>
  Object.fromEntries(Object.entries(v).filter(([k]) => !k.startsWith("cnt|") || (!/:dd?:/.test(k) || k.endsWith(`:d:${dayKey(now, h)}`) || k.endsWith(`:dd:${day}`))));

/** 캐릭터 한 명 — marks = 켜진 플래그 · 쓴 횟수 */
export function charView(s: Sheet, kit: Kit, marks: Record<string, ToolVal>, o: Pick<ToolChar, "n" | "by" | "dead" | "room" | "fight">): ToolChar {
  const grade = (g: number | null) => (g === null ? "" : (kit.craft?.craftN[g] ?? ""));
  const nameOf = (i: string) => kit.item(i)?.n ?? kit.live?.pet(i)?.n ?? "";
  return {
    id: s.id, ...o, vals: { ...valsOf(s, kit), ...marks },
    bag: [...s.bag].sort((a, b) => Number(b.slot !== null) - Number(a.slot !== null) || a.ord - b.ord).map((b) => ({
      id: b.id, n: nameOf(b.item), c: b.n, sub: [kit.catName?.(kit.item(b.item)?.cat ?? "") ?? "", grade(b.grade), b.slot !== null ? TL.worn : ""].filter(Boolean).join(" · "),
    })),
    used: usedSlots(s), claims: s.claims.map((x) => ({ n: nameOf(x.item), c: x.n })),
  };
}
