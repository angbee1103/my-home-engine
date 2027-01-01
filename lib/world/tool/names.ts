/** GM 도구 화면의 이름들(W9-⑤) — 바탕(ToolBase)에서 "무엇"의 이름과 미리 알려 줄 것을 지어요. 서버의 기록은 doors/tool.ts가 같은 꼴로 */
import { bondStageAt } from "../bonds";
import { stageAt } from "../engine/mpc";
import { BAR } from "../limits";
import { TL } from "../textTool";
import { sayMany, sayPut } from "./say";
import { undoable, type Named, type ToolBase, type ToolMany, type ToolPut, type ToolVal } from "./form";

const nameIn = (l: readonly Named[], id: string): string => l.find((x) => x.id === id)?.n ?? "";
/** 누구의 · 어느 방의(세계의 것이면 빈 글) */
export const ownerOf = (b: ToolBase, at: string): string => nameIn(b.chars, at) || nameIn(b.rooms, at);
export function thingOf(b: ToolBase, p: Pick<ToolPut, "k" | "x" | "was" | "to">): string {
  switch (p.k) {
    case "bar": return b.bars.find((x) => x.k === p.x)?.n ?? "";
    case "gauge": return nameIn(b.gauges, p.x);
    case "ail": return nameIn(b.ails, p.x);
    case "mad": return nameIn(b.mads, p.x);
    case "stat": return nameIn(b.stats, p.x);
    case "trait": return nameIn(b.traits, p.x);
    case "coin": return b.coin;
    case "item": return nameIn(b.items, p.x);
    case "act": return b.acts.find((x) => x.k === p.x)?.n ?? "";
    case "favor": return nameIn(b.mpcs, p.x);
    case "bond": return nameIn(b.chars, p.x);
    case "quest": return nameIn(b.quests ?? [], p.x);
    case "petk": return nameIn(b.pets ?? [], String(p.to || p.was));
    case "flag": return nameIn(b.flags, p.x);
    case "cnt": return nameIn(b.entries, p.x.split(":")[1] ?? "");
    default: return "";
  }
}
export const textOf = (b: ToolBase, p: Pick<ToolPut, "k" | "x" | "was" | "to">): string => sayPut(p, thingOf(b, p), p.k === "tz" ? (v) => b.tz[Number(v)] ?? "" : undefined);
/** 값 하나의 글("그사이 54 → 40"에) */
export const valText = (b: ToolBase, k: ToolPut["k"], v: ToolVal): string => (typeof v === "boolean" ? (v ? TL.say.on : TL.say.off) : k === "quest" ? (TL.qst[String(v)] ?? "") : k === "tz" ? (b.tz[Number(v)] ?? "") : k === "petk" ? nameIn(b.pets ?? [], String(v)) || TL.petPick : typeof v === "number" ? v.toLocaleString("ko-KR") : v);
export const manyText = (b: ToolBase, m: Pick<ToolMany, "what" | "x" | "n">): string => sayMany(m, m.what === "item" ? nameIn(b.items, m.x) : m.what === "coin" ? b.coin : m.what === "bar" ? (b.bars.find((x) => x.k === m.x)?.n ?? "") : m.x ? (b.acts.find((a) => a.k === m.x)?.n ?? "") : "");

/** 적용하면 같이 일어나는 일 — 적용 전에 알려 줘요 */
export function bigOf(b: ToolBase, p: Pick<ToolPut, "k" | "at" | "x" | "was" | "to">): string {
  const B = TL.big;
  const n = Number(p.to);
  if (p.k === "bar") {
    const d = b.bars.find((x) => x.k === p.x);
    const end = p.x === "pol" ? BAR.max : BAR.min;
    if (!d || n !== end) return "";
    if (p.x === "hp") return d.end === "mut" ? B.mut(d.n) : B.die;
    return d.end === "mut" ? B.mut(d.n) : d.end === "death" ? B.dieAt(d.n) : "";
  }
  if (p.k === "favor") {
    const st = b.mpcs.find((m) => m.id === p.x)?.st ?? [];
    const list = st.map((s, i) => ({ id: String(i), ...s }));
    const at = (v: ToolVal) => list[stageAt({ stages: list }, Number(v))]?.n ?? "";
    return at(p.was) === at(p.to) ? "" : B.favor(at(p.was), at(p.to));
  }
  if (p.k === "bond") {
    const st = b.bond?.st ?? [];
    const at = (v: ToolVal) => st[bondStageAt(st, Number(v))]?.n ?? "";
    return at(p.was) === at(p.to) ? "" : B.bond(at(p.was), at(p.to));
  }
  if (p.k === "quest") return p.to === "done" ? B.done : p.was === "done" && p.to !== "none" ? B.undone : p.to === "none" ? B.none : p.to === "got" ? B.got : "";
  if (p.k === "day") return n > Number(p.was) ? B.up(n) : B.down;
  return p.k === "flag" ? B.flag : "";
}
export { undoable };
