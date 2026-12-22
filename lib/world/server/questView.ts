import "server-only";
import type { Tx } from "@/lib/server/db";
import { mpcHere } from "../engine/mpc";
import { allMet, goalsNow, rowOf, takeWhy, teamOf, type GoalCtx } from "../engine/quest";
import { allRewards, areaOf, namesOf, todayOf } from "../engine/questBlock";
import { condCtx, flagOn, type Board } from "../engine/run";
import type { Kit, Sheet } from "../engine/types";
import type { QuestDef } from "../quests";
import { goalText, type NameOf } from "../textQuest";
import type { QuestFace } from "../types";
import type { Loaded2 } from "./board";
import type { Raw } from "./common";

/**
 * 퀘스트의 겉을 만드는 곳(W6-② · D11-W6-2 4장 · 5장 Y93) — 퀘스트창 · 게시판 창 · MPC 창이 같은 함수를 써요.
 * 받는 조건 · 플래그 이름 · 못 받는 퀘스트는 여기에서 걸러져요(문 밖으로 안 나가요).
 */

/** 이 방에 지금 열려 있는 게시판(카드가 있고 · 방이 카드가 생긴 장소에 그대로 — Y94) */
export async function boardsHere(tx: Tx, room: string, place: string | null): Promise<Set<string>> {
  const rows = (await tx`
    select distinct card ->> 'board' as b from app.w_messages
     where room_id = ${room} and kind = 'board' and deleted_at is null and coalesce(card ->> 'place', '') = ${place ?? ""}`) as unknown as Raw[];
  return new Set(rows.map((r) => r.b as string));
}
/** 그 MPC · 게시판이 주는 퀘스트 번호(숨긴 것도 — 이미 받은 사람이 있을 수 있어서 · 거르는 것은 엔진) */
export async function questIds(tx: Tx, world: string, from: "mpc" | "board", id: string): Promise<string[]> {
  const rows = (await tx`
    select id from app.w_list_items where world_id = ${world} and kind = 'quest' and data ->> 'from' = ${from} and data ->> ${from} = ${id} order by ord, name, id`) as unknown as Raw[];
  return rows.map((r) => r.id as string);
}

/** 주는 곳이 지금 여기인가 — MPC가 나타나 있음 / 게시판이 열려 있음 / 블록은 어디서나. 주는 곳이 사라진 퀘스트는 막히지 않게 어디서나(D11-W6-2 6장 12번) */
export function giverHere(q: QuestDef, b: Board, kit: Kit, boards: ReadonlySet<string>): boolean {
  if (q.from === "mpc") {
    const m = kit.mpc?.(q.mpc);
    return !m?.cQuest || mpcHere(m, condCtx(b, kit, null));
  }
  return q.from !== "board" || !kit.board?.(q.board) || boards.has(q.board);
}

export type FaceCtx = { kit: Kit; coin: string; names: NameOf; goal: GoalCtx; here: (q: QuestDef) => boolean; /** 내가 보낸, 답을 기다리는 초대(퀘스트 → 이름) */ wait?: ReadonlyMap<string, string[]>; /** 판에 실은 한 벌들(같이 하는 사람 찾기) */ all: () => Iterable<Sheet> };
export function faceCtx(x: Loaded2, boards: ReadonlySet<string>, wait?: FaceCtx["wait"]): FaceCtx {
  const { b } = x;
  const kit = x.l.w.kit;
  return {
    kit, coin: b.coin, names: namesOf(b.places, kit), goal: { flagOn: (f, c) => flagOn(b, f, c), place: b.place, area: areaOf(b) },
    here: (q) => giverHere(q, b, kit, boards), all: () => b.sheets.values(), ...(wait ? { wait } : {}),
  };
}
/** 퀘스트 하나의 겉(s = 없으면 GM이 보기만 — 진행도 0) */
export function questFace(q: QuestDef, s: Sheet | null, x: FaceCtx): QuestFace {
  const r = s ? rowOf(s, q.id) : null;
  const st = r?.st === "got" ? "got" : r?.st === "done" ? "done" : "open";
  const team = s && st === "got" ? teamOf(x.all(), q.id, s) : [];
  const now = s && st !== "done" ? goalsNow(q, s, x.goal, team.length ? team : [s]) : q.goals.map((g) => ({ g, have: st === "done" ? g.c : 0, need: g.c }));
  const from = q.from === "mpc" ? (x.kit.mpc?.(q.mpc)?.n ?? "") : q.from === "board" ? (x.kit.board?.(q.board)?.n ?? "") : "";
  const ready = st === "got" && allMet(now);
  return {
    id: q.id, n: q.n, d: q.d, st, via: r?.via ?? "give", from: { k: from ? q.from : "block", n: from },
    goals: now.map((g) => ({ t: goalText(g.g, x.names), have: Math.min(g.have, g.need), need: g.need })), ready, here: st === "got" && x.here(q),
    rew: allRewards(x.coin, x.kit, q), rep: { rep: q.rep, retake: q.retake, invite: q.invite }, canInvite: st === "got" && q.invite && r?.via !== "invite", wait: [...(x.wait?.get(q.id) ?? [])], mates: team.slice(1).map((t) => ({ id: t.id, n: t.name })),
  };
}
/** 창에 뜨는 것 — 지금 받을 수 있는 것(보이는 목록 안에서) + 여기서 받아 진행 중인 것. 다시 받을 수 있는 퀘스트는 "받기"로 보여요 */
export function windowFaces(all: readonly QuestDef[], shown: readonly QuestDef[], me: string | null, x: Loaded2, fx: FaceCtx): QuestFace[] {
  const s = me ? (x.b.sheets.get(me) ?? null) : null;
  if (!s) return shown.map((q) => questFace(q, null, fx));
  const ids = new Set(shown.map((q) => q.id));
  return all.flatMap((q) => {
    if (rowOf(s, q.id).st === "got") return [questFace(q, s, fx)];
    if (!ids.has(q.id) || takeWhy(q, s, condCtx(x.b, x.l.w.kit, s.id), todayOf(x.b, x.l.w.kit))) return [];
    return [{ ...questFace(q, { ...s, quests: {} }, fx), goals: q.goals.map((g) => ({ t: goalText(g, fx.names), have: 0, need: g.c })) }];
  });
}
/** 받은 초대(정의를 아는 퀘스트만 — 지워진 퀘스트의 초대는 안 보여요) */
export const invitesOf = (s: Sheet | undefined, kit: Kit): { q: QuestDef; from: string }[] =>
  Object.entries(s?.quests ?? {}).flatMap(([id, r]) => { const q = r.inv ? kit.quest?.(id) : undefined; return q && !q.hidden ? [{ q, from: r.inv!.n }] : []; });
