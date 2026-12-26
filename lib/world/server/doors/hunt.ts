import "server-only";
import { NOT_FOUND, defineDoor, invalid } from "@/lib/server/door";
import { newId } from "@/lib/server/ids";
import { gmSide, worldCan } from "../../can";
import { huntCands, huntOn, trackerOf } from "../../engine/hunt";
import type { TrackView } from "../../types";
import { loadBoard } from "../board";
import { done, isFail, lockWorld, onceDoor, refuse } from "../common";
import { peekRoom } from "../rooms";

/**
 * GM의 〈추적자〉 창(W8-②-가 · D11 10장 · 11장 · D11-W8-2 1-2 — GM 모드의 대화창 + 메뉴 · GM 도구 전체는 W9-⑤).
 *
 * - 누가: GM 쪽(공동 GM 포함)만. 그 밖의 사람에게는 없는 방 · 없는 세계와 같은 답(스위치가 켜졌는지도 안 보여요 — Y13 · Y168).
 * - 스위치는 세계에 하나 — 켜면 저절로 나타나기만 멈춰요(블록으로 부르기 · 이미 나타난 것은 그대로). 손댄 기록에 남아요. 대화방에는 아무 줄도 안 내요.
 */
export const w_track = defineDoor<{ room: unknown }, TrackView>({
  name: "w_track",
  mode: "read",
  open: "signed_in",
  reads: "server",
  input: (args) => ({ ok: true, value: { room: args[0] } }),
  run: async (ctx, { room }) => {
    const r = await peekRoom(ctx, room);
    if (isFail(r)) return r;
    if (!gmSide(r.w.t.seat)) return NOT_FOUND;
    const can = worldCan(ctx.viewer, "hunt.stop", r.w.t);
    if (can.result !== "ok") return can.result === "hidden" ? NOT_FOUND : refuse(can);
    const x = await loadBoard(ctx, r, false);
    const { b } = x;
    const kit = x.l.w.kit;
    const c = b.hunt.chase;
    const chase = c && trackerOf(kit, c.id);
    return done({
      on: huntOn(b, kit), off: b.hunt.off, rest: b.hunt.rest > 0,
      here: huntCands(b, kit, { enter: true, stay: true }).map((t) => ({ id: t.id, n: t.n, pct: t.pct, when: t.when })),
      chase: c && chase ? { n: chase.n, left: c.n, unit: c.unit } : null,
    });
  },
});

export const w_track_stop = defineDoor<{ world: unknown; off: boolean; key: unknown }, { off: boolean }>({
  name: "w_track_stop",
  mode: "write",
  open: "signed_in",
  input: (args) => (typeof args[1] === "boolean" ? { ok: true, value: { world: args[0], off: args[1], key: args[2] } } : { ok: false, fail: invalid("off") }),
  run: (ctx, input) =>
    onceDoor<{ off: boolean }>(ctx, "w_track_stop", input.key, async () => {
      const { tx, viewer: v, now } = ctx;
      const w = await lockWorld(ctx, input.world);
      if (isFail(w)) return w;
      const can = worldCan(v, "hunt.stop", w.t);
      if (can.result !== "ok") return refuse(can);
      const got = await tx`
        insert into app.w_world_state (world_id, hunt_off, updated_at) values (${w.id}, ${input.off}, ${now}::timestamptz)
        on conflict (world_id) do update set hunt_off = excluded.hunt_off, updated_at = excluded.updated_at where app.w_world_state.hunt_off <> excluded.hunt_off
        returning world_id`;
      if (got.length) await tx`insert into app.w_gm_log (id, world_id, at, actor_id, what, data) values (${newId()}, ${w.id}, ${now}::timestamptz, ${v.id}, 'hunt_stop', ${tx.json({ off: input.off } as never)})`;
      return done({ off: input.off });
    }),
});
