/** 목록 한 줄의 작은 글 — 화면과 서버가 같은 함수 */
import type { Effect } from "../engine/types";
import { effectText } from "../engine/skillText";
import { validEffect } from "../engine/valid";
import type { ListKind } from "../keys";
import { LT } from "../textList";
import { fieldsOfKind } from "./check";
import { sumMore } from "./more";
import type { Field, ListCtx, Raw } from "./spec";

export const effectSay = (e: unknown, c: ListCtx, coop = false): string => {
  const x = e as Effect;
  try {
    const n = (k: ListKind) => (id: string) => (id || k !== "ailment" ? (c.names[k].get(id)?.n ?? LT.lost) : LT.eff.anyAil);
    const base = effectText(x, c.rules, n("gauge"), n("ailment"), coop);
    const of = x.k === "flag_on" ? c.flags.find((f) => f.id === x.pick)?.n : x.k === "place_open" ? c.places.find((f) => f.id === x.pick)?.n : x.k === "learn_recipe" ? n("recipe")(x.pick) : x.k === "pet_get" ? n("pet")(x.pick) : x.k === "favor" ? n("mpc")(x.pick) : "";
    return of ? `${of} · ${base}` : base;
  } catch {
    return LT.eff.bad;
  }
};
export const optOf = (k: ListKind, key: string, v: unknown): string => {
  const f = fieldsOfKind(k).find((x) => x.f.t === "seg" && x.f.k === key)?.f as Extract<Field, { t: "seg" }> | undefined;
  return f?.opts.find(([x]) => x === v)?.[1] ?? "";
};
export const spanOf = (k: ListKind, d: Raw): string => optOf(k, "dur", d.dur).replace("N", String(d.durN ?? ""));
const effs = (x: unknown, c: ListCtx, coop?: boolean) => (Array.isArray(x) ? x.map((e) => effectSay(e, c, coop)).join(" + ") : "");

export function sumOf(kind: ListKind, d: Raw, c: ListCtx): string {
  const parts = ((): string[] => {
    switch (kind) {
      case "item": return [c.lists.cats.find((x) => x.id === d.cat)?.n ?? "", c.lists.rars.find((x) => x.id === d.rar)?.n ?? "", Array.isArray(d.effG) ? LT.byG : effs(d.eff, c)];
      case "skill": return [c.chars.find((x) => x.id === d.owner)?.n ?? "", effs(d.eff, c)];
      case "coop_skill": return [optOf(kind, "ppl", d.ppl), `${LT.f.bond} ${String(d.bond ?? 0)}`, effs(d.eff, c, true)];
      case "ailment": return [String(d.mark ?? ""), spanOf(kind, d), effs(d.eff, c)];
      case "madness": return [spanOf(kind, d), String(d.t ?? "")];
      case "threshold": return [effs(d.eff, c)];
      case "gauge": return [optOf(kind, "when", d.when).replace("N", String(d.hours ?? "")), `−${String(d.amt ?? "")}`];
      default: return sumMore(kind, d, c);
    }
  })();
  return parts.filter(Boolean).join(" · ");
}
/** 화면에 보이는 이름 — 도달 문구는 내용에서 */
export function titleOf(kind: ListKind, n: string, d: Raw, c: ListCtx): string {
  if (kind !== "threshold") return n;
  const bar = c.rules.bars[d.bar as "hp"]?.n ?? "?";
  return `${bar} ${String(d.at ?? "?")} ${d.dir === "up" ? "↑" : "↓"} ${String(d.t ?? "")}`.trim();
}
export const fxFits = (e: unknown, f: Extract<Field, { t: "eff" }>, d: Raw, c: ListCtx, id: string) => validEffect(e, { ctx: f.ctx(d, c), when: f.when?.(d), self: id, save: true }, c.fx);
