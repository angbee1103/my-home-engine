import "server-only";
import type { DoorCtx } from "@/lib/server/door";
import { addNotes } from "@/lib/server/notify/make";
import { queuePush } from "@/lib/server/push/send";
import { PRESENCE } from "../limits";
import { kindsOf } from "../alarms";
import type { Out } from "../engine/run";
import type { Raw } from "./common";
import type { RoomLock } from "./rooms";

/**
 * 흐름 블록의 알림(W4-③ · D8 8장 "세계 알림 여덟 가지" · D11-W4-3 2장 ④ · 6장 17번):
 * - 투표 시작(`w_vote`) = 그 방에 든 캐릭터의 주인 · 동점이라 GM이 정해야 하면 그 세계의 GM · 공동 GM.
 *   "마감 임박"은 때맞춰 깨우는 길이 생길 때(D8 6-3) — 그 전에는 안 보내요.
 * - 스토리 진행(`w_story`) = 일차가 넘어감 · 모든 대화방 공지 · 엔딩 — 그 방(세계 전체면 그 세계)의 참여자(캐릭터의 주인).
 * - 전투(`w_battle` · W8-①) = 시작 · 새 라운드에 싸우는 캐릭터의 주인(끝나기 2분 전은 letters.ts의 noteDue).
 * - 승인을 기다리는 부탁(`w_ask` · W7-②) = 그 세계의 GM · 공동 GM.
 * 줄에는 방 · 세계 번호뿐(글 · 이름 0). 내가 한 일은 나에게 0(다만 GM이 정해야 하는 동점은 GM 자신이 마지막 표를 냈거나 · 그 화면이 마감을 알렸어도 감 — 고침 2026-12-19) · 이 세계에서 그 종류를 끈 사람 0 · 그 방을 지금 보고 있으면 0 ·
 * 음소거한 방 0. 같은 방(세계)의 안 읽은 알림은 한 줄로 모여요.
 */
export async function noteFlow(ctx: DoorCtx, r: RoomLock, notes: Out["notes"]): Promise<void> {
  const { tx, now } = ctx;
  const seen = new Set<string>();
  const ring: string[] = [];
  for (const n of notes) {
    const k = `${n.kind}:${n.to}`;
    if (seen.has(k)) continue;
    seen.add(k);
    let to: string[];
    if (n.to === "gm") to = [r.w.gm_id, ...(r.w.cogms)].filter((x): x is string => !!x);
    else if (n.to === "room") to = r.chars.flatMap((c) => (c.owner && c.body !== "dead" && (!n.chars || n.chars.includes(c.id)) ? [c.owner] : []));
    else
      to = ((await tx`
        select distinct c.owner_id from app.w_characters c
         where c.world_id = ${r.w.id} and c.state = 'ok' and c.owner_id is not null and c.body <> 'dead'`) as unknown as Raw[]).map((x) => x.owner_id as string);
    // GM이 정할 일(동점)은 할 사람이 GM이라 나에게도 — 시간 끝 마감은 누구의 화면이 알렸는지와 상관없어서
    to = [...new Set(to)].filter((id) => n.to === "gm" || id !== ctx.viewer.id);
    if (!to.length) continue;
    const rows = (await tx`
      select m.id, coalesce(p.mutes, '{}') as mutes, p.kinds, (select rules -> 'al' from app.w_world_private where world_id = ${r.w.id}) as al, p.here_room = ${r.id} and p.here_at > ${new Date(now.getTime() - PRESENCE.keepSec * 1000)}::timestamptz as here
        from unnest(${to}::text[]) as m(id) left join app.w_prefs p on p.world_id = ${r.w.id} and p.member_id = m.id`) as unknown as Raw[];
    const want = rows
      .filter((p) => kindsOf(p.al, p.kinds)[n.kind] && !(n.to === "room" && (p.here === true || (p.mutes as string[]).includes(r.id))))
      .map((p) => p.id as string);
    const room = n.to === "room";
    const done = await addNotes(tx, want, { kind: n.kind, ref_kind: room ? "room" : "world", ref_id: room ? r.id : r.w.id, group_key: `${n.kind}:${room ? r.id : n.to === "gm" ? `gm:${r.w.id}` : r.w.id}`, actor_id: null }, now);
    ring.push(...done);
  }
  if (ring.length) queuePush(ctx, [...new Set(ring)]);
}
