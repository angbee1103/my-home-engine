import "server-only";
import { NOT_FOUND, defineDoor, invalid } from "@/lib/server/door";
import { isIdLike } from "@/lib/server/ids";
import { askSpar } from "../../engine/sparAsk";
import { readSparAsk, type SparAskIn } from "../../spars";
import type { RunDone } from "../../types";
import { isFail, onceDoor } from "../common";
import { failOf, whoOf, withBoard } from "./run";

/**
 * 대련 신청(W8-③-나 · D11-W8-3 1-3 · Y181 · Y9-spar · Y185) — 대화창 + 메뉴 › 대련 신청. 수락 · 거절 · 취소 · 행동 · 항복은 기다리는 블록에 답하는 문(w_answer)으로.
 *
 * - char = 말하는 내 캐릭터 · to = 이 방의 다른 사람 캐릭터. GM으로는 못 해요(GM도 자기 캐릭터로만).
 * - 세계 설정(실제 상태 · 걸기 · 하루 횟수 · 행동 횟수) · 가진 물건과 돈은 서버가 DB의 것으로 봐요.
 */
export const w_spar = defineDoor<{ room: unknown; char: string; to: string; x: SparAskIn; key: unknown }, RunDone>({
  name: "w_spar",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const x = readSparAsk(args[3]);
    if (!isIdLike(args[1]) || !isIdLike(args[2]) || args[1] === args[2]) return { ok: false, fail: invalid("to") };
    return x ? { ok: true, value: { room: args[0], char: args[1] as string, to: args[2] as string, x, key: args[4] } } : { ok: false, fail: invalid("spar") };
  },
  run: (ctx, input) =>
    onceDoor<RunDone>(ctx, "w_spar", input.key, () =>
      withBoard(ctx, input.room, null, (r) => whoOf(ctx, r, input.char, "entry.press"), (x, who) => {
        if (!who || isFail(who) || who.as !== "char") return NOT_FOUND;
        const got = askSpar(x.b, x.l.w.kit, who.id, input.to, input.x);
        return got.ok ? { settled: false, run: x.b.run?.id ?? null } : failOf(got.why);
      }),
    { keep: false }),
});
