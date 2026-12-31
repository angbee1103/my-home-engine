/** 플래그를 켜고 끄는 자리 · 보는 자리(W9-④) — 서버의 "쓰는 곳"과 화면(저장 안 한 고침까지)이 같은 셈을 써요 */
import type { Raw } from "../lists/spec";
import type { EntryOpen, FlagUse, FlagUses } from "./form";

/** 내용 묶음 안에서 그 플래그가 켜고 끄는 자리와 보는 자리 — 한 묶음이 둘 다일 수 있어요 */
export function flagSpots(data: unknown, id: string): { on: boolean; see: boolean } {
  const out = { on: false, see: false };
  const go = (x: unknown, key: string, up: Raw | null, over: Raw | null): void => {
    if (x === id) {
      const by = (key === "pick" && up?.k === "flag_on") || (key === "name" && over?.t === "flag");
      if (by) out.on = true;
      else out.see = true;
    } else if (Array.isArray(x)) x.forEach((v) => go(v, key, up, over));
    else if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) go(v, k, x as Raw, k === "v" ? (x as Raw) : up && key === "v" ? up : null);
  };
  go(data, "", null, null);
  return out;
}
/** 저장된 쓰는 곳에서 진입의 것을 화면의 모습(고치는 중까지)으로 바꿔요 — 아직 안 받은 진입은 서버의 것 그대로 */
export function flagUsesNow(id: string, got: FlagUses | null, list: readonly EntryOpen[]): FlagUses {
  const known = new Set(list.filter((e) => !e.lazy).map((e) => e.id));
  const mine = list.filter((e) => known.has(e.id)).flatMap((e): FlagUse[] => {
    const s = flagSpots({ d: e.d, blocks: e.blocks }, id);
    const one = { at: "entry" as const, id: e.id, n: e.n };
    return [...(s.on ? [{ ...one, on: true }] : []), ...(s.see ? [{ ...one, on: false }] : [])];
  });
  const all = new Set(list.map((e) => e.id));
  return { refs: [...(got?.refs ?? []).filter((u) => u.at !== "entry" || (all.has(u.id) && !known.has(u.id))), ...mine], run: got?.run ?? 0, now: got?.now ?? 0 };
}
