/**
 * 시험 플레이의 판정 자리(W9-⑤-나 · D11-W9-5 5장) — "늘 성공 · 늘 실패 · 매번 고르기"가 엔진의 주사위에 닿는 **단 하나의 길**이에요.
 *
 * - **서버는 kit.rig를 절대 안 넣어요.** 넣으면 떨어지는 시험이 있어요(tests/unit/world-try.test.ts · tests/db/world-try.test.ts). 없으면 아래 함수들은 아무 일도 안 해요.
 * - 결과만 바꾸지 않고 그 결과가 나오는 주사위를 찾아요 — 카드의 숫자와 결과가 어긋나지 않게. 주사위로는 안 나오는 결과면 결과만 정하고 GM에게 한 줄(note).
 */
import type { Die, RollRules } from "../rollRules";
import type { Kit } from "./types";

/** 판정 한 번 — plus = 스탯 + 보너스 · need = 주사위가 이만큼 이상이면 성공 · can = 주사위로 나올 수 있는 결과 */
export type RigJudge = { who: string; label: string; dc: number; die: Die; plus: number; need: number; can: { ok: boolean; fail: boolean } };
/** 확률 · 무작위 · 뽑기 · 탐색 · 추적자 — p = 나올 몫(%) */
export type RigPick = { k: "prob" | "rand" | "draw" | "hunt"; head: string; opts: { t: string; p: number }[] };
export type Rig = {
  /** 이 판정을 어떻게 할까 — roll = 굴린 그대로 */
  judge: (x: RigJudge) => "roll" | "ok" | "fail";
  /** 몇 번째로 할까 — null = 굴린 그대로 */
  pick: (x: RigPick) => number | null;
};

const sum = (d: readonly number[]) => d.reduce((a, x) => a + x, 0);
/** 그 합이 되는 주사위 한 벌(고르게) */
function split(total: number, die: Die): number[] {
  const out = Array.from({ length: die.n }, () => 1);
  for (let left = total - die.n, i = 0; left > 0; i = (i + 1) % die.n) {
    const add = Math.min(left, die.m - out[i]!, Math.max(1, Math.ceil(left / die.n)));
    out[i]! += add;
    left -= add;
  }
  return out;
}
/**
 * 판정의 주사위를 시험의 뜻대로. crit = 대성공 · 대실패를 보는 판정이면 그 규칙(범위가 성공수치보다 먼저예요)
 * 답: 주사위 · forced = 주사위로는 안 나와서 결과만 정함
 */
export function rigRoll(kit: Kit, x: { who: string; label: string; dc: number; die: Die; plus: number; crit: RollRules | null }, dice: number[]): { dice: number[]; forced: "ok" | "fail" | null } {
  if (!kit.rig) return { dice, forced: null };
  const good = (s: number) => (x.crit?.critOn ? s >= x.crit.critHi || (s > x.crit.fumLo && s + x.plus >= x.dc) : s + x.plus >= x.dc);
  const all = Array.from({ length: x.die.n * x.die.m - x.die.n + 1 }, (_, i) => x.die.n + i);
  const [ok, fail] = [all.filter(good), all.filter((s) => !good(s))];
  const want = kit.rig.judge({ who: x.who, label: x.label, dc: x.dc, die: x.die, plus: x.plus, need: ok[0] ?? x.dc - x.plus, can: { ok: ok.length > 0, fail: fail.length > 0 } });
  if (want === "roll" || good(sum(dice)) === (want === "ok")) return { dice, forced: null };
  const list = want === "ok" ? ok : fail;
  return list.length ? { dice: split(list[kit.roll(1, list.length) - 1]!, x.die), forced: null } : { dice, forced: want };
}
/** 몫이 있는 줄 가운데 하나 — r = 1 ~ 합까지 굴린 값(고르면 그 줄이 나오는 값으로 바꿔요) */
export function rigPick(kit: Kit, k: RigPick["k"], head: string, rows: readonly { t: string; w: number }[], r: number): number {
  const all = rows.reduce((a, x) => a + x.w, 0);
  const open = rows.flatMap((x, i) => (x.w > 0 ? [i] : []));
  if (!kit.rig || open.length < 2) return r;
  const n = kit.rig.pick({ k, head, opts: open.map((i) => ({ t: rows[i]!.t, p: Math.round((rows[i]!.w * 1000) / all) / 10 })) });
  const at = n === null ? undefined : open[n];
  return at === undefined ? r : rows.slice(0, at).reduce((a, x) => a + x.w, 0) + Math.min(1, rows[at]!.w);
}
