/** 목록 관리의 오른쪽 미리보기(시안 11-3 `preview`) — 그 항목이 참여자에게 어떻게 보일지. 화면만 써요(저장 · 검사와 상관없음) */
import type { ListKind, RarColor } from "../keys";
import type { Amt } from "../engine/types";
import { dmgText } from "../textBattle";
import { LT } from "../textList";
import { ACT_NAME } from "../textTime";
import { effectSay, optOf, spanOf, titleOf } from "./sum";
import { at, type ListCtx, type Raw } from "./spec";

export type Preview = { where: string; t: string; chips: { t: string; c?: RarColor }[]; pic: string | null; d: string; kv: [string, string][]; say: { who: string; text: string } | null };
const P = LT.pv;
const str = (x: unknown) => (typeof x === "string" ? x : "");
const rows = (x: unknown): Raw[] => (Array.isArray(x) ? (x as Raw[]) : []);

export function previewOf(kind: ListKind, n: string, d: Raw, c: ListCtx): Preview {
  const effs = (x: unknown) => (Array.isArray(x) ? x.map((e) => effectSay(e, c, kind === "coop_skill")).join(" / ") : "") || LT.eff.none;
  const itemN = (id: unknown) => {
    const s = str(id);
    return s.startsWith("cat:") ? LT.catAll(c.lists.cats.find((x) => x.id === s.slice(4))?.n ?? LT.lost) : (c.names.item.get(s)?.n ?? LT.lost);
  };
  const amt = (k: string) => {
    const a = at(d, k) as Partial<Amt> | undefined;
    return a && typeof a === "object" ? dmgText({ n: Number(a.n) || 0, m: Number(a.m) || 0, add: Number(a.add) || 0 }) : P.dash;
  };
  const out: Preview = { where: P.where[kind] ?? "", t: titleOf(kind, n, d, c), chips: [], pic: typeof d.pic === "string" ? d.pic : null, d: str(d.d), kv: [], say: null };
  const kv = (k: string, v: string) => void out.kv.push([k, v]);
  const sys = (text: unknown) => (out.say = { who: P.sys, text: str(text) || P.noSay });
  switch (kind) {
    case "item": {
      const m = c.method(d.cat);
      const rar = c.lists.rars.find((x) => x.id === d.rar);
      out.chips.push({ t: c.lists.cats.find((x) => x.id === d.cat)?.n ?? LT.lost }, ...(rar ? [{ t: rar.n, c: rar.c }] : []));
      if (["use", "equip", "learn"].includes(m)) {
        const g = Array.isArray(d.effG) ? (d.effG as unknown[]) : null;
        if (g) g.forEach((e, i) => kv(P.eff1(c.grades[i] ?? String(i + 1)), effs(e)));
        else kv(P.eff, effs(d.eff));
      }
      if (m === "gun") {
        kv(P.am, rows(at(d, "gun.am")).map(itemN).join(" · ") || P.none);
        kv(P.hit, amt("gun.hit"));
      }
      if (m === "ammo") kv(P.dmg, amt("ammo.dmg"));
      if (m === "equip") kv(P.slot, `${c.rules.eq.find((x) => x.id === d.slot)?.n ?? P.dash}${d.left ? ` · ${P.left(d.left, optOf(kind, "unit", d.unit))}` : ""}`);
      if (d.stack) kv(P.stack, P.upTo(d.stack));
      kv(P.price, d.noSell === true || m === "key" ? P.noSell : P.trade(d.buy === null || d.buy === undefined ? P.dash : String(d.buy), d.sell === null || d.sell === undefined ? P.dash : String(d.sell), c.lists.coin));
      if (m === "use" || m === "equip") out.say = { who: P.me, text: str(d.say) || P.noSay };
      break;
    }
    case "skill":
    case "coop_skill": {
      const who = c.chars.find((x) => x.id === d.owner)?.n;
      if (kind === "skill" && who) out.chips.push({ t: who });
      if (kind === "coop_skill") out.chips.push({ t: P.bondOf(optOf(kind, "ppl", d.ppl), d.bond ?? 0) });
      kv(P.eff, effs(d.eff));
      if (rows(d.eff).length && rows(d.eff).every((e) => e?.dur === "always")) break; // 늘 붙어 있는 스킬은 횟수 · 비용이 없어요
      kv(P.cnt, optOf(kind, "cnt", d.cnt).replace("N", String(d.cntN ?? 1)));
      const pay = d.cost === "bar" ? (c.rules.bars[d.costB as "hp"]?.n ?? "") : d.cost === "item" ? itemN(d.costI) : d.cost === "act" ? (ACT_NAME[d.costA as keyof typeof ACT_NAME] ?? "") : "";
      kv(P.cost, d.cost === "none" || !d.cost ? P.none : `${pay} ${String(d.costN ?? "")}`);
      break;
    }
    case "ailment":
      out.chips.push({ t: `[${str(d.mark) || "?"}] ${n}` });
      kv(optOf(kind, "tick", d.tick).replace("N", String(d.tickN ?? "")) || P.tick, effs(d.eff));
      kv(P.dur, `${spanOf(kind, d)}${d.auto ? ` · ${P.auto(d.auto)}` : ""}`);
      kv(P.cure, [...rows(d.cureI).map((x) => itemN(x.i)), str(d.cureA)].filter(Boolean).join(" · ") || P.none);
      break;
    case "threshold": {
      const bar = c.rules.bars[d.bar as "hp"]?.n ?? "?";
      out.t = `${bar} ${String(d.at ?? "?")} ${d.dir === "up" ? "↑" : "↓"}`;
      kv(P.when, P.at(bar, d.at ?? "?", d.dir === "up"));
      if (rows(d.eff).length) kv(P.eff, effs(d.eff));
      sys(d.t);
      break;
    }
    case "madness":
      kv(P.eff, effs(d.eff));
      kv(P.dur, spanOf(kind, d));
      sys(d.t);
      break;
    case "gauge":
      kv(P.start, String(d.start ?? ""));
      kv(P.less, `${optOf(kind, "when", d.when).replace("N", String(d.hours ?? ""))} −${String(d.amt ?? "")}`);
      kv(P.zero, effs(d.zeroE));
      kv(P.fill, rows(d.fill).map((x) => `${itemN(x.i)} +${String(x.v ?? "")}`).join(", ") || P.none);
      break;
    default:
  }
  return out;
}
/** 목록 설정(분류 · 희귀도 / 뽑는 때)의 미리보기 */
export function previewCfg(kind: "item" | "madness", c: ListCtx): Preview {
  const base: Preview = { where: LT.cfg[kind], t: LT.cfg[kind], chips: [], pic: null, d: "", kv: [], say: null };
  if (kind === "madness") {
    const m = c.lists.madness;
    return { ...base, kv: [[P.madWhen, (LT.cfg.whens.find(([k]) => k === m.when)?.[1] ?? "").replace("N", String(m.n))]] };
  }
  const n = (cat: string) => [...c.names.item.values()].filter((x) => x.cat === cat).length;
  return { ...base, chips: c.lists.rars.map((r) => ({ t: `${r.n} ${r.w}`, c: r.c })), kv: c.lists.cats.map((x) => [x.n || LT.why.empty, `${LT.method[x.m][0]} · ${LT.ea(n(x.id))}`]) };
}
