import "server-only";
import { defineDoor } from "@/lib/server/door";
import { gmSide } from "../../can";
import { memberish } from "@/lib/auth/can";
import { ENTRY_SYS } from "../../keys";
import { actLeft, actMax } from "../../engine/acts";
import { readEntry } from "../../engine/blocks";
import { chipsFor } from "../../engine/run";
import { GROWTH, RULE_LIMITS } from "../../limits";
import type { GrowthView } from "../../types";
import { loadBoard } from "../board";
import { done, iso, isFail, type Raw } from "../common";
import { lookFrom, nearCheck, placeSet, seerFor } from "../places";
import { seat } from "./sysDoor";

/**
 * 성장창(W7-③ · 기획서 10장 "성장" · 시안 World-Sys `sxTrainV` · 확정 2026-11-24 · D11-W7-3 4장) — 보기만 해요. 훈련은 진입으로, 교육은 MPC에게서.
 *
 * - 보는 사람 = 그 캐릭터의 주인 · GM 쪽(남은 횟수가 있어서 — P5). 그 밖에는 없는 캐릭터와 같은 답(Y131).
 * - 훈련하는 곳 = 행동 횟수 "훈련"을 쓰는 진입 가운데 **지금 이 캐릭터에게 보이는 것만**: 지금 방의 것은 진입 버튼 줄과 같은 셈 · 다른 장소의 것은
 *   지도에서 보이고 들어가 볼 수 있는 곳의, 조건이 없거나 "잠김"으로 둔 진입만. 해금 전 장소 · 숨긴 진입 · 플래그 이름은 안 보내요.
 */
export const w_growth = defineDoor<{ char: unknown; room: unknown }, GrowthView>({
  name: "w_growth",
  mode: "read",
  open: "signed_in",
  // 훈련 기록 · 진입 · 장소는 아무도 직접 못 읽는 표라 서버 그대로 읽고, 그 캐릭터에게 보이는 것만 골라 줘요(Y131)
  reads: "server",
  input: (args) => ({ ok: true, value: { char: args[0], room: args[1] ?? null } }),
  run: async (ctx, { char, room }) => {
    const { tx, viewer: v, now } = ctx;
    const x = await seat(ctx, char, room, "growth");
    if (isFail(x)) return x;
    const world = x.w.world;
    const kit = x.w.kit;
    const max = actMax(x.s, kit, "train");
    const log = (await tx`select at, day, kind, name, res, cost from app.w_growth_log where character_id = ${x.id} order by at desc, id desc limit ${GROWTH.log}`) as unknown as Raw[];
    const where: GrowthView["where"] = [];
    // 지금 방의 진입 — 진입 버튼 줄과 같은 셈(숨김 · 시간대 · 시설 · 나타나는 MPC까지)
    const seenHere = new Set<string>();
    if (x.room) {
      const b = await loadBoard(ctx, x.room, false);
      for (const c of chipsFor(b.b, b.l.w.kit, b.entries, x.id))
        if (c.act?.k === "train") {
          seenHere.add(c.id);
          where.push({ place: b.entries.find((e) => e.id === c.id)?.place ? (b.b.places.get(x.place ?? "")?.name ?? "") : "", name: c.name, n: c.act.n });
        }
    }
    // 다른 장소의 진입
    const rows = ((await tx`
      select id, place_id, name, kind, ord, rev, data from app.w_entries
       where world_id = ${world} and place_id is not null and place_id is distinct from ${x.place} and data ->> 'act' = 'train' and data ->> 'draft' is distinct from 'true' order by ord, id`) as unknown as Raw[]).map((r) =>
      readEntry({ id: r.id as string, place_id: r.place_id as string, name: r.name as string, kind: r.kind as string, ord: Number(r.ord), rev: Number(r.rev), data: r.data }),
    );
    const open = rows.filter((e) => (!e.conds.length || e.hide === "lock") && e.kind !== "facility" && (!ENTRY_SYS[e.kind] || x.w.sys[ENTRY_SYS[e.kind]!]));
    if (open.length) {
      const set = await placeSet(tx, world);
      const s = await seerFor(tx, world, [x.id], x.room ? [x.room.id] : [], now);
      const gm = x.room !== null && gmSide(x.room.w.t.seat) && memberish(v);
      const near = gm ? () => true : await nearCheck(tx, world, set, v.id, x.place ? set.by.get(x.place) : undefined);
      for (const e of open) {
        const p = set.by.get(e.place!);
        if (p && lookFrom(s, p, [x.id], x.room?.id ?? null, x.room?.chars.length ?? 0, x.place, false, set.by) === "yes" && near(p)) where.push({ place: p.name, name: e.name, n: e.actN });
      }
    }
    return done({
      char: { id: x.id, name: x.name }, acts: max !== null ? { left: actLeft(x.s, kit, "train") ?? 0, max } : null,
      stats: x.w.rules.stats.map((t) => ({ n: t.n, v: x.s.stats[t.id] ?? RULE_LIMITS.stat.min })), traits: x.w.rules.traits.map((t) => ({ n: t.n, v: x.s.traits[t.id] ?? RULE_LIMITS.trait.min })),
      max: { stat: RULE_LIMITS.stat.max, trait: RULE_LIMITS.trait.max }, where: where.slice(0, GROWTH.places),
      log: log.map((r) => ({ at: iso(r.at), day: Number(r.day), k: r.kind as "train" | "edu", n: r.name as string, res: r.res as string, cost: r.cost as string })),
    });
  },
});
