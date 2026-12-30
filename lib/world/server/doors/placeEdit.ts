import "server-only";
import { defineDoor, invalid } from "@/lib/server/door";
import { isIdLike, newId } from "@/lib/server/ids";
import { worldCan } from "../../can";
import { checkField, sameValue, worldNameKey } from "../../input";
import { LIST_VIEW, PLACE, WORLD_SIZE } from "../../limits";
import { checkPlace, placeBaseCtx, placeBlocks, type PlaceWorld } from "../../placeEdit/check";
import { areaOf, linksOf, placeDataOf, placeDefOf, placePics, placeUsesIn, type MapSet, type PlaceBase, type PlaceOpen, type PlaceProblem, type PlacePut, type PlaceSave, type PlaceSaved, type PlaceUses } from "../../placeEdit/form";
import { lineText } from "../../text-clean";
import { PE } from "../../textPlaceEdit";
import { LT } from "../../textList";
import { done, isFail, lockWorld, onceDoor, refuse, type Raw } from "../common";
import { sendRoomNews } from "../live";
import { attachDesignPic, attachMatPic, dropSpareDesignPics, dropSpareMatPics } from "../pics";
import { loadPlaceBase, placeUsesOut, usedOut } from "../placeEdit";
import { mapRule } from "../mapSet";
import { noteEdit } from "../recent";
import { gmPeek } from "./lists";

/**
 * 장소 · 지도 편집(W9-③ · 시안 11-5 · D6c 3장 · D11-W9-3) — **세 문 모두 그 세계의 GM · 공동 GM만**(Y200). 참여자에게는 덜 채운 장소 · 조건 · 플래그가 통째로 "없는 것처럼"이에요.
 *
 * - 저장은 바뀐 장소만, **전부 되거나 전부 안 돼요.** 합치는 단위는 장소 하나(고친 차례 번호 `rev`) — 목록 관리(doors/lists.ts)와 같은 약속이에요. 지도 · 공통은 한 묶음.
 * - 서버가 화면과 같은 함수(placeEdit/check.ts)로 다시 검사해요. 다른 세계 · 다른 겹의 연결 · 범위 밖의 값 = 〈고칠 것〉으로 거절(Y201).
 * - 지우기: 쓰는 곳 · 대화방 · 지어 둔 시설이 있으면 막아요(Y202). 세계 줄을 잠근 채라 그사이 방이 들어올 수 없어요(R60).
 */
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
const TMP = /^tmp-[a-z0-9]{4,24}$/;

export const w_place_base = defineDoor<{ id: unknown }, PlaceBase>({
  name: "w_place_base",
  mode: "read",
  reads: "server",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, { id }) => {
    const w = await gmPeek(ctx, id);
    if (isFail(w)) return w;
    const [p] = (await ctx.tx`select rules from app.w_world_private where world_id = ${w.id}`) as unknown as Raw[];
    return done(await loadPlaceBase(ctx.tx, w.id, p?.rules));
  },
});

/** 쓰는 곳 가운데 장소 표 밖의 것(장소끼리의 것은 화면이 이미 다 가지고 있어요) */
export const w_place_uses = defineDoor<{ id: unknown; place: string }, PlaceUses>({
  name: "w_place_uses",
  mode: "read",
  reads: "server",
  open: "signed_in",
  input: (args) => (isIdLike(args[1]) ? { ok: true, value: { id: args[0], place: args[1] as string } } : { ok: false, fail: invalid("place") }),
  run: async (ctx, { id, place }) => {
    const w = await gmPeek(ctx, id);
    if (isFail(w)) return w;
    const [r] = (await ctx.tx`select 1 from app.w_places where id = ${place} and world_id = ${w.id}`) as unknown as Raw[];
    return done(r ? await placeUsesOut(ctx.tx, w.id, place) : { refs: [], rooms: 0, built: 0, run: 0 });
  },
});

type In = { id: unknown; save: Required<Pick<PlaceSave, "items" | "flags">> & { map: { from: unknown; to: MapSet } | null }; key: unknown };
function readIn(args: readonly unknown[]): In | null {
  const r = obj(args[1]);
  const [items, flags] = [r.items ?? [], r.flags ?? []];
  if (!Array.isArray(items) || !Array.isArray(flags) || items.length > LIST_VIEW.save || flags.length > LIST_VIEW.save) return null;
  const ids = new Set<string>();
  const fresh = (id: unknown): id is string => isIdLike(id) && !ids.has(id as string) && !!ids.add(id as string);
  const out: PlacePut[] = [];
  for (const x of items.map(obj)) {
    const [id, rev] = [x.id, x.rev];
    if (!fresh(id) || typeof rev !== "number" || !Number.isInteger(rev) || rev < 0 || (rev === 0) !== TMP.test(id)) return null;
    if (rev === 0 && x.del === true) continue; // 만들었다가 지운 것
    out.push({ id, n: typeof x.n === "string" ? x.n : "", isArea: x.isArea === true, d: obj(x.d), rev, draft: x.draft === true, ...(x.del === true ? { del: true as const } : {}) });
  }
  const fl: { id: string; n: string }[] = [];
  for (const x of flags.map(obj)) {
    const n = lineText(x.n, WORLD_SIZE.flagName);
    if (!fresh(x.id) || !TMP.test(x.id) || !n) return null;
    fl.push({ id: x.id, n });
  }
  const map = r.map === undefined ? null : checkField("map", obj(r.map).to);
  if (r.map !== undefined && !map) return null;
  return out.length || fl.length || map ? { id: args[0], save: { items: out, flags: fl, map: map ? { from: obj(r.map).from, to: map.value } : null }, key: args[2] } : null;
}
/** 내용 안의 임시 번호를 새 번호로 */
function swap(x: unknown, ids: ReadonlyMap<string, string>): unknown {
  if (typeof x === "string") return ids.get(x) ?? x;
  if (Array.isArray(x)) return x.map((v) => swap(v, ids));
  return x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, swap(v, ids)])) : x;
}

export const w_place_save = defineDoor<In, PlaceSaved>({
  name: "w_place_save",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const v = readIn(args);
    return v ? { ok: true, value: v } : { ok: false, fail: invalid("items") };
  },
  run: (ctx, input) =>
    onceDoor<PlaceSaved>(ctx, "w_place_save", input.key, async () => {
      const { tx, viewer: v, now } = ctx;
      const w = await lockWorld(ctx, input.id);
      if (isFail(w)) return w;
      const a = worldCan(v, "world.config", w.t);
      if (a.result !== "ok") return refuse(a);
      const [p] = (await tx`select rules from app.w_world_private where world_id = ${w.id} for update`) as unknown as Raw[];
      const rules = obj(p?.rules);
      const base = await loadPlaceBase(tx, w.id, rules);
      const had = new Map(base.places.map((x) => [x.id, x]));
      const { items: puts, flags, map } = input.save;

      // ① 그사이 남이 바꾼 것 — 하나라도 있으면 아무것도 저장하지 않아요
      const clash = puts.flatMap((x) => {
        const r = had.get(x.id);
        if (!x.rev || r?.rev === x.rev) return [];
        return !r && x.del ? [] : [{ id: x.id, now: r ?? null }];
      });
      const mapNow = base.map;
      const mapClash = map && !sameValue(mapNow, map.from) && !sameValue(mapNow, map.to);
      if (clash.length || mapClash) return done({ saved: false as const, clash, ...(mapClash ? { map: mapNow } : {}), problems: [] });

      // ② 새 번호를 매기고, 고친 것까지 얹은 세계로 화면과 같은 검사
      const ids = new Map([...puts.filter((x) => !x.rev), ...flags].map((x) => [x.id, newId()]));
      const items = puts.map((x) => ({ ...x, tmp: x.id, id: ids.get(x.id) ?? x.id, d: swap(x.d, ids) as Raw }));
      const dels = items.filter((x) => x.del && had.has(x.id));
      const keep = items.filter((x) => !x.del);
      const gone = new Set(dels.map((x) => x.id));
      const edited = new Map(keep.map((x) => [x.id, x]));
      const open = (x: PlaceOpen): PlaceOpen => ({ id: x.id, n: x.n, isArea: x.isArea, d: x.d, rev: x.rev, draft: x.draft });
      const list: PlaceOpen[] = [...base.places.filter((x) => !gone.has(x.id)).map((x) => (edited.has(x.id) ? open(edited.get(x.id)!) : x)), ...keep.filter((x) => !x.rev).map(open)];
      const problems: PlaceProblem[] = [];
      const newFlags = flags.map((f) => ({ id: ids.get(f.id)!, n: f.n }));
      const taken = new Set(base.base.flags.map((f) => worldNameKey(f.n)));
      for (const f of flags) if (taken.has(worldNameKey(f.n)) || flags.some((g) => g !== f && worldNameKey(g.n) === worldNameKey(f.n))) problems.push({ id: f.id, k: "n", why: LT.why.taken });
      if (base.base.flags.length + flags.length > WORLD_SIZE.flags) problems.push({ id: "", k: "", why: LT.why.full });
      const next: MapSet = map ? { ...mapNow, ...map.to, start: (swap(map.to.start, ids) as string) ?? "" } : mapNow;
      const sys = base.base.sys;
      const world: PlaceWorld = { list, ways: base.ways, opened: new Set(base.opened), mapOn: sys.map, linkOnly: !sys.map || next.linkOnly };
      const c = placeBaseCtx(base.base, list, newFlags);
      // 방이 있는 장소 — 그 장소나 그 장소가 든 지역이 덜 채움이 되면 그 방이 갈 곳을 잃어요
      const rooms = new Set(((await tx`select distinct place_id from app.w_rooms where world_id = ${w.id} and place_id is not null`) as unknown as Raw[]).map((r) => r.place_id as string));
      const off = new Set(list.filter((x) => x.draft).map((x) => x.id));
      const lost = (x: PlaceOpen) => (off.has(x.id) && rooms.has(x.id)) || (x.isArea ? off.has(x.id) && list.some((y) => areaOf(y) === x.id && rooms.has(y.id)) : off.has(areaOf(x)) && rooms.has(x.id));
      const good = keep.map((x) => {
        const was = had.get(x.id);
        const say = (k: string, why: string) => void problems.push({ id: x.tmp, k, why });
        if (was && was.isArea !== x.isArea) say("", LT.why.choice);
        const got = checkPlace(open(x), c, world);
        for (const f of placeBlocks(got.faults, x.draft)) say(f.k, f.why);
        if (lost(open(x))) say("", PE.why.rooms);
        return { ...x, n: got.n, d: got.d };
      });
      if (list.length > PLACE.max && keep.some((x) => !x.rev)) problems.push({ id: keep.find((x) => !x.rev)!.tmp, k: "", why: PE.why.over });
      const start = next.start ? list.find((x) => x.id === next.start) : undefined;
      if (map && next.start && (!start || start.isArea || areaOf(start) || start.draft)) problems.push({ id: "", k: "start", why: LT.why.gone });
      if (problems.length) return done({ saved: false as const, clash: [], problems });

      // ③ 쓰기 — 플래그 → 지역 → 안쪽 장소(지역 줄이 먼저 있어야 해요) → 연결
      for (const f of newFlags) await tx`insert into app.w_flag_defs (id, world_id, name, scope, ord) values (${f.id}, ${w.id}, ${f.n}, 'world', (select coalesce(max(ord), 0) + 1 from app.w_flag_defs where world_id = ${w.id}))`;
      const labs = new Map(((await tx`select id, data ->> 'lab_key' as k from app.w_places where world_id = ${w.id} and id = any(${good.map((x) => x.id)}) and data ? 'lab_key'`) as unknown as Raw[]).map((r) => [r.id as string, r.k as string]));
      for (const x of [...good].sort((l, r) => Number(r.isArea) - Number(l.isArea))) {
        const mine = new Set(had.get(x.id) ? placePics(had.get(x.id)!).map((f) => f.file) : []);
        let bad = "";
        for (const f of placePics(x)) if (!bad && !mine.has(f.file) && !(await attachMatPic(tx, v.id!, w.id, f.file, x.id))) bad = f.k;
        if (bad) {
          problems.push({ id: x.tmp, k: bad, why: LT.why.pic });
          continue;
        }
        const def = placeDefOf(x);
        const data = tx.json({ ...placeDataOf(x), ...(labs.has(x.id) ? { lab_key: labs.get(x.id) } : {}) } as never);
        if (x.rev) await tx`update app.w_places set name = ${def.name}, kind = ${def.kind}, data = ${data}, area_id = ${def.area}, rev = rev + 1, updated_at = ${now}::timestamptz where id = ${x.id} and world_id = ${w.id}`;
        else
          await tx`
            insert into app.w_places (id, world_id, name, kind, ord, data, is_area, area_id, created_at, updated_at)
            values (${x.id}, ${w.id}, ${def.name}, ${def.kind}, (select coalesce(max(ord), 0) + 1 from app.w_places where world_id = ${w.id}), ${data}, ${x.isArea}, ${def.area}, ${now}::timestamptz, ${now}::timestamptz)`;
      }
      if (problems.length) return invalid("pic"); // 여기까지 쓴 것도 통째로 없던 일
      if (good.length) {
        await tx`delete from app.w_place_links where world_id = ${w.id} and a = any(${good.map((x) => x.id)})`;
        const rows = good.flatMap((x) => linksOf(x).map((l) => ({ world_id: w.id, a: x.id, b: l.p, dir: l.d })));
        if (rows.length) await tx`insert into app.w_place_links ${tx(rows, "world_id", "a", "b", "dir")}`;
        // 지역이 바뀐 장소로 이어 온 길은 겹이 달라져서 빠져요(D6c — 다른 겹끼리는 못 이어요)
        await tx`
          delete from app.w_place_links l using app.w_places a, app.w_places b
           where l.world_id = ${w.id} and a.id = l.a and b.id = l.b and a.area_id is distinct from b.area_id and (l.a = any(${good.map((x) => x.id)}) or l.b = any(${good.map((x) => x.id)}))`;
      }
      if (map) {
        if (next.pic && !(await attachDesignPic(tx, v.id!, w.id, next.pic.file, "map"))) return invalid("pic");
        await tx`update app.w_world_private set rules = ${tx.json({ ...rules, map: mapRule(rules, next) } as never)} where world_id = ${w.id}`;
        await dropSpareDesignPics(ctx, w.id, "map", next.pic?.file ?? null);
      }

      // ④ 지우기 — 위의 고친 것이 들어간 뒤에 봐요(쓰던 곳을 같이 고쳤으면 지울 수 있게)
      const left = list.map((x) => (edited.has(x.id) ? { ...x, d: good.find((g) => g.id === x.id)!.d } : x));
      const used: string[] = [];
      for (const x of dels) if (placeUsesIn(x.id, left, next.start).length || usedOut(await placeUsesOut(tx, w.id, x.id))) used.push(`used:${x.id}`);
      if (used.length) return invalid(...used);
      // 안쪽 장소 먼저(지역 줄을 가리키는 동안은 지역을 못 지워요)
      for (const area of [false, true]) {
        const cut = dels.filter((x) => had.get(x.id)!.isArea === area).map((x) => x.id);
        if (cut.length) await tx`delete from app.w_places where world_id = ${w.id} and id = any(${cut})`;
      }

      // ⑤ 뒷정리 — 안 쓰는 그림 · 최근 고친 것 · 보고 있는 화면이 새로 받게
      await dropSpareMatPics(ctx, w.id, items.map((x) => x.id), good.flatMap((x) => placePics(x).map((f) => f.file)));
      await noteEdit(tx, w.id, v.id!, "place", [...items.map((x) => (x.del ? (had.get(x.id)?.n ?? "") : (good.find((g) => g.id === x.id)?.n ?? x.n))), ...(map ? ["cfg:map"] : []), ...newFlags.map((f) => `flag:${f.n}`)].slice(0, LIST_VIEW.note), now);
      await sendRoomNews(tx, { world: w.id });
      return done({ saved: true as const, ids: Object.fromEntries(ids) });
    }),
});
