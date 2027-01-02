import "server-only";
import { defineDoor } from "@/lib/server/door";
import { actLeft, actMax } from "../../engine/acts";
import { DEX, GROWTH, RULE_LIMITS } from "../../limits";
import type { GrowthView } from "../../types";
import { done, iso, isFail, type Raw } from "../common";
import { learnOf } from "../dex";
import { seat } from "./sysDoor";

/**
 * 성장창(W7-③ · 기획서 10장 "성장" · 시안 World-Sys `sxTrainV` · 확정 2026-11-24 · D11-W7-3 4장) — 보기만 해요. 훈련은 진입으로, 교육은 MPC에게서.
 *
 * - 보는 사람 = 그 캐릭터의 주인 · GM 쪽(남은 횟수가 있어서 — P5). 그 밖에는 없는 캐릭터와 같은 답(Y131).
 * - 배울 곳(W10-①-가 · 확정 2027-01-02 · 28 문서 8-7) = 그 캐릭터가 **본 것만**: 훈련은 그 장소에서 버튼이 보였을 때(잠긴 것도), 교육은 그 MPC의 교육 칸을 열었을 때. 마지막으로 본 내용 그대로예요.
 */
export const w_growth = defineDoor<{ char: unknown; room: unknown }, GrowthView>({
  name: "w_growth",
  mode: "read",
  open: "signed_in",
  // 훈련 기록 · 진입 · 장소는 아무도 직접 못 읽는 표라 서버 그대로 읽고, 그 캐릭터에게 보이는 것만 골라 줘요(Y131)
  reads: "server",
  input: (args) => ({ ok: true, value: { char: args[0], room: args[1] ?? null } }),
  run: async (ctx, { char, room }) => {
    const { tx } = ctx;
    const x = await seat(ctx, char, room, "growth");
    if (isFail(x)) return x;
    const kit = x.w.kit;
    const max = actMax(x.s, kit, "train");
    const log = (await tx`select at, day, kind, name, res, cost from app.w_growth_log where character_id = ${x.id} order by at desc, id desc limit ${GROWTH.log}`) as unknown as Raw[];
    // 배울 곳(W10-①-가 · 확정 2027-01-02) — 이 캐릭터가 그 자리에서 본 것만(w_learn_seen이 적어 둔 마지막 모습). 가 본 적 없는 곳의 훈련은 있다는 것도 안 줘요(Y131)
    const seen = (await tx`select kind, ref_id, place, data, at from app.w_dex where character_id = ${x.id} and kind in ('train', 'edu') order by kind desc, place, data ->> 'n', ref_id limit ${DEX.learn}`) as unknown as Raw[];
    return done({
      char: { id: x.id, name: x.name }, acts: max !== null ? { left: actLeft(x.s, kit, "train") ?? 0, max } : null,
      stats: x.w.rules.stats.map((t) => ({ n: t.n, v: x.s.stats[t.id] ?? RULE_LIMITS.stat.min })), traits: x.w.rules.traits.map((t) => ({ n: t.n, v: x.s.traits[t.id] ?? RULE_LIMITS.trait.min })),
      max: { stat: RULE_LIMITS.stat.max, trait: RULE_LIMITS.trait.max }, learn: seen.map((r) => learnOf(r)),
      log: log.map((r) => ({ at: iso(r.at), day: Number(r.day), k: r.kind as "train" | "edu", n: r.name as string, res: r.res as string, cost: r.cost as string })),
    });
  },
});
