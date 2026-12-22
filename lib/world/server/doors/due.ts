import "server-only";
import { FORBIDDEN, defineDoor } from "@/lib/server/door";
import { addNotes } from "@/lib/server/notify/make";
import { queuePush } from "@/lib/server/push/send";
import { worldCan } from "../../can";
import { PRESENCE } from "../../limits";
import { readSys } from "../../rollRules";
import { done, isFail, peekWorld, type Raw } from "../common";

/**
 * 끝난 제작 · 수확의 알림(`w_done` · W7-① · D11-W7-1 2장 ③) — 때맞춰 깨우는 길(W7-③)이 생기기 전까지는 **누구든 그 세계를 열 때** 화면이 한 번 불러요.
 *
 * - 그 세계에서 그때까지 끝난 것 가운데 아직 안 알린 것(noted)을 한 번에 집어 표시하고, 캐릭터의 주인에게 알려요. 둘이 동시에 열어도 한 번만.
 * - 답에는 아무것도 안 실어요(남의 것이 끝났는지 알 수 없게). 부른 사람 자신 · 지금 그 세계를 보고 있는 사람에게는 안 가요 — 시스템 탭의 딱지로 보여요.
 * - 알림 줄에는 세계 번호와 수뿐(무엇인지 · 캐릭터 이름 0).
 */
export const w_due = defineDoor<{ world: unknown }, { done: true }>({
  name: "w_due",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { world: args[0] } }),
  run: async (ctx, { world }) => {
    const { tx, viewer: v, now } = ctx;
    const w = await peekWorld(ctx, world);
    if (isFail(w)) return w;
    if (worldCan(v, "world.enter", w.t).result !== "ok") return FORBIDDEN;
    // 완결한 세계는 받을 길이 없어서 안 알려요(다시 열면 그때)
    if (w.status !== "live" && w.status !== "rest") return done({ done: true as const });
    const [p] = (await tx`select rules -> 'sys' as sys from app.w_world_private where world_id = ${w.id}`) as unknown as Raw[];
    const sys = readSys(p?.sys);
    // 다른 화면이 같은 줄을 집고 있으면 건너뛰어요(그쪽이 알려요)
    const pick = async (table: "app.w_crafting" | "app.w_farm_slots") =>
      (await tx`
        with d as (select id from ${tx(table)} where world_id = ${w.id} and not noted and ends_at <= ${now}::timestamptz order by id for update skip locked)
        update ${tx(table)} t set noted = true from d where t.id = d.id returning t.character_id`) as unknown as Raw[];
    const rows = [...(sys.craft ? await pick("app.w_crafting") : []), ...(sys.farm ? await pick("app.w_farm_slots") : [])];
    if (!rows.length) return done({ done: true as const });
    const chars = (await tx`
      select c.id, c.owner_id, p.kinds, coalesce(p.here_room in (select id from app.w_rooms where world_id = ${w.id}) and p.here_at > ${new Date(now.getTime() - PRESENCE.keepSec * 1000)}::timestamptz, false) as here
        from app.w_characters c left join app.w_prefs p on p.world_id = ${w.id} and p.member_id = c.owner_id
       where c.id = any(${rows.map((r) => r.character_id as string)}) and c.state = 'ok' and c.owner_id is not null and c.body <> 'dead'`) as unknown as Raw[];
    const count = new Map<string, number>();
    for (const c of chars) {
      if (c.owner_id === v.id || c.here === true || ((c.kinds ?? {}) as Raw).w_done === false) continue;
      count.set(c.owner_id as string, (count.get(c.owner_id as string) ?? 0) + rows.filter((r) => r.character_id === c.id).length);
    }
    const ring: string[] = [];
    for (const [to, n] of [...count].sort(([a], [b]) => (a < b ? -1 : 1)))
      ring.push(...(await addNotes(tx, [to], { kind: "w_done", ref_kind: "world", ref_id: w.id, group_key: `w_done:${w.id}`, actor_id: null, count: n }, now)));
    if (ring.length) queuePush(ctx, ring);
    return done({ done: true as const });
  },
});
