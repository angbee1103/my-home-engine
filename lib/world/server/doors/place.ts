import "server-only";
import { NOT_FOUND, defineDoor, invalid, type DoorCtx } from "@/lib/server/door";
import type { Fail } from "@/lib/data/types";
import { isIdLike } from "@/lib/server/ids";
import { memberish } from "@/lib/auth/can";
import { gmSide, worldCan, type WorldReason } from "../../can";
import { costText, gaugeNames, layerOf, linked, pinLookOf, startOf, type PlaceDef } from "../../engine/places";
import { ACT_SYS, type ActKind } from "../../engine/acts";
import { effectLater } from "../../engine/apply";
import { validEffect } from "../../engine/valid";
import { TT, placeFxFace } from "../../textTime";
import { mapMove, moveWhy, type MoveFail } from "../../engine/run";
import type { MapFace, PlaceFace, PlacesView } from "../../types";
import { done, isFail, onceDoor, peekWorld, stop, type Raw } from "../common";
import { loadBoard, lockRun, saveBoard } from "../board";
import { lookFrom, nearCheck, placeSet, seenRooms, seerFor, type PlaceSet } from "../places";
import { newId } from "@/lib/server/ids";
import { peekRoom, type RoomLock } from "../rooms";
import { whereIs } from "../where";
import { settle } from "../../engine/run";

/**
 * 장소 · 지도 이동의 문(W5-① · 시안 10-13 지도 탭 · D11 9장 · D11-W5-1 4장 · 5장).
 * - w_places(읽기 · 서버 그대로) = 보이는 장소의 겉. 장소 표는 아무도 직접 못 읽어서(Y66) 서버가 읽고 엔진의 셈으로 걸러 줘요(Y65).
 * - w_move(쓰기) = 방째 옮기기. 권한(방을 만든 사람 · GM 쪽 — room.move) → 방 잠금 → 볼 때 계산 → 엔진의 지도 이동(막힘이면 흔적 없음 · Y67).
 */

/** 엔진이 막은 까닭 → 문의 답(WorldReason) — 없는 · 볼 수 없는 장소는 "없음"과 같은 답 */
export function moveFail(f: MoveFail): Fail {
  if (f.why === "place_gone") return NOT_FOUND;
  const why: Record<Exclude<MoveFail["why"], "place_gone">, WorldReason> = {
    room_busy: "room_busy", move_busy: "move_busy", timer_lock: "timer_lock", char_stun: "char_stun", not_in_room: "not_in_room",
    place_q: "place_q", same_place: "same_place", no_link: "no_link", place_locked: "place_locked", cost: "move_cost",
    area_exit: "area_exit", area_inside: "area_inside", area_empty: "area_empty",
  };
  return stop(why[f.why]);
}
const faceGo = (f: { ok: true } | MoveFail): PlaceFace["go"] => (f.ok ? "ok" : f.why === "place_gone" ? null : (moveFail(f).reason as WorldReason));

/** 그 장소에 내가 볼 수 있는 열린 방 수 */
async function roomsAt(ctx: DoorCtx, world: string, gm: boolean): Promise<Map<string, number>> {
  const { tx, viewer: v, now } = ctx;
  const seen = new Set(gm ? [] : await seenRooms(tx, world, v.id, now));
  const rows = (await tx`
    select r.id, r.place_id, r.mode, app.w_place_open2(p.data, p.area_id, a.data, a.is_area) as open,
           exists (select 1 from app.w_room_chars rc join app.w_characters c on c.id = rc.character_id where rc.room_id = r.id and c.owner_id = ${v.id ?? ""}) as mine
      from app.w_rooms r join app.w_places p on p.id = r.place_id left join app.w_places a on a.id = p.area_id
     where r.world_id = ${world} and r.done_at is null`) as unknown as Raw[];
  const out = new Map<string, number>();
  for (const r of rows)
    if (gm || r.mine === true || (r.mode === "all" && (r.open === true || seen.has(r.id as string)))) out.set(r.place_id as string, (out.get(r.place_id as string) ?? 0) + 1);
  return out;
}

/** 새 방을 열 수 있는 장소 — 내 살아 있는 캐릭터마다 지금 있는 장소(아직 아무 방에도 없으면 처음 장소). GM 쪽은 보이는 장소 모두 */
async function openPlaces(ctx: DoorCtx, world: string, set: PlaceSet, gm: boolean): Promise<PlacesView["open"]> {
  const { tx, viewer: v } = ctx;
  const mine = v.id
    ? ((await tx`select id, name from app.w_characters where world_id = ${world} and owner_id = ${v.id} and state = 'ok' and body <> 'dead' order by approved_at, id`) as unknown as Raw[])
    : [];
  const at = await whereIs(tx, world, mine.map((c) => c.id as string), set);
  const by = new Map<string, string[]>();
  for (const c of mine) {
    const p = at.get(c.id as string)?.place;
    if (p) by.set(p, [...(by.get(p) ?? []), c.id as string]);
  }
  const list = gm ? set.list.filter((p) => p.pin.m !== "none" || by.has(p.id)) : set.list.filter((p) => by.has(p.id));
  return list.map((p) => ({ id: p.id, name: p.name, chars: by.get(p.id) ?? [] }));
}

export const w_places = defineDoor<{ world: unknown; room: unknown; layer: unknown; asChar: boolean }, PlacesView>({
  name: "w_places",
  mode: "read",
  open: "anyone",
  // 장소 · 연결 · 횟수 · 흐름은 아무도 직접 못 읽는 표라 서버 그대로 읽고, 보이는 장소의 겉만 골라 줘요(Y65 · Y66)
  reads: "server",
  // layer = 보고 싶은 겹(W5-② — 바깥 지도 "" · 지역 번호). 안 보내면 이 방의 장소가 있는 겹
  // mode = "char"면 GM 쪽도 참여자처럼 봐요(캐릭터 모드 — D11-W5-3 14장)
  input: (args) => ({ ok: true, value: { world: args[0], room: args[1] ?? null, layer: args[2] ?? null, asChar: args[3] === "char" } }),
  run: async (ctx, input) => {
    const { tx, viewer: v, now } = ctx;
    const w = await peekWorld(ctx, input.world);
    if (isFail(w)) return w;
    if (worldCan(v, "world.enter", w.t).result !== "ok") return NOT_FOUND;
    // 캐릭터 모드(asChar)면 GM 쪽도 참여자가 보는 지도 그대로(D11-W5-3 14장)
    const gm = gmSide(w.t.seat) && memberish(v) && !input.asChar;
    // 서로 기다릴 것 없는 물음은 한 번에(W5-③-나 · D11-W5-3 15장 — 지도 문이 시험용 홈에서 약 0.5초였어요)
    const [set, counts, r] = await Promise.all([placeSet(tx, w.id), roomsAt(ctx, w.id, gm), input.room === null ? Promise.resolve(null) : peekRoom(ctx, input.room, w)]);
    const off: PlacesView = { on: false, room: null, move: null, linkOnly: false, list: [], open: [], with: [], visited: [] };
    if (!set.list.length) return done(off);
    const linkOnly = !set.sys.map || set.map.linkOnly;
    if (r === null) {
      // 새 방 창 — 내가 열 수 있는 장소만(겉은 이름뿐)
      return done({ ...off, on: true, linkOnly, open: await openPlaces(ctx, w.id, set, gm) });
    }
    if (isFail(r)) return r;
    if (r.w.id !== w.id) return NOT_FOUND;
    const inRoom = v.id !== null && r.chars.some((c) => c.owner === v.id);
    // 보는 눈: GM 쪽 · 그 방에 든 사람 = 그 방의 캐릭터로(방 지도) / 그 밖(구경 · 관전) = 좁은 쪽(Y5)
    const eyes = gm || inRoom ? r.chars.filter((c) => c.owner !== null && c.body !== "dead").map((c) => c.id) : [];
    const may = worldCan(v, "room.move", { ...w.t, made: r.made, by_gm: r.by_gm, done: r.done });
    const hereP = r.place ? set.by.get(r.place) : undefined;
    // 보는 겹(W5-② · D6c 4장 6): GM 쪽은 어느 겹이든 · 그 밖은 바깥 지도와 이 방이 든 지역만(다른 지역의 안은 들어가야 보여요)
    const hereLayer = hereP ? layerOf(hereP) : null;
    const want = input.layer === "" ? null : typeof input.layer === "string" && set.by.get(input.layer)?.isArea ? input.layer : input.layer === null ? hereLayer : null;
    const layer = gm || want === null || want === hereLayer ? want : null;
    // 지도 그림 — 바깥은 세계의 한 장 · 지역 안은 그 지역의 것(W9-③)
    const picId = !set.sys.map ? null : layer === null ? set.look.pic : (set.by.get(layer)?.areaMap ?? null);
    const [x, near, mkRows, picRows] = await Promise.all([
      may.result === "ok" ? loadBoard(ctx, r, false) : Promise.resolve(null),
      nearCheck(tx, w.id, set, v.id, hereP),
      tx`select visited from app.w_room_marks where room_id = ${r.id}`,
      picId ? tx`select 1 from app.files where id = ${picId} and world_id = ${w.id} and (state, w_ref) = (${layer === null ? "w_design" : "w_mat"}, ${layer ?? "map"})` : Promise.resolve([]),
    ]);
    // 판을 실었으면 그 캐릭터 한 벌(방의 캐릭터 전부 — 보는 눈은 그 안)을 다시 안 읽어요
    const seer = await seerFor(tx, w.id, eyes, [r.id], now, x?.l);
    if (x) {
      x.b.places = set.by; // 지역 · 나갈 수 있는 곳을 셈하려고 세계의 장소 전부(W5-②)
      settle(x.b, x.l.w.kit); // 볼 때 계산(적지 않아요 — 보여 줄 모습만)
    }
    const roomWhy = x ? moveWhy(x.b, x.l.w.kit, undefined, set.links, linkOnly, gm) : null;
    // 장소 효과의 겉(W5-③-가 — 보이는 장소만 · 언제 · 무엇) · 행동 횟수 비용은 그 시스템이 켜진 세계에서만
    const actOn = (k: ActKind) => set.sys[ACT_SYS[k]] === true;
    const fxOf = (p: PlaceDef | undefined): { fx?: { when: string; text: string }[] } => {
      if (!p?.eff.on || p.isArea) return {};
      const w = { stats: seer.l.w.rules.stats, traits: seer.l.w.rules.traits, bars: seer.l.w.rules.bars };
      const list = p.eff.list.flatMap((raw) => {
        const got = validEffect(raw, { ctx: "place" }, w);
        return got.ok && !effectLater(got.value) ? [placeFxFace(got.value, seer.l.w.rules)] : [];
      });
      return list.length ? { fx: list } : {};
    };
    const look = (p: PlaceDef) => (p.id === r.place ? "yes" : lookFrom(seer, p, eyes, r.id, r.chars.length, r.place, eyes.length === 0, set.by));
    // 연결된 곳만 지도에(D11 9-5 · Y7): 바깥은 세계 설정 · 지역 안은 그 지역의 칸. 지금 장소 + 이어진 곳 + 내 방이 있는 곳만(이름도 안 보내요)
    const nearOnly = layer === null ? set.map.nearOnly : set.by.get(layer)?.nearOnly === true;
    const inner = (a: PlaceDef) => set.list.filter((p) => p.area === a.id && (gm || look(p) === "yes")).length;
    // 지도 핀(W5-③-나) — 핀을 안 찍은 장소는 없음 · "?"는 자리만(색 · 모양은 종류를 알려 줘서 안 보내요)
    const pinOf = (p: PlaceDef, q: boolean): Pick<PlaceFace, "pin"> => {
      if (p.pin.m === "none") return {};
      const l = q ? null : pinLookOf(p, set.look.pins);
      return { pin: { x: p.pin.x, y: p.pin.y, c: l?.c ?? null, s: l?.s ?? null, z: q ? 100 : p.pin.z } };
    };
    const list = set.list.flatMap((p): PlaceFace[] => {
      if (layerOf(p) !== layer) return [];
      // 지역 줄은 그 안에 있어도 "지금 이 방"으로 보이되, 누르면 처음 장소로 옮길 수 있어요
      const here = p.id === r.place || (p.isArea && hereP?.area === p.id);
      const seen = look(p);
      const far = !near(p);
      const areaFace = p.isArea ? { area: { inner: inner(p), start: startOf(p, set.by)?.name ?? null } } : {};
      const extra = { ...areaFace, ...(p.area ? { exit: p.canExit } : {}) };
      // GM 비상구(D11-W5-1 11장): GM 쪽은 모든 장소를 이름째 보고, 검사 없이 옮겨요 — 플레이어에게 어떻게 보이는지만 꼬리표로
      if (gm) {
        const why = x ? moveWhy(x.b, x.l.w.kit, p, set.links, linkOnly, true) : null;
        return [{
          id: p.id, name: p.name, kind: p.kind, here, text: p.text, when: p.when,
          go: here && !p.isArea ? null : why ? faceGo(why) : null, lock: null, cost: "", lack: [],
          rooms: roomsIn(p, counts, set.list), near: nearFrom(p, hereP, set.links), seen, ...extra, ...fxOf(p.isArea ? startOf(p, set.by) : p), ...(far ? { far: true } : {}), ...(p.kick ? { kick: true } : {}),
          ...pinOf(p, false),
        }];
      }
      if (seen === "no" || far) return [];
      if (seen === "q") return [{ id: p.id, name: null, kind: null, here: false, text: "", when: null, go: may.result === "ok" ? "place_q" : null, lock: null, cost: "", lack: [], rooms: 0, near: false, ...pinOf(p, true) }];
      const why = x ? moveWhy(x.b, x.l.w.kit, p, set.links, linkOnly) : null;
      const dest = p.isArea ? startOf(p, set.by) : p;
      return [{
        id: p.id, name: p.name, kind: p.kind, here, text: dest?.text ?? "", when: dest?.when ?? null,
        go: here && !p.isArea ? null : why ? faceGo(why) : null,
        lock: why && !why.ok && why.why === "place_locked" ? why.msg || null : null,
        cost: dest ? costText(dest, x?.b.coin ?? "", (id) => x?.l.w.kit.item(id)?.n ?? "아이템", actOn, x ? gaugeNames(x.l.w.kit) : undefined) : "",
        // 남의 캐릭터의 남은 행동 횟수는 안 보내요(주인 · GM 쪽만 — P5) — "모자람"만(-1)
        lack: why && !why.ok && why.lack
          ? why.lack.map((l) => ({
              name: l.name,
              what: l.k === "coin" ? (x?.b.coin ?? "") : l.k === "act" ? TT.actCost(l.x as ActKind) : l.k === "gauge" && x ? gaugeNames(x.l.w.kit)(l.x) : (x?.l.w.kit.item(l.x)?.n ?? "아이템"),
              have: l.k === "act" && r.chars.find((c) => c.id === l.id)?.owner !== v.id ? -1 : l.have,
              need: l.need,
            }))
          : [],
        ...fxOf(dest),
        rooms: roomsIn(p, counts, set.list),
        near: nearFrom(p, hereP, set.links),
        ...extra, ...(why && !why.ok && why.why === "area_exit" && why.msg ? { exits: why.msg } : {}),
        ...pinOf(p, false),
      }];
    });
    // 지도 그림(그 겹의 지도 그림 파일이 있을 때만 — 없거나 지워졌으면 자동 지도) · 자동 지도의 선(보이는 핀끼리만 — D11 9-5)
    const pic = picId && (picRows as unknown as Raw[]).length ? { file: picId } : null;
    const pinned = new Map(list.filter((p) => p.pin).map((p) => [p.id, p]));
    const unk = (p: PlaceFace) => (gm ? p.seen !== "yes" : p.name === null);
    const lines: MapFace["lines"] = pic || !set.sys.map
      ? []
      : set.links.flatMap((l) => {
          const a = pinned.get(l.a);
          const b = pinned.get(l.b);
          return a && b ? [{ a: l.a, b: l.b, one: l.dir === "one", unk: unk(a) || unk(b) }] : [];
        });
    // 방 전체가 막힌 까닭(장소와 상관없는 것 — 진행 중 · 묶임 · 제한시간 · 행동 못 함)은 장소 하나 없이 본 답에서
    const move: PlacesView["move"] = may.result !== "ok" ? null : roomWhy && !roomWhy.ok && roomWhy.why !== "place_gone" ? (moveFail(roomWhy).reason as WorldReason) : "ok";
    const [mk] = mkRows as unknown as Raw[];
    const area = layer ? set.by.get(layer) : undefined;
    return done({
      on: true, room: { id: r.id, place: r.place }, move, linkOnly, list, open: [],
      with: r.chars.filter((c) => c.owner !== null && c.body !== "dead").map((c) => c.name),
      visited: ((mk?.visited as string[] | undefined) ?? []).filter((id) => list.some((p) => p.id === id && p.name !== null)),
      layer, areaName: area?.name ?? null, hereLayer, nearOnly, map: { on: set.sys.map, pic, lines },
      ...(gm ? { gm: true } : {}),
    });
  },
});
/** 그 장소에 내가 볼 수 있는 방 수 — 지역 줄이면 안쪽 장소의 방을 모아요(D6c 2장 · 〈안에 방 N개〉) */
function roomsIn(p: PlaceDef, counts: Map<string, number>, list: readonly PlaceDef[]): number {
  return p.isArea ? list.filter((q) => q.area === p.id).reduce((n, q) => n + (counts.get(q.id) ?? 0), 0) : (counts.get(p.id) ?? 0);
}
/** 이 방의 장소와 이어졌나(겹이 다르면 지역 줄로 셈해요) */
function nearFrom(p: PlaceDef, here: PlaceDef | undefined, links: readonly import("../../engine/places").PlaceLink[]): boolean {
  if (!here) return false;
  const a = layerOf(here) === layerOf(p) ? here.id : here.area;
  return a !== null && linked(links, a, p.id);
}

/** 지도 이동 — place = 갈 곳 · from = 화면이 보고 있던 이 방의 장소(그사이 방이 옮겨졌으면 late) */
export const w_move = defineDoor<{ room: unknown; place: string; from: string | null; key: unknown; asChar: boolean }, { done: true }>({
  name: "w_move",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const from = args[2] ?? null;
    // 누구로(확인 2026-12-20 · D11-W5-3 14장): "char" = GM 쪽이 자기 캐릭터로 옮김(검사 · 비용 · 턴 그대로) · 없거나 "gm" = 지금처럼. 번호표는 늘 맨 끝
    const asChar = args.length >= 5 && args[3] === "char";
    const key = args.length >= 5 ? args[4] : args[3];
    return isIdLike(args[1]) && (from === null || isIdLike(from)) ? { ok: true, value: { room: args[0], place: args[1] as string, from: from as string | null, key, asChar } } : { ok: false, fail: invalid("place") };
  },
  run: (ctx, input) =>
    onceDoor<{ done: true }>(ctx, "w_move", input.key, async () => {
      const { tx, viewer: v } = ctx;
      if (!isIdLike(input.room)) return NOT_FOUND;
      const r = await lockRun(ctx, input.room, false);
      if (isFail(r)) return r;
      const may = worldCan(v, "room.move", { ...r.w.t, made: r.made, by_gm: r.by_gm, done: r.done });
      if (may.result !== "ok") return may.result === "hidden" ? NOT_FOUND : stop(may.reason);
      if (r.place !== input.from) return stop("late");
      const set = await placeSet(tx, r.w.id);
      const to = set.by.get(input.place);
      const dest = to?.isArea ? startOf(to, set.by) : to;
      const x = await loadBoard(ctx, r, true, { items: dest ? dest.cost.rows.filter((c) => c.k === "item").map((c) => c.x) : [] });
      x.b.places = set.by; // 지역 · 나갈 수 있는 곳을 셈하려고 세계의 장소 전부(W5-②)
      const kit = x.l.w.kit;
      settle(x.b, kit);
      // GM 비상구는 GM 모드(시스템 계정으로 말할 때)에서만 — 캐릭터 모드면 참여자와 같은 검사 · 비용 · 턴
      const gm = gmSide(r.w.t.seat) && memberish(v) && !input.asChar;
      // 연결된 곳만 지도에(Y7): 지도에 안 뜬 곳은 없는 곳과 같은 답(GM 비상구는 늘 전부)
      if (!gm && to && !(await nearCheck(tx, r.w.id, set, v.id, r.place ? set.by.get(r.place) : undefined))(to)) return NOT_FOUND;
      const got = mapMove(x.b, kit, to, set.links, !set.sys.map || set.map.linkOnly, gm ? "GM" : byName(r, v.id), gm);
      if (!got.ok) return moveFail(got);
      const bad = await saveBoard(ctx, x);
      if (bad) return bad;
      // GM 비상구는 손댄 기록에(누가 · 어느 방을 · 어디서 어디로)
      if (gm) await tx`insert into app.w_gm_log (id, world_id, at, actor_id, what, data) values (${newId()}, ${r.w.id}, ${ctx.now}::timestamptz, ${v.id}, 'room_move', ${tx.json({ room: r.id, from: input.from, to: input.place } as never)})`;
      return done({ done: true as const });
    }),
});
/** 줄에 적는 옮긴 사람 — 그 방에 든 내 캐릭터(첫 캐릭터) · GM 쪽이면 GM · 그 밖(내 캐릭터가 빠진 내 방)은 "방을 만든 사람" */
function byName(r: RoomLock, me: string | null): string {
  return r.chars.find((c) => c.owner === me && c.body !== "dead")?.name ?? (gmSide(r.w.t.seat) ? "GM" : "방을 만든 사람");
}
export type { PlaceDef };
