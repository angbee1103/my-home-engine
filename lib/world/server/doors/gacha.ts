import "server-only";
import type { Tx } from "@/lib/server/db";
import { defineDoor, invalid, NOT_FOUND } from "@/lib/server/door";
import { isIdLike } from "@/lib/server/ids";
import { worldCan, type WorldReason } from "../../can";
import { drawOff, drawOne, openCard } from "../../engine/drawBlock";
import { payDraw, pityLeft } from "../../engine/gacha";
import { payable } from "../../engine/quest";
import { readFlow, type GachaCard } from "../../flowCards";
import type { CharBody } from "../../keys";
import { UT } from "../../textBond";
import type { DrawLook, MakeDone } from "../../types";
import { done, isFail, stop, type Raw } from "../common";
import { peekRoom } from "../rooms";
import { loadSheets } from "../sheet";
import { sysDoor, type In } from "./sysDoor";

/**
 * 비용이 있는 뽑기 카드의 문(W7-⑤ · D11-W7-4 2장 ④ · D11-W7-5) — 읽기 w_draw_look(천장까지 남은 수 · 가진 돈 — 그 사람 몫) · 뽑기 w_draw.
 *
 * - 화면은 **어느 카드인지와 누구로**만 보내요. 비용 · 확률 · 결과 · 남은 수는 서버가 표에서 셈해요(Y143).
 * - 뽑을 수 있는 사람 = 카드에 적힌 받는 사람 가운데 그 방에 든 내 캐릭터 · 그 방이 카드가 생긴 장소에 있는 동안.
 * - 그사이 GM이 표를 고쳤으면(비용 · 확률이 달라짐) 뽑지 않고 카드를 새로 고쳐요 — 본 것과 다른 값이 나가지 않게.
 * - 열지 않은 표의 이름 · 확률은 어디에도 안 보내요: 카드 줄이 있어야만 답해요(Y144).
 */
type Open = { id: string; card: GachaCard };
async function cardOf(tx: Tx, room: string, line: unknown): Promise<Open | null> {
  if (!isIdLike(line)) return null;
  const [m] = (await tx`select id, card from app.w_messages where id = ${line} and room_id = ${room} and kind = 'gacha' and scope = 'room' and deleted_at is null`) as unknown as Raw[];
  const card = m ? readFlow("gacha", m.card) : null;
  return card?.t === "gacha" ? { id: m!.id as string, card } : null;
}

export const w_draw_look = defineDoor<{ room: unknown; line: unknown }, DrawLook>({
  name: "w_draw_look",
  mode: "read",
  open: "signed_in",
  reads: "server",
  input: (args) => ({ ok: true, value: { room: args[0], line: args[1] } }),
  run: async (ctx, { room, line }) => {
    const { tx, viewer: v, now } = ctx;
    const r = await peekRoom(ctx, room);
    if (isFail(r)) return r;
    const x = await cardOf(tx, r.id, line);
    if (!x) return NOT_FOUND;
    const gm = worldCan(v, "bag.see", { ...r.w.t, own: false }).result === "ok";
    const who = x.card.who.map((c) => c.id);
    const rows = (await tx`select id, name, owner_id, body from app.w_characters where id = any(${who}) and world_id = ${r.w.id} and state = 'ok' and owner_id is not null`) as unknown as Raw[];
    const seen = rows.filter((c) => gm || c.owner_id === v.id);
    if (!seen.length) return done({ rows: [] });
    const l = await loadSheets(tx, r.w.id, seen.map((c) => c.id as string), now, [x.card.table], { room: r.id });
    const kit = l.w.kit;
    const g = l.w.sys.gacha ? kit.gacha?.(x.card.table) : undefined;
    if (!g || g.hidden) return done({ rows: [] });
    return done({
      rows: who.flatMap((id) => {
        const c = seen.find((y) => y.id === id);
        const s = l.now.get(id);
        if (!c || !s) return [];
        const mine = c.owner_id === v.id;
        const here = r.chars.some((y) => y.id === id);
        const go = worldCan(v, "gacha.act", { ...r.w.t, done: r.done, own: mine, in_room: here, body: c.body as CharBody });
        const why: WorldReason | null = go.result === "blocked" ? go.reason : (r.place ?? "") !== x.card.place ? "draw_away" : payDraw(s, g, x.card.n, kit) ? null : "draw_cost";
        const have = g.cost === "coin" ? UT.draw.coin(s.money, l.w.lists.coin) : g.cost === "item" ? UT.draw.item(kit.item(g.costI)?.n ?? UT.draw.noItem, payable(s, g.costI, kit)) : "";
        return [{ id, n: c.name as string, mine, left: pityLeft(g, s, kit), have, why: x.card.st === "open" ? why : null }];
      }),
    });
  },
});

/** 뽑기 — what = 카드 줄의 번호. 비용을 내고 카드에 적힌 횟수만큼 뽑아요(R39) */
export const w_draw = defineDoor<In & { what: string }, MakeDone>({
  name: "w_draw",
  mode: "write",
  open: "signed_in",
  input: (args) => (isIdLike(args[2]) ? { ok: true, value: { room: args[0], char: args[1], what: args[2], key: args[3] } } : { ok: false, fail: invalid("id") }),
  run: (ctx, input) => {
    let at: Open | null = null;
    const tables = async (): Promise<string[]> => {
      at = isIdLike(input.room) ? await cardOf(ctx.tx, input.room, input.what) : null;
      return at ? [at.card.table] : [];
    };
    return sysDoor(ctx, "w_draw", "gacha", input, tables, ({ x, me, s }) => {
      const kit = x.l.w.kit;
      const c = at?.card;
      const g = c && kit.gacha?.(c.table);
      if (!at || !c || c.st !== "open" || !c.who.some((y) => y.id === me) || !g || g.cost === "reward" || drawOff(x.b, kit, c.table)) return stop("draw_gone");
      if ((x.b.place ?? "") !== c.place) return stop("draw_away");
      const now = openCard(g, c.n, c.who, c.place, x.b.coin, kit);
      const same = (a: GachaCard) => JSON.stringify([a.name, a.cost, a.sure, a.rates]);
      if (same(now) !== same(c)) {
        x.b.out.fixes.push({ id: at.id, card: now, text: UT.line.open(g.n) });
        return { res: { win: false, text: UT.draw.changed } };
      }
      const paid = payDraw(s, g, c.n, kit);
      if (!paid) return stop("draw_cost");
      return drawOne(x.b, kit, g, paid, c.n, false) ? { res: { win: true, text: UT.draw.done(g.n) } } : stop("draw_gone");
    });
  },
});
