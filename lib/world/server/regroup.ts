import "server-only";
import type { Db, Tx } from "@/lib/server/db";
import type { DoorCtx } from "@/lib/server/door";
import { tidyTimer } from "../engine/flow";
import { huntRoll } from "../engine/hunt";
import { regroup, type Board } from "../engine/run";
import { loadBoard, lockRun, needsNotice, saveBoard } from "./board";
import type { Kit, Sheet } from "../engine/types";
import { isFail, type Raw } from "./common";
import { isRetryable } from "./once";

/**
 * 방의 사람이 바뀌면(빼기 · 넣기 · 세계에서 나감 · 탈퇴와 내보내기 · 장소의 내보내기) 그 방에서 **기다리던 것**을 지금 있는 사람으로 바로 다시 세요(고침 2026-12-24).
 *
 * - 전에는 다음에 누가 그 방에 요청을 보낼 때만 셌어요(D11-review-4 5장 ⑥). 남은 사람이 다 낸 뒤에 한 명이 나가면 더 누를 사람이 없어서 그대로 멈췄어요.
 * - 사람이 바뀐 거래가 **저장된 뒤에 새 거래로** 해요 — 이어지는 흐름이 다른 방(공지 · 일차 · 같이 하는 퀘스트)도 잠글 수 있어서, 이미 캐릭터 줄을 쥔 거래에서 하면 잠금의 차례(세계 → 방 → 캐릭터)가 깨져요.
 * - 답을 보내기 전에 끝나요. 여기서 실패해도 사람을 뺀 것은 그대로고, 다음에 누가 그 방에서 누를 때 다시 세요(전과 같은 길).
 */
export type RegroupCtx = DoorCtx;
const TRIES = 3;
class Again extends Error {}

export function regroupLater(ctx: RegroupCtx, rooms: readonly string[]): void {
  if (!rooms.length) return;
  const ids = [...new Set(rooms)].sort();
  ctx.afterCommit(async (db) => {
    // 기다리는 흐름이 있는 방만(대개는 물음 하나로 끝나요)
    const rows = (await db`select room_id from app.w_runs where room_id = any(${ids}::text[]) order by room_id`) as unknown as Raw[];
    for (const r of rows) await one(ctx, db, r.room_id as string);
  });
}

/** 이 요청에서 사망한 캐릭터가 든 다른 방의 기다리는 흐름(전투 · 판정)도 다시 세요 — 부르는 쪽이 이미 적은 뒤예요(W8-①) */
export function deathRooms(ctx: RegroupCtx, was: ReadonlyMap<string, Sheet>, now: ReadonlyMap<string, Sheet>): void {
  const ids = [...now].filter(([id, s]) => !s.alive && was.get(id)?.alive).map(([id]) => id);
  if (!ids.length) return;
  ctx.afterCommit(async (db) => {
    const rows = (await db`select distinct rc.room_id from app.w_room_chars rc join app.w_runs r on r.room_id = rc.room_id where rc.character_id = any(${ids}::text[]) order by rc.room_id`) as unknown as Raw[];
    for (const r of rows) await one(ctx, db, r.room_id as string);
  });
}

/**
 * 다른 장소에서 온 캐릭터가 방에 들어온 뒤 — 추적자를 굴려요(W8-②-가 · D11 10장). 지도 이동은 판이 있어서 엔진이 바로 하지만, 방에 넣는 문은 판을 안 실어서 저장된 뒤 새 거래로.
 * 그사이 누가 진입을 눌렀으면 방에 도는 것이 있어서 안 굴려요(R24 — 하나만).
 */
export function huntLater(ctx: RegroupCtx, room: string): void {
  ctx.afterCommit((db) =>
    one(ctx, db, room, (b, kit) => {
      huntRoll(b, kit, { enter: true });
      return b.out.hunts.size > 0 || b.out.runChanged;
    }),
  );
}

/**
 * GM 도구가 캐릭터 · 플래그를 고친 뒤(W9-⑤) — 그 방들에서 기다리던 것 · 도는 제한시간을 새 값으로 바로 다시 세요(저장된 뒤 새 거래로 · regroupLater와 같은 까닭).
 * 아무것도 안 도는 방은 그대로(몸 상태의 줄은 적용한 문이 이미 냈어요)
 */
export function againLater(ctx: RegroupCtx, rooms: readonly string[]): void {
  if (!rooms.length) return;
  const ids = [...new Set(rooms)].sort();
  ctx.afterCommit(async (db) => {
    const rows = (await db`select room_id from app.w_runs where room_id = any(${ids}::text[]) union select room_id from app.w_timers where room_id = any(${ids}::text[]) order by room_id`) as unknown as Raw[];
    for (const r of rows)
      await one(ctx, db, r.room_id as string, (b, kit) => {
        const was = b.timer;
        const moved = regroup(b, kit);
        tidyTimer(b, kit);
        return moved || b.timer !== was;
      });
  });
}

async function one(from: DoorCtx, db: Db, room: string, work: (b: Board, kit: Kit) => boolean = regroup): Promise<void> {
  for (let n = 1; ; n++) {
    try {
      await db.begin(async (sql) => {
        const ctx: DoorCtx = { ...from, tx: sql as unknown as Tx };
        const notice = await needsNotice(ctx.tx, room, null);
        const r = await lockRun(ctx, room, notice, true);
        if (isFail(r)) {
          if (r.error === "blocked" && r.reason === "late") throw new Again();
          return; // 그사이 지운 방 · 세계
        }
        if (!notice && (await needsNotice(ctx.tx, room, null))) throw new Again();
        // 닫힌 방 · 완결한 세계에서는 아무것도 안 해요(시간 끝 신호와 같게)
        if (r.done || (r.w.status !== "live" && r.w.status !== "rest")) return;
        const x = await loadBoard(ctx, r);
        if (!work(x.b, x.l.w.kit)) return;
        tidyTimer(x.b, x.l.w.kit);
        if (await saveBoard(ctx, x)) throw new Again();
      });
      return;
    } catch (err) {
      if (n >= TRIES || !(err instanceof Again || isRetryable(err))) throw err;
    }
  }
}
