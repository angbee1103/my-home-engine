import "server-only";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid } from "@/lib/server/door";
import { isIdLike } from "@/lib/server/ids";
import { worldCan } from "../../can";
import { revive, wakeOne } from "../../engine/death";
import { emit } from "../../engine/run";
import type { CharBody } from "../../keys";
import { AT } from "../../textAil";
import type { MakeDone } from "../../types";
import { listedInBattle } from "../battle";
import { loadBoard, lockRun, saveBoard } from "../board";
import { done, isFail, onceDoor, refuse, stop, type Raw } from "../common";
import { gmLog } from "../gmLog";

/**
 * 부활 버튼(W8-①-나 · 기획서 10장 · 시안 World-Play 상태 칸 · D11 8-2 · D11-W8-1b 3장) — how "self" = 내 사망한 캐릭터 · "gm" = GM 쪽이 누구든.
 *
 * - 세계 설정 "부활 버튼"이 끔이면 아무도 · GM만이면 GM 쪽만 · 본인도면 둘 다(Y160). 값(체력)은 세계 설정의 것 — 화면은 누구만 보내요.
 * - 그 방에 든 사망한 캐릭터만. 물건 · 유대 · 펫은 사망할 때 그대로라 돌려줄 것이 없어요.
 * - 그 방이 전투 중이면 못 눌러요(한 라운드가 판을 세는 사이에 사람이 늘지 않게). 부활 아이템 · 스킬은 전투의 행동으로 돼요.
 */
export const w_revive = defineDoor<{ room: unknown; char: string; how: "gm" | "self"; key: unknown }, MakeDone>({
  name: "w_revive",
  mode: "write",
  open: "signed_in",
  input: (args) => (isIdLike(args[1]) && (args[2] === "gm" || args[2] === "self") ? { ok: true, value: { room: args[0], char: args[1], how: args[2], key: args[3] } } : { ok: false, fail: invalid("char") }),
  run: (ctx, input) =>
    onceDoor<MakeDone>(ctx, "w_revive", input.key, async () => {
      if (!isIdLike(input.room)) return NOT_FOUND;
      const r = await lockRun(ctx, input.room, false);
      if (isFail(r)) return r;
      const v = ctx.viewer;
      const here = r.chars.find((c) => c.id === input.char);
      const [c] = here ? [] : ((await ctx.tx`select owner_id, body from app.w_characters where id = ${input.char} and world_id = ${r.w.id} and state = 'ok' and owner_id is not null`) as unknown as Raw[]);
      const own = v.id !== null && (here ? here.owner : c?.owner_id) === v.id;
      const x = await loadBoard(ctx, r);
      const kit = x.l.w.kit;
      const a = worldCan(v, "char.revive", { ...r.w.t, done: r.done, how: input.how, own, in_room: !!here, body: here?.body ?? ((c?.body as CharBody | undefined) ?? "ok"), mode: x.l.w.rules.revive });
      if (a.result !== "ok") return a.result === "hidden" ? FORBIDDEN : refuse(a);
      if (!here || here.owner === null) return NOT_FOUND;
      if (x.b.run?.wait?.t === "battle") return stop("revive_busy");
      // 다른 방의 전투에서 쓰러진 캐릭터도 그 전투가 끝난 뒤에(이 방에도 같이 든 캐릭터 — 버튼으로 전투에 몇 번이고 돌아오지 못하게 · D11-review-8 3장 ② · Y187)
      if (await listedInBattle(ctx.tx, r.w.id, input.char)) return stop("revive_busy");
      const s = x.b.sheets.get(input.char);
      const got = s && revive(s, kit);
      if (!got) return stop("late");
      x.b.sheets.set(input.char, got);
      wakeOne(x.b, input.char);
      const text = AT.revive.line(got.name, got.bars.hp);
      emit(x.b, kit, { room: x.b.room, kind: "sys", scope: "room", to: [], by: null, name: "", text });
      const bad = await saveBoard(ctx, x);
      if (bad) return bad;
      if (input.how === "gm") await gmLog(ctx.tx, r.w.id, v.id, ctx.now, "revive", { room: r.name, who: got.name });
      return done({ settled: false, res: { win: true, text } });
    }),
});
