import "server-only";
import { defineDoor, invalid } from "@/lib/server/door";
import { isIdLike } from "@/lib/server/ids";
import { bondHeal, bondLines } from "../../engine/bond";
import { heal } from "../../engine/heal";
import { turnOver } from "../../engine/lively";
import { emit } from "../../engine/run";
import { stunned } from "../../engine/sheet";
import { BARS, type BarKey } from "../../keys";
import { HEAL } from "../../limits";
import { RT } from "../../textRun";
import type { MakeDone } from "../../types";
import { fightingAnywhere, fightingNow } from "../battle";
import { stop } from "../common";
import { sysDoor, type In } from "./sysDoor";

/**
 * 전투 밖 회복(+ 메뉴의 〈회복〉 창 — W8-① · 기획서 8장 · D11-W8-1). what = 무엇을(hp · pol · men) · to = 누구를(이 방의 살아 있는 캐릭터 · 나도) · lv = 단계(0부터).
 * 셈은 전투의 회복과 같은 함수(engine/heal.ts) — 스탯 · 주사위는 서버가 정해요. 횟수는 행동 횟수의 "회복"(세계 설정 · 0 = 무제한 · 회복하는 사람의 것). 싸우는 중이거나 싸우는 사람에게는 행동 줄로만
 */
export const w_heal = defineDoor<In & { what: BarKey; to: string; lv: number }, MakeDone>({
  name: "w_heal",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const [room, char, what, to, lv, key] = args;
    const ok = (BARS as readonly unknown[]).includes(what) && isIdLike(to) && typeof lv === "number" && Number.isInteger(lv) && lv >= 0 && lv < HEAL.dice.max;
    return ok ? { ok: true, value: { room, char, what: what as BarKey, to: to as string, lv: lv as number, key } } : { ok: false, fail: invalid("heal") };
  },
  run: (ctx, input) =>
    sysDoor(ctx, "w_heal", "heal", input, [], async ({ x, me, s }) => {
      const kit = x.l.w.kit;
      if (stunned(s, "all", kit)) {
        x.b.sheets.set(me, turnOver(s, kit));
        return { res: { win: false, text: RT.stuck } };
      }
      if (!x.b.chars.some((c) => c.id === input.to && c.alive && c.owner !== null)) return stop("target_gone");
      // 싸우는 사람에게는 행동 줄로만 — 다른 방에서 싸우는 중이어도(이 방에도 같이 든 캐릭터 · D11-review-8 3장 ① · Y186)
      if (fightingNow(x.b, [input.to]) || (await fightingAnywhere(ctx.tx, x.r.w.id, [input.to]))) return stop("in_battle");
      const got = heal(x.b.sheets, me, input.to, input.what, input.lv, kit);
      if (!got.ok) return stop(got.why);
      x.b.sheets.set(input.to, got.to);
      if (input.to !== me) x.b.sheets.set(me, got.me);
      emit(x.b, kit, { room: x.b.room, kind: "sys", scope: "room", to: [], by: null, name: "", text: got.text });
      // 남을 실제로 낫게 했으면 유대(W8-①-나 — 단계가 오르거나 협동 스킬이 열릴 때만 한 줄)
      for (const t of bondLines(bondHeal(x.b.sheets, kit, me, got.changes), (id) => x.b.sheets.get(id)?.name ?? "", kit)) emit(x.b, kit, { room: x.b.room, kind: "sys", scope: "room", to: [], by: null, name: "", text: t });
      return { res: { win: true, text: got.text } };
    }),
});
