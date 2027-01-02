/** 블록 한 줄 요약 · 갈래의 이름 · 기다리는 블록의 글(시안 `sumOf` · `brLabel` · `waitOf`) — 순서 목록 · 흐름도가 같이 써요 */
import { PROB_REST, readRich, richText, type BlockKind } from "../engine/blocks";
import { effectSay } from "../lists/sum";
import { condSay } from "../lists/more";
import { options } from "../lists/check";
import type { ListCtx, Raw } from "../lists/spec";
import { BE, BLOCK_NAME, SCOPE_NAME } from "../textBlocks";
import { ACT_NAME } from "../textEffect";
import { ROLL_KIND_NAME } from "../textRun";
import type { RollKind } from "../keys";
import { cntText } from "./check";
import type { EBlock } from "./form";

const B = BE.b;
const O = BE.o;
const rows = (x: unknown): Raw[] => (Array.isArray(x) ? (x as Raw[]) : []);
const str = (x: unknown): string => (typeof x === "string" ? x : "");
const cut = (s: string, n: number) => { const t = [...s.replace(/\s+/g, " ").trim()]; return t.length > n ? `${t.slice(0, n - 1).join("")}…` : t.join(""); };
const of = (l: readonly (readonly [string, string])[], v: unknown) => l.find(([k]) => k === v)?.[1] ?? "";
const NONE = "?";

export function sumBlock(b: EBlock, c: ListCtx): string {
  const v = b.v;
  const mpc = (id: unknown) => c.names.mpc.get(str(id))?.n ?? NONE;
  const speak = v.who === "mpc" && v.mpc ? `${mpc(v.mpc)}: ` : v.who === "name" && v.wname ? `${str(v.wname)}: ` : "";
  const flag = (id: unknown) => c.flags.find((f) => f.id === id)?.n ?? NONE;
  switch (b.t) {
    case "text": return speak + (cut(richText(readRich(v.body)), 60) || (v.pic || v.clip ? `(${B.shown})` : `(${BE.chk.body})`));
    case "choice": return `${cut(str(v.q), 40) || `(${BE.chk.q})`}${Number(v.lim) > 0 ? ` · ${String(v.lim)}${of(O.unit, v.limU)}` : ""}`;
    case "rand": return `${speak}${cut(rows(v.list).map((x) => str(x.t)).filter(Boolean).join(" / "), 50) || `(${BE.chk.line})`}`;
    case "roll": return `${ROLL_KIND_NAME[v.kind as RollKind] ?? ""} · ${[...c.rules.stats, ...c.rules.traits].find((s) => s.id === v.stat)?.n ?? B.statNone} ≥ ${String(v.dc)}${v.who === "presser" ? "" : ` · ${of(O.rollWho, v.who)}`}`;
    case "prob": return [...rows(v.rows).map((r) => `${Number(r.p) || 0}%`), B.rest(rest(v))].join(" / ");
    case "cond": return condSay(v, c) || `(${BE.chk.cond})`;
    case "vote": return `${cut(str(v.q), 40) || `(${BE.chk.q})`}${v.cand === "chars" ? ` · ${of(O.cand, "chars")}` : ""}`;
    case "puzzle": return cut(str(v.q), 50) || `(${BE.chk.q})`;
    case "battle": return rows(v.foes).filter((f) => f.n).map((f) => `${(c.names.enemy.get(str(f.n)) ?? c.names.tracker.get(str(f.n)))?.n ?? NONE} ×${cntText(f.c)}`).join(", ") || `(${BE.chk.foe})`;
    case "effect": return rows(v.list).map((e) => effectSay(e, c)).join(", ") || `(${BE.chk.eff})`;
    case "gain": case "lose": {
      const l = b.t === "lose" ? O.lose : O.gain;
      if (v.kind === "coin") return `${c.lists.coin} ${cntText(v.cnt)}`;
      if (v.kind === "act") return `${of(l, v.kind)} · ${ACT_NAME[str(v.name) as keyof typeof ACT_NAME] ?? NONE} ${cntText(v.cnt)}`;
      const k = ({ item: "item", explore: "explore", recipe: "recipe", pet: "pet", handout: "handout" } as const)[str(v.kind) as "item"];
      const n = k ? c.names[k].get(str(v.name))?.n : str(v.title);
      return `${of(l, v.kind) || str(v.kind)} · ${n || NONE}${v.kind === "item" || v.kind === "explore" ? ` ×${cntText(v.cnt)}` : ""}`;
    }
    case "move": return `→ ${c.places.find((p) => p.id === v.place)?.n ?? NONE}${v.who === "room" ? "" : ` · ${of(O.move, v.who)}`}`;
    case "quest": return `${of(O.quest, v.mode)} · ${c.names.quest.get(str(v.quest))?.n ?? NONE}`;
    case "shop": return `${mpc(v.shop)} · ${of(O.tab, v.tab)}`;
    case "board": return options("boards", c).find((x) => x.id === v.board)?.n ?? NONE;
    case "edu": case "gift": return mpc(v.mpc);
    case "flag": { const f = c.be?.flags.find((x) => x.id === v.name); return `${f?.n ?? NONE} ${v.on === false ? BE.turn.off : BE.turn.on}${f && f.scope !== "world" ? ` · ${SCOPE_NAME[f.scope]}` : ""}`; }
    case "letter": return `${mpc(v.from)} → ${of(O.who5, v.to)}${v.body ? ` · ${cut(str(v.body), 24)}` : ""}`;
    case "bgm": return v.mode === "set" ? `${str(v.title) || BLOCK_NAME.bgm[0]} · ${of(O.bgmAt, v.scope)}` : `${of(O.bgm, v.mode)} · ${of(O.bgmAt, v.scope)}`;
    case "draw": return `${c.names.gacha.get(str(v.table))?.n ?? NONE} ×${String(v.n)}`;
    case "timer": return `${v.label ? `${str(v.label)} · ` : ""}${String(v.min)}${of(O.unit, v.minU)}${v.stop === "flag" ? ` · ${flag(v.stopFlag)}` : ""}`;
    case "time": return `${v.mode === "set" ? (c.tz[Number(v.tod)] ?? NONE) : of(O.time, v.mode)}${v.mode !== "day" && v.sleep ? ` · ${B.sleep}` : ""}`;
    case "ending": return `${c.names.ending.get(str(v.name))?.n ?? NONE} · ${of(O.endTo, v.to)}`;
    case "pause": return `${String(v.sec)}${B.secU}`;
    case "end": return "";
  }
}
export const rest = (v: Raw): number => Math.max(0, 100 - rows(v.rows).reduce((s, r) => s + (Number(r.p) || 0), 0));
/** 갈래의 이름 */
export function forkSay(b: EBlock, k: string): string {
  const F = BE.fork;
  if (b.t === "prob") return k === PROB_REST ? F.rest(rest(b.v)) : F.prob(Number(k) + 1, Number(rows(b.v.rows)[Number(k)]?.p) || 0);
  if (b.t === "choice") return str(rows(b.v.opts)[Number(k)]?.t) || F.noName;
  if (b.t === "vote" && b.v.cand !== "chars") return str((b.v.opts as unknown[])[Number(k)]) || F.noName;
  if (b.t === "puzzle") return k === "ok" ? F.pOk : F.pFail;
  return F[k as "ok"] ?? k;
}
/** 그 자리에서 멈추는 블록이면 그 까닭(안 멈추면 빈 글) */
export function waitSay(b: Pick<EBlock, "t" | "v">): string {
  const T = BE.wait;
  const at: Partial<Record<BlockKind, string>> = { choice: T.choice, vote: T.vote, puzzle: T.puzzle, battle: T.battle, pause: T.pause };
  if (at[b.t]) return at[b.t]!;
  if (b.t === "roll") return b.v.who === "presser" ? "" : T.roll;
  if (b.t === "move") return b.v.who === "split" ? T.move : "";
  return b.t !== "text" && b.t !== "rand" && (b.v.to === "picked" || (b.t !== "choice" && b.v.who === "picked")) ? T.picked : "";
}
/** 진입 설정 한 줄 요약(시안 진입 줄) */
export function sumEntry(o: { kind: string; d: Raw }, c: ListCtx): string {
  const S = BE.sum;
  const d = o.d;
  const n = rows(d.conds).length;
  const by = of(O.cntBy, d.cntBy);
  return [
    o.kind === "facility" ? S.fac : "", n ? S.conds(n, d.hide === "lock") : o.kind === "facility" ? "" : S.always,
    d.tod !== "" && c.tz.length ? (c.tz[Number(d.tod)] ?? "") : "", d.cnt === "none" ? S.inf : d.cnt === "daily" ? S.daily(by, Number(d.cntN)) : S.n(by, Number(d.cntN)),
  ].filter(Boolean).join(" · ");
}
