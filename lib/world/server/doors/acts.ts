import "server-only";
import { NOT_FOUND, defineDoor, invalid } from "@/lib/server/door";
import { isIdLike, newId } from "@/lib/server/ids";
import { gmSide, worldCan } from "../../can";
import { ACT_SYS, actsView, giveAct, isAct, type ActKind } from "../../engine/acts";
import { ACTS } from "../../engine/effects";
import type { Sheet } from "../../engine/types";
import { TIME } from "../../limits";
import { TT } from "../../textTime";
import type { ActFillPick, ActFillView } from "../../types";
import { done, isFail, lockWorld, onceDoor, refuse, type Raw } from "../common";
import { faceOf } from "../../bag";
import { sendFaces } from "../live";
import { sysLine } from "../lines";
import { peekRoom } from "../rooms";
import { loadSheets, saveSheets } from "../sheet";

/**
 * GM 쪽의 [행동 횟수 채우기](W5-③-가 · 확정 2026-12-20 · D11-W5-3 2장 ④ · 14장 — GM 모드의 대화창 + 메뉴. GM 도구 전체는 W9-⑤).
 *
 * - 누가: GM 쪽(공동 GM 포함)만 · 준비 중 세계 = 거절 · 완결한 세계 = 막힘(진행 강제 종료와 같은 권한 — act.fill).
 * - 누구를: 이 방의 캐릭터 가운데 고른 사람(하나 · 여럿) 또는 세계의 살아 있는 캐릭터 모두.
 * - 얼마나: 종류마다 n번(쓴 수에서 빼요 — 하루 끝을 못 넘어요) 또는 가득.
 * - 세계 줄을 잠가요(나눠 쥐는 다른 문이 모두 기다려요) — 그래서 캐릭터를 하나씩 잠그지 않아도 같이 바뀌는 일이 없어요.
 * - 바뀐 캐릭터가 든 열린 방마다 숫자 없는 한 줄(P5) · 손댄 기록.
 */

const ALL_FULL: ActFillPick = { chars: "all", add: Object.fromEntries(ACTS.map((k) => [k, "full"])) };

/** 들어온 고르기 — 이상하면 null */
function readPick(raw: unknown): ActFillPick | null {
  if (raw === undefined) return ALL_FULL; // 옛 부르는 곳(세계 · 번호표만) = 모두 가득
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Raw;
  const chars = r.chars === "all" ? "all" : Array.isArray(r.chars) && r.chars.length >= 1 && r.chars.length <= TIME.fillPick && r.chars.every(isIdLike) ? [...new Set(r.chars as string[])] : null;
  if (!chars) return null;
  if (!r.add || typeof r.add !== "object" || Array.isArray(r.add)) return null;
  const add: ActFillPick["add"] = {};
  for (const [k, n] of Object.entries(r.add as Raw)) {
    if (!isAct(k)) return null;
    if (n === "full") add[k] = "full";
    else if (Number.isInteger(n) && (n as number) >= 1 && (n as number) <= TIME.fillMax) add[k] = n as number;
    else return null;
  }
  return Object.keys(add).length ? { chars, add } : null;
}

export const w_act_fill = defineDoor<{ world: unknown; pick: ActFillPick | null; key: unknown }, { n: number }>({
  name: "w_act_fill",
  mode: "write",
  open: "signed_in",
  // (세계, 고르기, 번호표) — 고르기 없이 (세계, 번호표)면 모두 가득
  input: (args) => {
    const pick = readPick(args.length >= 3 ? args[1] : undefined);
    return pick ? { ok: true, value: { world: args[0], pick, key: args.length >= 3 ? args[2] : args[1] } } : { ok: false, fail: invalid("pick") };
  },
  run: (ctx, input) =>
    onceDoor<{ n: number }>(ctx, "w_act_fill", input.key, async () => {
      const { tx, viewer: v, now } = ctx;
      const w = await lockWorld(ctx, input.world);
      if (isFail(w)) return w;
      const can = worldCan(v, "act.fill", w.t);
      if (can.result !== "ok") return refuse(can);
      const pick = input.pick!;
      const alive = ((await tx`select id, name from app.w_characters where world_id = ${w.id} and state = 'ok' and owner_id is not null and body <> 'dead' order by id`) as unknown as Raw[]);
      const ids = pick.chars === "all" ? alive.map((r) => r.id as string) : pick.chars;
      // 고른 캐릭터는 이 세계의 살아 있는 캐릭터만(남의 세계 · 사망 · 기다리는 캐릭터 = 값이 틀림)
      if (pick.chars !== "all" && ids.some((id) => !alive.some((r) => r.id === id))) return invalid("chars");
      const l = await loadSheets(tx, w.id, ids, now);
      const after = new Map<string, Sheet>(l.now);
      const filled: string[] = [];
      for (const [id, s] of l.now) {
        let t = s;
        for (const [k, n] of Object.entries(pick.add) as [ActKind, number | "full"][]) t = giveAct(t, k, n);
        if (t === s) continue;
        after.set(id, t);
        filled.push(id);
      }
      if (filled.length) {
        const moved = await saveSheets(tx, w.id, l.before, after, now);
        await sendFaces(tx, moved.map((id) => {
          const s = after.get(id)!;
          return { id, face: faceOf(s, l.w.kit, l.w.rules), stats: s.stats, traits: s.traits, dead: !s.alive };
        }));
        const rows = (await tx`
          select rc.room_id, rc.character_id from app.w_room_chars rc join app.w_rooms r on r.id = rc.room_id
           where r.world_id = ${w.id} and r.done_at is null and rc.character_id = any(${filled}) order by rc.room_id, rc.added_at, rc.character_id`) as unknown as Raw[];
        const byRoom = new Map<string, string[]>();
        for (const x of rows) byRoom.set(x.room_id as string, [...(byRoom.get(x.room_id as string) ?? []), x.character_id as string]);
        for (const [room, chars] of byRoom)
          await sysLine(tx, room, now, pick.chars === "all" ? TT.fillLine : TT.fillLineSome(chars.map((c) => (alive.find((r) => r.id === c)?.name as string) ?? "")));
      }
      await tx`insert into app.w_gm_log (id, world_id, at, actor_id, what, data) values (${newId()}, ${w.id}, ${now}::timestamptz, ${v.id}, 'act_fill', ${tx.json({ n: filled.length, all: pick.chars === "all", add: pick.add } as never)})`;
      return done({ n: filled.length });
    }),
});

/** (GM 쪽) 채우기 창 — 이 방의 캐릭터와 남은 수 · 셀 종류와 하루 끝 · 세계의 살아 있는 캐릭터 수. 주인 · GM 쪽만 보는 값이라 GM 쪽에게만(P5) */
export const w_act_view = defineDoor<{ room: unknown }, ActFillView>({
  name: "w_act_view",
  mode: "read",
  open: "signed_in",
  reads: "server",
  input: (args) => ({ ok: true, value: { room: args[0] } }),
  run: async (ctx, { room }) => {
    const { tx, viewer: v, now } = ctx;
    const r = await peekRoom(ctx, room);
    if (isFail(r)) return r;
    if (!gmSide(r.w.t.seat)) return NOT_FOUND;
    const can = worldCan(v, "act.fill", r.w.t);
    if (can.result !== "ok") return can.result === "hidden" ? NOT_FOUND : refuse(can);
    const here = r.chars.filter((c) => c.owner !== null && c.body !== "dead");
    const l = await loadSheets(tx, r.w.id, here.map((c) => c.id), now);
    const on = (k: ActKind) => l.w.sys[ACT_SYS[k]] === true;
    const kinds = ACTS.filter((k) => on(k) && l.w.rules.acts[k] > 0).map((k) => ({ k, max: l.w.rules.acts[k] }));
    const [n] = (await tx`select count(*)::int as n from app.w_characters where world_id = ${r.w.id} and state = 'ok' and owner_id is not null and body <> 'dead'`) as unknown as Raw[];
    return done({
      kinds,
      room: here.flatMap((c) => {
        const s = l.now.get(c.id);
        return s ? [{ id: c.id, name: c.name, acts: actsView(s, l.w.kit, on) }] : [];
      }),
      world: Number(n?.n ?? 0),
    });
  },
});
