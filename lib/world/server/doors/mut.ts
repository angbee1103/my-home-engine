import "server-only";
import { NOT_FOUND, defineDoor, invalid } from "@/lib/server/door";
import { isIdLike } from "@/lib/server/ids";
import { askMut } from "../../engine/mutBattle";
import { ROOM_LIMITS } from "../../limits";
import type { RunDone } from "../../types";
import { isFail, onceDoor, stop } from "../common";
import { whoOf, withBoard } from "./run";

/**
 * 변이 전투 열기(W8-②-나 · D11-W8-2 2장 ② · Y171 · Y172) — 대화창 + 메뉴 › 변이 전투.
 *
 * - char = 말하는 내 캐릭터(그 방에 든 살아 있는 **변이한** 내 캐릭터) → 상대마다 수락을 기다려요. 수락 · 거절 · 신청 취소는 기다리는 블록에 답하는 문(w_answer)으로.
 * - char를 비우면 GM 쪽 — who = 싸울 변이 캐릭터 · 수락 없이 바로 시작해요.
 * - 상대(to)는 그 방의 살아 있는, 다른 방에 안 묶인 캐릭터만. 변이했는지 · 유예가 남았는지는 서버가 DB의 것으로 봐요.
 */
export const w_mut_fight = defineDoor<{ room: unknown; char: string | null; who: string | null; to: string[]; key: unknown }, RunDone>({
  name: "w_mut_fight",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const [char, who] = [args[1] ?? null, args[2] ?? null];
    const to = args[3];
    const good = (x: unknown): x is string | null => x === null || isIdLike(x);
    if (!good(char) || !good(who) || (char === null) === (who === null)) return { ok: false, fail: invalid("who") };
    if (!Array.isArray(to) || !to.length || to.length > ROOM_LIMITS.chars || !to.every(isIdLike) || new Set(to).size !== to.length) return { ok: false, fail: invalid("to") };
    return { ok: true, value: { room: args[0], char, who, to: to as string[], key: args[4] } };
  },
  run: (ctx, input) =>
    onceDoor<RunDone>(ctx, "w_mut_fight", input.key, () =>
      withBoard(ctx, input.room, null, (r) => whoOf(ctx, r, input.char, "entry.press"), (x, who) => {
        if (!who || isFail(who)) return NOT_FOUND;
        const got = askMut(x.b, x.l.w.kit, who.as === "char" ? who.id : input.who!, input.to, who.as === "gm");
        return got.ok ? { settled: false, run: x.b.run?.id ?? null } : stop(got.why);
      }),
    { keep: false }),
});
