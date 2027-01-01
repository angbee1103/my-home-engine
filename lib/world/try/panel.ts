/** 시험의 옆 칸 · 가방 · 뽑기 카드가 그리는 것(W9-⑤-나) — GM 도구의 칸과 같은 모양이라 그 칸을 그대로 써요(lib/world/tool/view.ts) */
import { bagOf } from "../bag";
import { dies } from "../engine/body";
import { aimAt, aimFits, aimsOf, effectsOf } from "../engine/bag";
import { lvKey } from "../engine/facLv";
import { payDraw, pityLeft } from "../engine/gacha";
import { payable } from "../engine/quest";
import { fighting } from "../engine/run";
import type { Entry } from "../engine/blocks";
import { tzFit } from "../day";
import type { FlowCard } from "../flowCards";
import type { Raw } from "../kit/raw";
import { UT } from "../textBond";
import { TY } from "../textTry";
import { baseView, charView, liveMarks, type ToolRow } from "../tool/view";
import { keyOf, type ToolBase, type ToolChar, type ToolVal } from "../tool/form";
import type { BagItem, DrawLook } from "../types";
import type { Loaded } from "./board";
import { roomOf, type TryState } from "./state";
import type { TryRow } from "./form";
import type { TryWorld } from "./world";

/** 켜진 플래그 · 쓴 진입 횟수를 GM 도구의 열쇠로 — at = 그 캐릭터 / 세계와 방의 것(null) */
function marks(s: TryState, at: string | null): Record<string, ToolVal> {
  const out: Record<string, ToolVal> = {};
  for (const k of s.on) {
    const [f, who = ""] = k.split("@") as [string, string | undefined];
    const room = who === "" || who.startsWith("r:");
    if (at === null ? room : who === at) out[keyOf({ k: "flag", at: who.replace(/^r:/, ""), x: f })] = true;
  }
  for (const [k, n] of s.counts) {
    const p = k.split(":");
    if (p[0] !== "e" || n <= 0) continue;
    if (at === null ? p[2] !== "c" : p[2] === "c" && p[3] === at) out[keyOf({ k: "cnt", at: p[2] === "w" ? "" : p[3]!, x: k })] = n;
  }
  return out;
}
/** 지금 방의 캐릭터들 · 모든 방 */
export function toolOf(w: TryWorld, s: TryState, { kit, wk, b }: Loaded): ToolBase {
  const rows = w.rows.filter((r) => !r.draft).map((r): ToolRow => { const d = (r.data ?? {}) as Raw; return { id: r.id, kind: r.kind, name: r.name, cat: typeof d.cat === "string" ? d.cat : null, g: Array.isArray(d.effG) ? d.effG.length : null, pet: r.kind === "pet" ? d : null }; });
  return baseView({ ...wk, kit }, rows, {
    chars: b.chars.map((c) => ({ id: c.id, n: c.name, by: "", dead: !c.alive })), rooms: s.rooms.map((r) => ({ id: r.id, n: r.name, place: (r.place && w.allPlaces.get(r.place)?.name) || "", chars: r.chars })),
    flags: w.flags.map((f) => ({ ...f })), entries: w.order.map((id) => ({ id, n: w.open.get(id)!.n })), day: s.day, logs: 0,
  });
}
export function toolCharOf(s: TryState, { kit, b }: Loaded, id: string): ToolChar | null {
  const x = b.sheets.get(id);
  const r = roomOf(s, s.at);
  return x ? charView(x, kit, liveMarks(marks(s, id), kit.dayH ?? 5, s.now, s.day), { n: x.name, by: "", dead: !x.alive, room: { id: r.id, n: r.name }, fight: null }) : null;
}
/** 세계의 지금 값 — 일차 · 방마다 시간대 · 플래그 · 횟수 */
export const worldVals = (s: TryState, { kit, wk }: Loaded): Record<string, ToolVal> => ({
  ...liveMarks(marks(s, null), kit.dayH ?? 5, s.now, s.day), [keyOf({ k: "day", at: "", x: "" })]: s.day, ...Object.fromEntries(s.rooms.map((r) => [keyOf({ k: "tz", at: r.id, x: "" }), tzFit(wk.dayRules, r.tz)])),
});
/** 시설과 지금 레벨 — 시험에서는 모든 베이스캠프에 같이 지어요 */
export const facsOf = (w: TryWorld, s: TryState, { kit }: Pick<Loaded, "kit">): { id: string; n: string; lv: number; max: number }[] =>
  kit.base?.on ? kit.base.facs.filter((f) => !f.hidden).map((f) => ({ id: f.id, n: f.n, max: f.maxLv, lv: Math.max(0, ...w.base.camps.map((c) => s.lv.get(lvKey(f.id, c)) ?? 0)) })) : [];

/* ── 가방 ── */

export type TryItem = { i: BagItem; /** 할 수 있는 일 */ can: "use" | "equip" | "off" | null; /** 고를 수 있는 사람 · 몇 명까지(0 = 안 고름) */ to: { id: string; n: string }[]; max: number };
export function itemsOf({ b, kit, wk }: Loaded, id: string): TryItem[] {
  const s = b.sheets.get(id);
  if (!s) return [];
  const bag = bagOf(s, kit, wk.lists, wk.rules, true);
  const fights = fighting(b.run);
  const free = s.alive && !fights.includes(id);
  return [...bag.worn.map((i) => ({ i, can: free ? ("off" as const) : null, to: [], max: 0 })), ...bag.bag.map((i): TryItem => {
    const it = kit.item(i.item);
    const fx = it ? effectsOf(it, i.grade) : [];
    const max = aimsOf(fx);
    const aim = aimAt(fx);
    const to = max ? b.chars.filter((c) => (aim === "live" ? c.alive : aimFits(b.sheets.get(c.id), aim) && !dies(b.sheets.get(c.id)!, kit)) && !fights.includes(c.id)) : [];
    const can = !free || i.m === "ammo" || i.m === "mat" || i.m === "key" ? null : i.m === "equip" || i.m === "gun" ? "equip" : i.when === "bat" ? null : "use";
    return { i, can, to: to.map((c) => ({ id: c.id, n: c.name })), max };
  })];
}

/* ── 뽑기 카드 ── */

/** 비용이 있는 뽑기 카드의 몫(server/doors/gacha.ts w_draw_look과 같은 셈) */
export function drawLook(s: TryState, { b, kit, wk }: Loaded, line: string): DrawLook["rows"] {
  const c = s.lines.find((x) => x.l.id === line)?.l.flow;
  const g = c?.t === "gacha" ? kit.gacha?.(c.table) : undefined;
  if (c?.t !== "gacha" || !g || g.hidden) return [];
  return c.who.flatMap(({ id }) => {
    const x = b.sheets.get(id);
    if (!x || !b.chars.some((y) => y.id === id)) return [];
    const why = !x.alive ? "char_dead" : (b.place ?? "") !== c.place ? "draw_away" : payDraw(x, g, c.n, kit) ? null : "draw_cost";
    const have = g.cost === "coin" ? UT.draw.coin(x.money, wk.lists.coin) : g.cost === "item" ? UT.draw.item(kit.item(g.costI)?.n ?? UT.draw.noItem, payable(x, g.costI, kit)) : "";
    return [{ id, n: x.name, mine: true, left: pityLeft(g, x, kit), have, why: c.st === "open" ? (why as DrawLook["rows"][number]["why"]) : null }];
  });
}

/* ── 창 · 덜 채운 항목 ── */

/** 창을 여는 카드면 그 창의 이름(시험은 "열려요"까지만) */
export function windowOf(c: FlowCard | null | undefined): string | null {
  if (c?.t === "mpc") return TY.win[c.what](c.name);
  if (c?.t === "board") return TY.win.board(c.name);
  if (c?.t === "base") return TY.win[c.what](c.name);
  return c?.t === "quest" ? TY.win.quests : c?.t === "letter" ? TY.win.letter : null;
}
/** 그 진입이 가리키는 덜 채운 항목들 */
export function draftsIn(w: TryWorld, e: Entry): { id: string; n: string; kind: TryRow["kind"] | "place" }[] {
  if (!w.drafts.size) return [];
  const text = JSON.stringify([e.conds, e.open, e.blocks]);
  return [...w.drafts].filter(([id]) => text.includes(JSON.stringify(id))).map(([id, x]) => ({ id, ...x }));
}
