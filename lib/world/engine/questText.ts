/** 보상 효과의 겉(W6-② — 퀘스트의 카드 · 창) — "의술 +2" · "행동 횟수 채우기". 호감도는 빼요(그 캐릭터의 주인 · GM 쪽만 — 보상 칸 rewL이 따로 보여요 · Y100) */
import type { CharRules } from "../rules";
import { placeFxFace } from "../textTime";
import type { Effect, Kit } from "./types";
import { validEffect } from "./valid";

export function rewFx(list: readonly Effect[], kit: Kit): string[] {
  const r = kit.rules as unknown as CharRules;
  return list.flatMap((e) => {
    const got = validEffect(e, { ctx: "reward" }, { stats: r.stats, traits: r.traits, bars: r.bars });
    return got.ok && got.value.k !== "favor" ? [placeFxFace(got.value, r).text] : [];
  });
}
