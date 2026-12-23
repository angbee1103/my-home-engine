import "server-only";
import { randomInt } from "node:crypto";
import { FORBIDDEN, defineDoor, invalid } from "@/lib/server/door";
import { isIdLike, newId } from "@/lib/server/ids";
import { worldCan } from "../../can";
import { diceLine, readAsk, rollDice, type DiceAsk } from "../../dice";
import type { GmLogWhat } from "../../keys";
import { MSG_MAX } from "../../limits";
import { bodyText } from "../../text-clean";
import type { MsgSent } from "../../types";
import type { Tx } from "@/lib/server/db";
import { done, isFail, onceDoor, refuse, stop } from "../common";
import { lockLine } from "../lineLock";
import { addLine, changeLine } from "../lines";
import { dropMsgMedia } from "../msgPics";
import { noteLine, recountRoom } from "../roomNotes";
import { lockRoom } from "../rooms";
import { maySpeak, readAs, speak } from "../speak";

/**
 * 있는 줄을 바꾸는 문 · 주사위의 문(W2-③ · D6a 6-3 · 10-3). 못 보는 줄은 모두 같은 "없음"이에요(lineLock.ts).
 * 답에는 글도 주사위 값도 안 실어요 — 번호표에 답이 이틀 남아서, 지운 글이 거기에 남지 않게(N9). 화면은 실시간이나 다시 받기로 봐요.
 */
type Done = { done: true };

/** 고치기 — 내 캐릭터의 대화 줄만 · MSG_EDIT_H 안(GM 쪽의 자기 캐릭터 글은 제한 없음) · 옛 글은 안 남겨요 */
export const w_msg_edit = defineDoor<{ msg: unknown; text: string; key: unknown }, Done>({
  name: "w_msg_edit",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const text = bodyText(args[1], MSG_MAX);
    return text === null ? { ok: false, fail: invalid("text") } : { ok: true, value: { msg: args[0], text, key: args[2] } };
  },
  run: async (ctx, { msg, text, key }) =>
    onceDoor<Done>(ctx, "w_msg_edit", key, async () => {
      const x = await lockLine(ctx, msg);
      if (isFail(x)) return x;
      const can = worldCan(ctx.viewer, "msg.edit", x.t);
      if (can.result !== "ok") return refuse(can);
      if (!text.trim() && !x.l.media.length) return invalid("text"); // 사진이 있는 줄은 글을 비워도 돼요
      if (text !== x.l.text) await changeLine(ctx.tx, x.r.id, x.l.id, ctx.now, { t: "edit", text });
      return done({ done: true });
    }),
});

/** 손댄 기록 한 줄(W9-⑤가 다른 일도 이 길로) — 지운 글의 내용은 안 적어요 */
async function gmLog(tx: Tx, world: string, actor: string, at: Date, what: GmLogWhat, data: Record<string, unknown>): Promise<void> {
  await tx`insert into app.w_gm_log (id, world_id, at, actor_id, what, data) values (${newId()}, ${world}, ${at}::timestamptz, ${actor}, ${what}, ${tx.json(data as never)})`;
}

/** 지우기 — 내 대화 줄(언제든) / GM 쪽은 남의 줄 · 지문 · 주사위도(손댄 기록에 남음). 글 · 사진 · 카드는 서버에서도 비워요. 되돌리기 없음 */
export const w_msg_delete = defineDoor<{ msg: unknown; key: unknown }, Done>({
  name: "w_msg_delete",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { msg: args[0], key: args[1] } }),
  run: async (ctx, { msg, key }) =>
    onceDoor<Done>(ctx, "w_msg_delete", key, async () => {
      const x = await lockLine(ctx, msg);
      if (isFail(x)) return x;
      const can = worldCan(ctx.viewer, "msg.delete", x.t);
      if (can.result !== "ok") return refuse(can);
      const mine = x.t.own && x.l.kind === "chat";
      await changeLine(ctx.tx, x.r.id, x.l.id, ctx.now, { t: "delete", by: mine ? "self" : "gm" });
      // 승인을 기다리던 부탁의 카드를 지우면 부탁도 없던 일로(답할 카드가 없는데 자리만 차지하지 않게 · W7-②)
      if (x.l.kind === "ask") await ctx.tx`delete from app.w_asks where message_id = ${x.l.id}`;
      await dropMsgMedia(ctx, x.l.id);
      if (!mine) await gmLog(ctx.tx, x.r.w.id, ctx.viewer.id!, ctx.now, "msg_delete", { room: x.r.name, who: x.l.name, kind: x.l.kind, at: x.l.at });
      await recountRoom(ctx.tx, x.r.id, ctx.now);
      return done({ done: true });
    }),
});

/** 주사위 — 무엇을 굴릴지만 받고 **값은 서버가** 굴려요. 비밀이면 굴린 캐릭터와 GM 쪽에게만(GM이 시스템 계정으로 굴리면 GM 쪽에게만) */
export const w_dice = defineDoor<{ room: unknown; as: ReturnType<typeof readAs>; ask: DiceAsk; secret: boolean; key: unknown }, MsgSent>({
  name: "w_dice",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const as = readAs(args[1]);
    const ask = readAsk(args[2]);
    if (!as || as.t === "name" || !ask || typeof args[3] !== "boolean") return { ok: false, fail: invalid(...(as && as.t !== "name" ? [] : ["as"]), ...(ask ? [] : ["dice"]), ...(typeof args[3] === "boolean" ? [] : ["secret"])) };
    return { ok: true, value: { room: args[0], as, ask, secret: args[3], key: args[4] } };
  },
  run: async (ctx, { room, as, ask, secret, key }) =>
    onceDoor<MsgSent>(ctx, "w_dice", key, async () => {
      const r = await lockRoom(ctx, room);
      if (isFail(r)) return r;
      const no = await maySpeak(ctx, r, as!);
      if (no) return no;
      const dice = rollDice(ask, secret, randomInt);
      const base = speak(ctx.viewer, r, as!);
      const scope = !secret ? "room" : as!.t === "char" ? "chars" : "gm";
      const to = scope === "chars" ? [base.char!] : [];
      const { id, at } = await addLine(ctx.tx, r.id, ctx.now, { ...base, kind: "dice", text: diceLine(dice), dice, scope, to });
      await noteLine(ctx, r, { id, scope, to, calls: [] });
      return done({ id, at: at.toISOString() });
    }),
});

/** 비밀 주사위 공개 — 굴린 사람만(GM도 남의 것은 못 해요). 그때부터 방을 읽는 모두에게 보여요 */
export const w_dice_open = defineDoor<{ msg: unknown; key: unknown }, Done>({
  name: "w_dice_open",
  mode: "write",
  open: "signed_in",
  input: (args) => (isIdLike(args[0]) ? { ok: true, value: { msg: args[0], key: args[1] } } : { ok: false, fail: invalid("msg") }),
  run: async (ctx, { msg, key }) =>
    onceDoor<Done>(ctx, "w_dice_open", key, async () => {
      const x = await lockLine(ctx, msg);
      if (isFail(x)) return x;
      const can = worldCan(ctx.viewer, "dice.open", x.t);
      if (can.result !== "ok") return refuse(can);
      if (!x.l.dice) return FORBIDDEN;
      if (x.l.scope === "room") return stop("late");
      await changeLine(ctx.tx, x.r.id, x.l.id, ctx.now, { t: "open", dice: { ...x.l.dice, opened: true } });
      return done({ done: true });
    }),
});
