/** 일어나는 일 블록이 대화에 내는 글의 조각(W4-②) — 효과 이름 · 걸린 효과 한 줄. 효과 이름의 원본은 lib/world/textEffect.ts */
import { BT } from "../textBag";
import { signed, ACT_NAME, EFFECT_NAME, BLOCK_NAME } from "../textEffect";
import { isEffect, pickOf, unitOf, type BlockKey, type EffectKey } from "./effects";
import type { FxRow, Kit } from "./types";

/** 효과 이름 — 상태 셋의 이름은 세계 설정을 따라요 */
export function effectNameOf(k: unknown, kit: Pick<Kit, "rules">): string {
  if (!isEffect(k)) return "";
  return EFFECT_NAME[k].replace(/\{(hp|pol|men)\}/, (_, b: "hp" | "pol" | "men") => kit.rules.bars[b].n).replace(" ±", "");
}

const H = 3_600_000;
/** 이 수까지는 하나하나의 값도 적어요(더 많으면 더한 값만) */
const EACH = 6;
/** 걸린 효과 한 줄 — "힘 +2 · 3턴 동안" · "행동 못 함 (아이템 쓰기) · 2턴 동안" */
export function fxLine(f: Pick<FxRow, "k" | "pick" | "amt" | "unit" | "ends" | "left" | "until" | "uses">, kit: Pick<Kit, "rules" | "now">, /** 여러 번 쓴 것을 더한 줄이면 하나하나의 값 */ each: readonly number[] = []): string {
  const k = f.k as EffectKey;
  const kind = pickOf(k);
  const base = effectNameOf(k, kit);
  const of = kind === "stat" ? kit.rules.stats.find((s) => s.id === f.pick)?.n : kind === "trait" ? kit.rules.traits.find((s) => s.id === f.pick)?.n : kind === "act" ? ACT_NAME[f.pick as keyof typeof ACT_NAME] : undefined;
  const head = kind === "block" ? `${base} (${BLOCK_NAME[f.pick as BlockKey] ?? f.pick})` : k === "stat" || k === "trait" ? (of ?? base) : of ? `${of} ${base.replace("스탯 ", "")}` : base;
  const amt = unitOf(k) === "x" ? "" : ` ${signed(f.amt, f.unit)}${each.length > 1 && each.length <= EACH ? ` (${each.map((n) => signed(n, f.unit)).join(", ")})` : ""}`;
  const end =
    f.ends === "turn" && f.left !== null ? `${f.left}턴 동안`
    : f.ends === "time" && f.until !== null ? `${Math.max(1, Math.round((f.until - kit.now) / H))}시간 동안`
    : f.ends === "next" ? BT.nextN(f.uses ?? 1)
    : f.ends === "move" ? "장소 옮기기 전까지"
    : f.ends === "story" ? "다음 일차까지"
    : "";
  return `${head}${amt}${end ? ` · ${end}` : ""}`;
}
