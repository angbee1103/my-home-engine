import "server-only";
import { toImageRef } from "@/lib/media/refs";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid } from "@/lib/server/door";
import { isIdLike, newId } from "@/lib/server/ids";
import { GUN_EQ, NO_FACE, barsOr0, outerOf } from "../../bag";
import { healOpts, healSetOf } from "../../battleSet";
import { pairSetOf } from "../../pairs";
import { sparSetOf } from "../../spars";
import { ACT_SYS } from "../../engine/acts";
import { readLists } from "../../items";
import { readRules } from "../../rules";
import type { Outer } from "../../engine/sheet";
import { gmSide, worldCan } from "../../can";
import { readCharPic, statsOf, traitsOf } from "../../char";
import { readSysPic } from "../../input";
import { readSys } from "../../rollRules";
import type { CharBody, RoomMode } from "../../keys";
import { GM_MSG_MAX, MSG_MAX, MSG_PAGE, MSG_PHOTOS, ROOM_LIMITS, UNREAD } from "../../limits";
import { callsIn } from "../../play";
import { bodyText } from "../../text-clean";
import type { CharPic } from "../../char";
import type { CharFace, MsgPage, MsgSent, PlayChar, PlayRoom, PlayView, SpeakAs, WornFace } from "../../types";
import { done, isFail, iso, onceDoor, peekWorld, type Raw } from "../common";
import { addLine, lineCols, lineOf } from "../lines";
import { attachMsgMedia } from "../msgPics";
import { noteLine } from "../roomNotes";
import { lockRoom } from "../rooms";
import { maySpeak, readAs, speak } from "../speak";
import { shownRules } from "./char";
import { readPrefsOf } from "./prefs";
import { labOn } from "../lab";
import { readBgmNow } from "../../bgm";
import { readDayRules, tzFit, tzName } from "../../day";
import { stayFaces } from "../stay";
import { liveFaces } from "../lively";
import { ailFaces } from "../ails";
import { bodyFaces } from "../body";
import { castFaces, skillFaces } from "../skills";
import { memberish } from "@/lib/auth/can";
import { prepPlaces, type PlaceName } from "../places";
import { placeBack } from "../../engine/places";
import type { DoorCtx } from "@/lib/server/door";

/** 방 하나를 읽는 문의 내려가기 전 걸음 — 그 방의 세계에서 볼 수 있는 장소의 방(W5-①) */
export async function roomPrep(ctx: DoorCtx, room: unknown): Promise<Record<string, string>> {
  const [r] = isIdLike(room) ? ((await ctx.tx`select world_id from app.w_rooms where id = ${room}`) as unknown as Raw[]) : [];
  if (!r) return {};
  const w = await peekWorld(ctx, r.world_id as string);
  if (isFail(w)) return {};
  return (await prepPlaces(ctx.tx, w.id, ctx.viewer.id, gmSide(w.t.seat) && memberish(ctx.viewer), ctx.now)).set;
}

/**
 * 플레이 화면의 문(W2-① · D6a 6장 · 9-2 · 9-3) — 화면을 열 때 한 번(w_play) · 방의 글(w_msgs) · 글 보내기(w_msg_send).
 * 읽기 둘은 "그 사람으로 내려가서" 읽어요: 못 읽는 방 · 못 볼 줄은 DB의 읽기 규칙(0023)에서 이미 0줄이에요.
 * 안쪽 읽기 역할에는 쓴 계정 · 방의 차례 번호 칸이 없어서(칸마다 권한) `select *`를 쓰지 않고 칸을 적어요.
 */

/** 거점 · 공동 창고(Y113) · 편지 · 통신 · 성장(W7-③) · 펫(W7-④)은 참여자 · GM 쪽에게만. 유대 · 스킬(W7-⑤)의 유대는 모두가 봐요. 도감(W10-①-가)은 모두에게(구경꾼은 세계관과 공개된 핸드아웃만) · 도감을 끄고 엔딩 수집만 켠 세계면 참여자에게만 */
type PaneOn = PlayView["panes"] & { /** 엔딩 수집을 켰나(도감을 끈 세계에서도 도감창의 엔딩 탭) */ ends: boolean };
const panesFor = ({ ends, ...on }: PaneOn, inside: boolean): PlayView["panes"] => ({ ...on, base: on.base && inside, storage: on.storage && inside, letter: on.letter && inside, comm: on.comm && inside, growth: on.growth && inside, pet: on.pet && inside, dex: on.dex || (ends && inside) });
/** 시스템 계정의 그림 — 고른 그림 · 대표 그림(둘 다 세계를 보는 사람이면 볼 수 있는 겉 그림이에요 — 0019). 대표 그림이 없거나 "기본 마크"면 없음 */
const sysFace = (row: Raw): CharPic | null => {
  const p = readSysPic(row.sys_pic);
  if (!p || p.t === "mark") return null;
  const pic = p.t === "pic" ? toImageRef(row.pic) : null;
  const file = p.t === "file" ? p.file : pic && "file" in pic ? pic.file : null;
  return file ? { file, ...(p.crop ? { crop: p.crop } : {}) } : null;
};

/** 화면을 열 때 한 번에: 세계의 머리 · 규칙 · 캐릭터 · 읽을 수 있는 방 · 못 읽는 방의 자리 */
export const w_play = defineDoor<{ id: unknown }, PlayView>({
  name: "w_play",
  mode: "read",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  // 볼 수 있는 장소의 방 · 방의 위치 줄에 쓸 장소 이름(W5-① — 장소 표는 내려가서는 못 읽어요)
  prep: async (ctx, input, keep) => {
    const w = await peekWorld(ctx, input.id);
    if (isFail(w)) return {};
    const got = await prepPlaces(ctx.tx, w.id, ctx.viewer.id, gmSide(w.t.seat) && memberish(ctx.viewer), ctx.now);
    keep.places = got.names;
    // 장소 효과 "머무는 동안"(W5-③-가) — 걸린 효과의 겉에 얹어요(서버 그대로 읽어 넘겨요)
    keep.stay = await stayFaces(ctx.tx, w.id);
    // 생존 게이지 막대 · 0인 동안의 효과 · 펫 버프(W7-④)도 같은 길로 — 펫의 이름 · 종류는 안 실어요(P5-pet)
    keep.live = await liveFaces(ctx.tx, w.id, ctx.now);
    // 상태이상(W8-①-나)도 — 이름 · 겹 · 남은 길이 · 푸는 행동(푸는 아이템은 안 실어요 — Y162)
    keep.ails = await ailFaces(ctx.tx, w.id, ctx.now);
    // 변이 · 광기 증상(W8-②-나)도 — 이름 · 남은 유예와 길이(닿은 수치 · 광기 표는 안 실어요 — Y173)
    keep.body = await bodyFaces(ctx.tx, w.id, ctx.now);
    // 늘 붙어 있는 스킬(W7-⑤)도
    keep.skill = await skillFaces(ctx.tx, w.id);
    // 겹친 스킬을 한 줄로 묶을 수 있게(W7-⑦)
    keep.casts = await castFaces(ctx.tx, w.id);
    // 시스템 탭에 나오는 것(W6-②) — 켬/끔 하나뿐(규칙 묶음은 내려가서 못 읽어요)
    const [sy] = (await ctx.tx`select rules from app.w_world_private where world_id = ${w.id}`) as unknown as Raw[];
    const raw = (sy?.rules ?? {}) as Raw;
    const on = readSys(raw.sys);
    keep.al = raw.al ?? null; // 알림 기본값(W9-①) — 내 알림 설정의 처음 값으로만
    // 회복(W8-① — + 메뉴) · 총이 있는 세계에만 총기 칸(있나 없나 하나뿐)
    // 부활(W8-①-나) — 버튼을 그릴지 정하는 셋뿐
    keep.revive = ((r) => ({ mode: r.revive, hp: r.reviveV, fresh: r.newChar }))(readRules(raw));
    keep.fights = on.battle && readRules(raw).bars.hp.on;
    // 대련(W8-③-나) — 대련 · 전투를 켰고 체력이 있는 세계만. 시스템을 끈 행동 횟수는 안 세니까 안 실어요
    const sp = sparSetOf(raw);
    keep.spar = on.spar && keep.fights ? { ...sp, act: sp.act && on[ACT_SYS[sp.act]] ? sp.act : "" } : null;
    keep.heals = healOpts(healSetOf(raw), readRules(raw), on.heal, false, on.pair);
    keep.pair = on.pair ? pairSetOf(raw).n : 0;
    const arms = readLists(raw.lists).cats.filter((c) => c.m === "gun").map((c) => c.id);
    keep.gun = arms.length > 0 && (await ctx.tx`select 1 from app.w_list_items where world_id = ${w.id} and kind = 'item' and data ->> 'cat' = any(${arms}) and data ? 'gun' limit 1`).length > 0;
    keep.panes = { quest: on.quest, craft: on.craft, farm: on.farm, base: on.base, storage: on.storage, letter: on.letter, comm: on.comm, growth: on.growth, pet: on.pet, bond: on.bond, dex: on.dex, ends: on.endings };
    return got.set;
  },
  run: async (ctx, input) => {
    const { tx, viewer: v } = ctx;
    const names = (ctx.pre.places ?? {}) as Record<string, PlaceName>;
    const stay = (ctx.pre.stay ?? {}) as Record<string, Outer["fx"]>;
    const lively = (ctx.pre.live ?? {}) as Awaited<ReturnType<typeof liveFaces>>;
    const skill = (ctx.pre.skill ?? {}) as Awaited<ReturnType<typeof skillFaces>>;
    const ailing = (ctx.pre.ails ?? {}) as Awaited<ReturnType<typeof ailFaces>>;
    const bodies = (ctx.pre.body ?? {}) as Awaited<ReturnType<typeof bodyFaces>>;
    const casts = (ctx.pre.casts ?? {}) as Awaited<ReturnType<typeof castFaces>>;
    const w = await peekWorld(ctx, input.id);
    if (isFail(w)) return w;
    if (worldCan(v, "world.enter", w.t).result !== "ok") return NOT_FOUND;
    const rules0 = await shownRules(tx, w.id);
    const rules = ctx.pre.gun === true ? { ...rules0, eq: [...rules0.eq, GUN_EQ] } : rules0;
    const faces = new Map(((await tx`select character_id, hp, pol, men, worn, fx, ends_at from app.w_char_faces(${w.id})`) as unknown as Raw[]).map((f) => [f.character_id as string, f]));
    const face = (id: string, stats: Outer["stats"], traits: Outer["traits"]): CharFace => {
      const f = faces.get(id);
      if (!f) return NO_FACE;
      const bars = barsOr0({ hp: f.hp as number | null, pol: f.pol as number | null, men: f.men as number | null }, rules);
      const lv = lively[id];
      const got = outerOf({ stats, traits, bars, fx: [...(f.fx as Outer["fx"]), ...(stay[id] ?? []), ...(lv?.fx ?? []), ...(ailing[id]?.fx ?? []), ...(bodies[id]?.fx ?? []), ...(skill[id] ?? [])] }, f.worn as WornFace[], f.ends_at ? new Date(String(iso(f.ends_at))).getTime() : null, rules, false, new Map(casts[id] ?? []));
      return { ...got, ...(lv?.gauges?.length ? { gauges: lv.gauges } : {}), ...(ailing[id]?.ails.length ? { ails: ailing[id].ails } : {}), ...(bodies[id]?.mut ? { mut: bodies[id].mut } : {}), ...(bodies[id]?.mads ? { mads: bodies[id].mads } : {}) };
    };
    const chars = ((await tx`
      select id, name, pic, owner_id, body, stats, traits from app.w_characters where world_id = ${w.id} and state = 'ok' order by approved_at, id`) as unknown as Raw[]).map(
      (c): PlayChar => {
        const [stats, traits] = [statsOf(c.stats, rules), traitsOf(c.traits, rules)];
        return {
          id: c.id as string, name: c.name as string, pic: readCharPic(c.pic), mine: v.id !== null && c.owner_id === v.id,
          body: c.body as CharBody, gone: c.owner_id === null, stats, traits, face: face(c.id as string, stats, traits),
        };
      },
    );
    const rooms = (await tx`
      select r.id, r.name, r.mode, r.hidden, r.by_gm, r.done_at, r.place_id, r.tz, coalesce(r.last_at, r.created_at) as last_at, k.mine, k.nickname,
             coalesce((select array_agg(c.character_id order by c.added_at, c.character_id) from app.w_room_chars c where c.room_id = r.id), '{}') as chars
        from app.w_rooms r left join app.w_room_makers(${w.id}) k on k.id = r.id
       where r.world_id = ${w.id} order by coalesce(r.last_at, r.created_at) desc, r.id`) as unknown as Raw[];
    const slots = (await tx`select id from app.w_room_slots(${w.id})`) as unknown as Raw[];
    const prefs = await readPrefsOf(tx, v, w.id, ctx.pre.al);
    const unread = new Map(prefs ? ((await tx`select room_id, n from app.w_unread(${w.id}, ${UNREAD.max})`) as unknown as Raw[]).map((u) => [u.room_id as string, Number(u.n)]) : []);
    const gm = gmSide(w.t.seat);
    const alive = chars.filter((c) => c.mine && c.body !== "dead").length;
    // 블록이 바꾼 브금 — 내가 읽을 수 있는 방의 것만(N-bgm)
    const bgms = (await tx`select room_id, bgm from app.w_bgm_now(${w.id})`) as unknown as Raw[];
    const bgm: PlayView["bgm"] = { world: null, rooms: {} };
    for (const x of bgms) {
      const b = readBgmNow(x.bgm);
      if (!b) continue;
      if (x.room_id === null) bgm.world = b;
      else bgm.rooms[x.room_id as string] = b;
    }
    // 일차(W4-③) — 세계 안을 읽는 사람에게 숫자 · 표기만(Y62)
    // 페어(W8-③-가) — 맺은 것은 모두 · 기다리는 신청은 DB의 읽기 규칙이 두 캐릭터의 주인에게만 줘요(Y177)
    const pairN = Number(ctx.pre.pair ?? 0);
    const pairs = (pairN ? await tx`select a, b, from_char, at is not null as ok from app.w_pairs where world_id = ${w.id} order by created_at, a, b` : []) as unknown as Raw[];
    const [st] = (await tx`select day, rules from app.w_day_now(${w.id})`) as unknown as Raw[];
    const day: PlayView["day"] = { n: Number(st?.day ?? 1) || 1, rules: readDayRules(st?.rules) };
    return done({
      day,
      panes: panesFor((ctx.pre.panes as PaneOn | undefined) ?? { quest: false, craft: false, farm: false, base: false, storage: false, letter: false, comm: false, growth: false, pet: false, bond: false, dex: false, ends: false }, gm || chars.some((c) => c.mine)),
      world: { id: w.id, board: w.board_id, name: w.name, design: w.design, status: w.status, sys_name: w.row.sys_name as string, sys_pic: readSysPic(w.row.sys_pic) ?? { t: "mark" }, sys_face: sysFace(w.row) },
      gm,
      revive: (ctx.pre.revive as PlayView["revive"] | undefined) ?? { mode: "off", hp: 50, fresh: false },
      pair: pairN ? { n: pairN, all: pairs.filter((x) => x.ok).map((x): [string, string] => [x.a as string, x.b as string]), asks: pairs.filter((x) => !x.ok).map((x) => ({ from: x.from_char as string, to: (x.from_char === x.a ? x.b : x.a) as string })) } : null,
      ...(ctx.pre.fights === true ? { fights: true } : {}),
      ...(ctx.pre.spar ? { spar: ctx.pre.spar as NonNullable<PlayView["spar"]> } : {}),
      heals: gm || chars.some((c) => c.mine) ? ((ctx.pre.heals as PlayView["heals"] | undefined) ?? []) : [],
      joined: chars.some((c) => c.mine),
      rules,
      chars,
      rooms: rooms.map((r): PlayRoom => {
        const at = r.place_id ? names[r.place_id as string] : undefined;
        const back = at ? placeBack(at.back, day.rules.tzOn ? tzFit(day.rules, Number(r.tz ?? 0)) : null) : null;
        const by_gm = r.by_gm === true;
        const mine = r.mine === true;
        return {
          id: r.id as string, name: r.name as string, mode: r.mode as RoomMode, hidden: r.hidden === true, done_at: r.done_at ? iso(r.done_at) : null, last_at: iso(r.last_at),
          chars: r.chars as string[], by: by_gm ? null : ((r.nickname as string | null) ?? null), by_gm, mine,
          manage: worldCan(v, "room.manage", { ...w.t, made: mine, by_gm }).result === "ok",
          unread: unread.get(r.id as string) ?? 0,
          place: at ? { id: r.place_id as string, name: at.name, ...(back ? { back } : {}) } : null,
          move: r.place_id !== null && worldCan(v, "room.move", { ...w.t, made: mine, by_gm, done: r.done_at !== null }).result === "ok",
          // 시간대(W5-③-가) — 이름만(시간대를 끈 세계는 빈 글)
          tz: tzName(day.rules, tzFit(day.rules, Number(r.tz ?? 0))),
        };
      }),
      slots: slots.map((s) => s.id as string),
      create: worldCan(v, "room.create", { ...w.t, alive }).result === "ok",
      prefs,
      lab: gm && labOn(),
      bgm,
    });
  },
});

type Where = { before?: Date; after?: Date; touch?: Date };
function readWhere(raw: unknown): Where | null {
  if (raw === null || raw === undefined) return {};
  if (typeof raw !== "object") return null;
  const { before, after, touch } = raw as Raw;
  const when = (x: unknown) => (typeof x === "string" && x.length <= 40 && !Number.isNaN(new Date(x).getTime()) ? new Date(x) : null);
  const at = when(before ?? after);
  if (!at || (before !== undefined && after !== undefined)) return null;
  if (before !== undefined) return { before: at };
  const t = touch === undefined || touch === null ? undefined : when(touch);
  return t === null ? null : { after: at, touch: t };
}

/**
 * 방의 글 — 마지막 쪽 · 앞쪽(before) · 놓친 글(after). 언제나 오래된 것부터.
 * 놓친 글을 받을 때는 **그사이 바뀐 줄**(고침 · 지움 · 공개 — touch 뒤)도 같이 줘요: 줄의 때는 안 바뀌어서 "이 뒤의 글"에는 안 나와요.
 */
export const w_msgs = defineDoor<{ room: unknown; at: Where }, MsgPage>({
  name: "w_msgs",
  mode: "read",
  open: "anyone",
  prep: (ctx, { room }) => roomPrep(ctx, room),
  input: (args) => {
    const at = readWhere(args[1]);
    return at ? { ok: true, value: { room: args[0], at } } : { ok: false, fail: invalid("at") };
  },
  run: async (ctx, { room, at }) => {
    const { tx } = ctx;
    const [r] = isIdLike(room) ? ((await tx`select id, world_id from app.w_rooms where id = ${room}`) as unknown as Raw[]) : [];
    const w = await peekWorld(ctx, r?.world_id ?? null); // 세계형을 껐으면 여기서 닫힘
    if (isFail(w)) return w;
    if (!r) return NOT_FOUND;
    const id = r.id as string;
    const max = at.after ? MSG_PAGE.after : MSG_PAGE.page;
    // GM 덧칸은 그 사람으로 내려가서 읽어요 — GM 쪽이 아니면 DB가 0줄(N8)
    const cols = tx`${lineCols(tx)}, (select g.data from app.w_message_gm g where g.message_id = w_messages.id) as gm_note`;
    const rows = (at.after
      ? await tx`select ${cols} from app.w_messages where room_id = ${id} and created_at > ${at.after}::timestamptz order by created_at, id limit ${max + 1}`
      : await tx`select ${cols} from app.w_messages where room_id = ${id} ${at.before ? tx`and created_at < ${at.before}::timestamptz` : tx``} order by created_at desc, id desc limit ${max + 1}`) as unknown as Raw[];
    const lines = rows.slice(0, max).map(lineOf);
    const [t] = (await tx`select changed_at as at from app.w_messages where room_id = ${id} and changed_at is not null order by changed_at desc limit 1`) as unknown as { at: Date | null }[];
    const touch = t?.at ? iso(t.at) : null;
    const turned = (at.after && t?.at && (!at.touch || t.at > at.touch)
      ? await tx`
          select ${cols} from app.w_messages where room_id = ${id} and changed_at is not null ${at.touch ? tx`and changed_at > ${at.touch}::timestamptz` : tx``} and created_at <= ${at.after}::timestamptz
           order by changed_at limit ${MSG_PAGE.after + 1}`
      : []) as unknown as Raw[];
    const stale = turned.length > MSG_PAGE.after;
    return done({ lines: at.after ? lines : lines.reverse(), more: rows.length > max, changed: stale ? [] : turned.map(lineOf), touch, stale });
  },
});

type SendIn = { room: unknown; as: SpeakAs; text: string; to: string[] | null; media: string[]; key: unknown };
/** 덧붙이는 것 — to = 받는 캐릭터(빈 목록은 값이 틀림 · 안 적으면 모두) · media = 올린 파일 번호 */
function readMore(raw: unknown): Pick<SendIn, "to" | "media"> | null {
  if (raw === null || raw === undefined) return { to: null, media: [] };
  if (typeof raw !== "object") return null;
  const o = raw as Raw;
  const ids = (x: unknown, max: number): string[] | null => (Array.isArray(x) && x.length <= max && x.every(isIdLike) ? [...new Set(x as string[])] : null);
  const to = o.to === undefined ? null : ids(o.to, ROOM_LIMITS.chars);
  const media = o.media === undefined ? [] : ids(o.media, MSG_PHOTOS);
  return (o.to !== undefined && !to?.length) || !media ? null : { to, media };
}

/** 글 보내기 — 같은 번호표가 두 번 와도 한 줄. 답에는 쓴 계정도 차례 번호도 없어요. 사진 · 영상이 있으면 글은 비워도 돼요 */
export const w_msg_send = defineDoor<SendIn, MsgSent>({
  name: "w_msg_send",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const as = readAs(args[1]);
    const text = bodyText(args[2], as?.t === "char" ? MSG_MAX : GM_MSG_MAX.body);
    // 덧붙이는 칸이 없던 때의 화면(열어 둔 옛 탭)은 네 번째가 번호표예요
    const [extra, key] = typeof args[3] === "string" ? [undefined, args[3]] : [args[3], args[4]];
    const more = readMore(extra);
    const said = !!text?.trim() || (text !== null && !!more?.media.length);
    if (!as || !said || !more) return { ok: false, fail: invalid(...(as ? [] : ["as"]), ...(said ? [] : ["text"]), ...(more ? [] : ["more"])) };
    return { ok: true, value: { room: args[0], as, text: text!, ...more, key } };
  },
  run: async (ctx, input) =>
    onceDoor<MsgSent>(ctx, "w_msg_send", input.key, async () => {
      const { tx, viewer: v } = ctx;
      const r = await lockRoom(ctx, input.room);
      if (isFail(r)) return r;
      const no = await maySpeak(ctx, r, input.as);
      if (no) return no;
      // 받는 사람 고르기는 GM 글에서만(내 캐릭터로는 안 보내요 — 시안 10-9) · 그 방에 든 캐릭터만
      if (input.to && input.as.t === "char") return FORBIDDEN;
      if (input.to?.some((id) => !r.chars.some((c) => c.id === id))) return invalid("to");
      const id = newId();
      const media = input.media.length ? await attachMsgMedia(tx, v.id!, r.w.id, id, input.media) : [];
      if (!media) return invalid("media");
      const heard = input.to ? r.chars.filter((c) => input.to!.includes(c.id)) : r.chars;
      const calls = callsIn(input.text, heard.filter((c) => c.owner !== null && c.owner !== v.id));
      const line = { scope: input.to ? ("chars" as const) : ("room" as const), to: input.to ?? [], calls };
      const { at } = await addLine(tx, r.id, ctx.now, { ...speak(v, r, input.as), ...line, id, kind: input.as.t === "char" ? "chat" : "acct", text: input.text, media });
      await noteLine(ctx, r, { id, ...line });
      return done({ id, at: at.toISOString() });
    }),
});
