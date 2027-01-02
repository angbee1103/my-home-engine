import "server-only";
import { mapFieldsOf } from "../../engine/places";
import { readRoll, readSys } from "../../rollRules";
import { readDayRules } from "../../day";
import type { Viewer } from "@/lib/auth/types";
import type { BoardView } from "@/lib/config/keys";
import type { Tx } from "@/lib/server/db";
import { NOT_FOUND, defineDoor } from "@/lib/server/door";
import { isIdLike } from "@/lib/server/ids";
import { toImageRef } from "@/lib/media/refs";
import { gmSide, seeWorld, worldCan, type WorldTarget } from "../../can";
import { readCharPic } from "../../char";
import { alSetOf } from "../../alarms";
import { outerDesign, readDesign } from "../../design";
import { readIntroFit, readPicFit } from "../../fit";
import { readSysPic } from "../../input";
import type { Seat } from "../../keys";
import { readRules } from "../../rules";
import { skillNeedsOf } from "../skills";
import type { CharState } from "../../keys";
import type { ApplyState, GmOffer, MyChar, WaitingChar, WorldCard, WorldDetail, WorldFace, WorldList } from "../../types";
import { charStats } from "../chars";
import { freshStart, WORLD_OFF, done, iso, readWorldHome, type Raw } from "../common";
import { keepsPrefs, noticeMark } from "./prefs";
import { craftSetOf, farmSetOf } from "../../crafts";
import { boxSetOf } from "../../bases";
import { letterSetOf } from "../../letters";
import { combatSetOf, healSetOf } from "../../battleSet";
import { pairSetOf } from "../../pairs";
import { dexSetOf } from "../../handouts";
import { sparSetOf } from "../../spars";
import { commSetOf } from "../../comms";
import { shopOf } from "../../items";

/**
 * 세계 목록 · 세계 하나(시안 10-5/6 · D6a 9-1 · 10-1) — 둘 다 "그 사람으로 내려가서" 읽어요.
 * 볼 수 없는 세계의 줄은 DB의 읽기 규칙(0019 read_w_worlds)에서 이미 빠지고, 여기서 같은 차례를 can으로 한 번 더 봐요.
 */

/** 내 자리 — 읽기 규칙이 내준 내 줄로(남의 줄은 GM 쪽에게만 와서, 내 번호로만 골라요) */
async function mySeats(tx: Tx, v: Viewer, ids: string[]): Promise<Map<string, { co: boolean; part: string }>> {
  if (v.id === null || !ids.length) return new Map();
  const rows = (await tx`select world_id, co_gm, part from app.w_world_people where member_id = ${v.id} and world_id = any(${ids})`) as unknown as Raw[];
  return new Map(rows.map((r) => [r.world_id as string, { co: r.co_gm === true, part: r.part as string }]));
}
function seat(v: Viewer, gmId: string | null, mine: { co: boolean; part: string } | undefined): Seat {
  if (v.id !== null && gmId === v.id) return "gm";
  if (!mine) return null;
  return mine.co ? "cogm" : mine.part === "in" ? "in" : mine.part === "invited" ? "invited" : null;
}
const target = (r: Raw, s: Seat, view: BoardView, n: number): WorldTarget => ({
  status: r.status as WorldTarget["status"],
  seat: s,
  spec: r.spec as WorldTarget["spec"],
  join: r.join_mode as WorldTarget["join"],
  board_view: view,
  max: Number(r.max_people),
  n,
  per_char: Number(r.per_char),
});
/**
 * 내 참여 신청(승인 기다림 · 거절됨 · 만드는 중) — 참여 중이 아닌 세계에만. 여러 개면 기다림 → 거절됨 → 만드는 중 차례로 하나.
 * 캐릭터 · 만들던 캐릭터의 읽기 규칙이 내 줄을 내주고, GM에게 오는 남의 줄은 내 번호로 걸러요
 */
async function applies(tx: Tx, v: Viewer, ids: string[]): Promise<Map<string, ApplyState>> {
  const out = new Map<string, ApplyState>();
  if (v.id === null || !ids.length) return out;
  const drafts = (await tx`select world_id from app.w_char_drafts where member_id = ${v.id} and redo_of = '' and world_id = any(${ids})`) as unknown as Raw[];
  for (const d of drafts) out.set(d.world_id as string, "draft");
  const rows = (await tx`select world_id, state from app.w_characters where owner_id = ${v.id} and state <> 'ok' and world_id = any(${ids}) order by state`) as unknown as Raw[];
  for (const r of rows) out.set(r.world_id as string, r.state as ApplyState); // rejected → wait 차례라 기다림이 남아요
  return out;
}

const card = (r: Raw, s: Seat, gm: string | null, n: number, apply: ApplyState | null): WorldCard => ({
  id: r.id as string,
  name: r.name as string,
  one: r.one as string,
  status: r.status as WorldCard["status"],
  seat: s,
  join: r.join_mode as WorldCard["join"],
  spec: r.spec as WorldCard["spec"],
  max: Number(r.max_people),
  n,
  gm,
  pic: toImageRef(r.pic),
  pic_fit: readPicFit(r.pic_fit),
  bright: r.bright as WorldCard["bright"],
  design: outerDesign(readDesign(r.design)),
  created_at: iso(r.created_at),
  apply: s === "in" ? null : apply,
});

async function names(tx: Tx, ids: (string | null)[]): Promise<Map<string, string>> {
  const want = [...new Set(ids.filter((x): x is string => !!x))];
  if (!want.length) return new Map();
  const rows = (await tx`select id, nickname from app.member_names(${want})`) as unknown as Raw[];
  return new Map(rows.map((r) => [r.id as string, r.nickname as string]));
}
async function counts(tx: Tx, ids: string[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const rows = (await tx`select world_id, n from app.w_people_counts(${ids})`) as unknown as Raw[];
  return new Map(rows.map((r) => [r.world_id as string, Number(r.n)]));
}

/** 그 세계형 게시판의 세계들(볼 수 있는 것만). 초대받은 세계는 게시판을 못 봐도 와요 — 그때 게시판 이름은 "세계"로만 */
export const w_list = defineDoor<{ board: unknown }, WorldList>({
  name: "w_list",
  mode: "read",
  open: "anyone",
  input: (args) => ({ ok: true, value: { board: args[0] } }),
  run: async (ctx, input) => {
    const { tx, viewer: v } = ctx;
    const home = await readWorldHome(tx);
    if (!home.on) return WORLD_OFF;
    if (!isIdLike(input.board)) return NOT_FOUND;
    const [b] = (await tx`select id, name, view from app.boards where id = ${input.board} and t = 'board' and kind = 'world'`) as unknown as Raw[];
    const rows = (await tx`
      select id, name, one, status, gm_id, join_mode, spec, max_people, per_char, pic, pic_fit, bright, design, created_at
      from app.w_worlds where board_id = ${input.board} order by created_at desc, id`) as unknown as Raw[];
    if (!b && !rows.length) return NOT_FOUND; // 없는 게시판 · 세계형이 아닌 게시판 · 못 보는데 이어진 세계도 없음(같은 답)
    const view = (b?.view as BoardView | undefined) ?? "co";
    const ids = rows.map((r) => r.id as string);
    const [mine, n, gms] = [await mySeats(tx, v, ids), await counts(tx, ids), await names(tx, rows.map((r) => r.gm_id as string | null))];
    const asked = await applies(tx, v, ids);
    const cards = rows.flatMap((r) => {
      const s = seat(v, (r.gm_id as string | null) ?? null, mine.get(r.id as string));
      const k = n.get(r.id as string) ?? 0;
      return seeWorld(v, target(r, s, view, k)) ? [card(r, s, gms.get(r.gm_id as string) ?? null, k, asked.get(r.id as string) ?? null)] : [];
    });
    const offers = ((await tx`select world_id, name, gm from app.w_my_offers() order by at`) as unknown as Raw[]).map((o): GmOffer => ({ world_id: o.world_id as string, name: o.name as string, gm: (o.gm as string | null) ?? null }));
    return done({ board: { id: input.board, name: (b?.name as string | undefined) ?? "", view }, cards, can_create: !!b && worldCan(v, "world.create", { makers: home.makers }).result === "ok", offers });
  },
});

/** 세계 하나(소개 · 참여자 · 정보 + GM 쪽이면 안쪽 설정). 볼 수 없음 = 지움 = 없음(M11) */
export const w_get = defineDoor<{ id: unknown }, WorldDetail>({
  name: "w_get",
  mode: "read",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  // 사망한 캐릭터를 한 사람당 수에서 빼나(W8-①-나) — 규칙 묶음은 내려가면 못 읽어요
  prep: async (ctx, input, keep) => {
    keep.fresh = isIdLike(input.id) && (await freshStart(ctx.tx, input.id));
    return {};
  },
  run: async (ctx, input) => {
    const { tx, viewer: v } = ctx;
    if (!(await readWorldHome(tx)).on) return WORLD_OFF;
    if (!isIdLike(input.id)) return NOT_FOUND;
    const [r] = (await tx`select * from app.w_worlds where id = ${input.id}`) as unknown as Raw[];
    if (!r) return NOT_FOUND;
    const id = r.id as string;
    const [b] = (await tx`select view from app.boards where id = ${r.board_id as string}`) as unknown as Raw[];
    const mine = (await mySeats(tx, v, [id])).get(id);
    const s = seat(v, (r.gm_id as string | null) ?? null, mine);
    const n = (await counts(tx, [id])).get(id) ?? 0;
    if (!seeWorld(v, target(r, s, (b?.view as BoardView | undefined) ?? "co", n))) return NOT_FOUND;
    const gm = (await names(tx, [r.gm_id as string | null])).get(r.gm_id as string) ?? null;
    const faces = (
      (await tx`select f.nickname, f.seat, f.me, c.n, c.names from app.w_world_faces(${id}) f join app.w_face_chars(${id}) c on c.ord = f.ord order by f.ord`) as unknown as Raw[]
    ).map((f): WorldFace => ({ nickname: f.nickname as string, seat: f.seat as WorldFace["seat"], me: f.me === true, chars: Number(f.n), names: (f.names as string[] | null) ?? null }));
    const chars =
      v.id === null
        ? []
        : ((await tx`select id, name, state, reject_reason, pic, body from app.w_characters where world_id = ${id} and owner_id = ${v.id} order by created_at, id`) as unknown as Raw[]).map(
            (c): MyChar => ({ id: c.id as string, name: c.name as string, state: c.state as CharState, why: (c.reject_reason as string | null) ?? null, pic: readCharPic(c.pic), dead: c.body === "dead" }),
          );
    const [dr] = v.id === null ? [] : ((await tx`select data ->> 'name' as name from app.w_char_drafts where world_id = ${id} and member_id = ${v.id} and redo_of = ''`) as unknown as Raw[]);
    const apply = chars.some((c) => c.state === "wait") ? "wait" : chars.some((c) => c.state === "rejected") ? "rejected" : dr ? "draft" : null;
    const detail: WorldDetail = {
      ...card(r, s, gm, n, apply),
      board_id: r.board_id as string,
      intro: r.intro as string,
      intro_pic: toImageRef(r.intro_pic),
      intro_fit: readIntroFit(r.intro_fit),
      notice_on: r.notice_on === true,
      notice: r.notice_on === true || gmSide(s) ? (r.notice as string) : "",
      credit: r.credit as string,
      origin_credit: r.origin_credit as string,
      per_char: Number(r.per_char),
      approve: r.approve as WorldDetail["approve"],
      sys_name: r.sys_name as string,
      sys_pic: readSysPic(r.sys_pic) ?? { t: "mark" },
      faces,
      mine: chars,
      used: chars.filter((c) => !(c.dead && ctx.pre.fresh === true)).length,
      draft: dr ? { name: (dr.name as string | null) ?? "" } : null,
      joined: mine?.part === "in",
      notice_read: keepsPrefs(v) ? (await tx`select 1 from app.w_prefs where world_id = ${id} and member_id = ${v.id} and notice = ${noticeMark(r.notice as string)}`).length > 0 : null,
      gm_side: null,
    };
    if (gmSide(s)) {
      const [p] = (await tx`select allow_copy, allow_reexport, no_export, gm_offer_to, rules from app.w_world_private where world_id = ${id}`) as unknown as Raw[];
      const cos = (await tx`select member_id from app.w_world_people where world_id = ${id} and co_gm order by co_at, member_id`) as unknown as Raw[];
      const wait = (await tx`select id, name, owner_id, pic, asked_at, skill_req from app.w_characters where world_id = ${id} and state = 'wait' and owner_id is not null order by asked_at, id`) as unknown as Raw[];
      const who = await names(tx, [...cos.map((c) => c.member_id as string), (p?.gm_offer_to as string | null) ?? null, ...wait.map((c) => c.owner_id as string)]);
      const stats = await charStats(tx, id);
      const need = await skillNeedsOf(tx, id, p?.rules, wait.filter((c) => c.skill_req).map((c) => c.id as string));
      const to = p?.gm_offer_to ? who.get(p.gm_offer_to as string) : undefined;
      detail.design = readDesign(r.design); // 세계 설정이 배경 · 효과 · 다크까지 고쳐요
      detail.gm_side = {
        allow_copy: p?.allow_copy === true,
        allow_reexport: p?.allow_reexport === true,
        no_export: p?.no_export === true,
        offer: to ? { nickname: to } : null,
        cogms: cos.map((c) => ({ id: c.member_id as string, nickname: who.get(c.member_id as string) ?? "" })),
        people: n,
        most: stats.most,
        rules: readRules(p?.rules),
        roll: readRoll(p?.rules),
        sys: readSys((p?.rules as Raw | null)?.sys),
        time: readDayRules(p?.rules),
        map: mapFieldsOf(p?.rules),
        shop: shopOf(p?.rules),
        craftSet: craftSetOf(p?.rules),
        farmSet: farmSetOf(p?.rules),
        boxSet: boxSetOf(p?.rules),
        al: alSetOf(p?.rules),
        letterSet: letterSetOf(p?.rules),
        commSet: commSetOf(p?.rules),
        combatSet: combatSetOf(p?.rules),
        healSet: healSetOf(p?.rules),
        pairSet: pairSetOf(p?.rules),
        sparSet: sparSetOf(p?.rules),
        dexSet: dexSetOf(p?.rules),
        locked: stats.any,
        held: Number(((await tx`select app.w_bag_held(${id}) as n`) as unknown as Raw[])[0]?.n ?? 0),
        waiting: wait.map((c): WaitingChar => ({ id: c.id as string, name: c.name as string, by: who.get(c.owner_id as string) ?? "", pic: readCharPic(c.pic), asked: iso(c.asked_at), need: need.has(c.id as string) })),
      };
    }
    return done(detail);
  },
});

