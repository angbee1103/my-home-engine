import "server-only";
import type { Viewer } from "@/lib/auth/types";
import type { BoardView } from "@/lib/config/keys";
import type { Fail, Result } from "@/lib/data/types";
import type { Tx } from "@/lib/server/db";
import { FORBIDDEN, NOT_FOUND, invalid, type DoorCtx } from "@/lib/server/door";
import { isIdLike } from "@/lib/server/ids";
import { gmSide, seeWorld, type WorldAnswer, type WorldReason, type WorldTarget } from "../can";
import { readDesign, type WorldDesign } from "../design";
import { WORLD_FONTS, WORLD_MAKERS, type Seat, type WorldFont, type WorldMakers, type WorldStatus } from "../keys";
import { readRules } from "../rules";
import type { WorldHome } from "../types";
import { cut } from "./live";
import { claimRequest, finishRequest, isRequestKey, lockInOrder } from "./once";

/**
 * 세계 문들이 같이 쓰는 도우미(W1-① · D11-W0-4 4-2의 차례).
 *
 * 쓰기 문의 차례: ① 세계형을 쓰나 → ② 번호표 → ③ 세계 줄 잠금 → ④ 볼 수 있나 · 되는 일인가(lib/world/can.ts) → ⑤ 값 · 일 → ⑥ 번호표에 답.
 * 볼 수 없는 세계 = 지운 세계 = 없는 세계 → 모두 같은 "없음"(D7 M11). 볼 수 있는데 못 하는 일 = 거절.
 */
export type Raw = Record<string, unknown>;
export const done = <T>(data: T) => ({ ok: true as const, data });
export const stop = (reason: WorldReason): Fail => ({ ok: false, error: "blocked", reason });
export const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v));

/** 세계형을 끈 홈의 답 — 번호와 상관없이 같아요(있는 세계든 없는 세계든 · D7 M10 · Y17) */
export const WORLD_OFF: Fail = stop("world_off");

export async function readWorldHome(tx: Tx): Promise<WorldHome> {
  const [h] = (await tx`select use_world, makers, font from app.w_home limit 1`) as unknown as Raw[];
  return {
    on: h?.use_world === true,
    makers: (WORLD_MAKERS as readonly unknown[]).includes(h?.makers) ? (h!.makers as WorldMakers) : "owner",
    font: (WORLD_FONTS as readonly unknown[]).includes(h?.font) ? (h!.font as WorldFont) : "noto",
  };
}

export function refuse(a: WorldAnswer): Fail {
  return a.result === "blocked" ? stop(a.reason) : FORBIDDEN;
}

/** 세계 한 줄 + 내 자리 · 게시판(쓰기 문이 서버 그대로 읽은 것 — 거르는 것은 can이 해요) */
export type WorldLine = {
  id: string;
  board_id: string;
  name: string;
  status: WorldStatus;
  gm_id: string | null;
  row: Raw;
  design: WorldDesign;
  t: WorldTarget;
  /** 지금 참여 인원 */
  people: number;
  cogms: string[];
};

async function seatOf(tx: Tx, v: Viewer, worldId: string, gmId: string | null): Promise<Seat> {
  if (v.id !== null && gmId === v.id) return "gm";
  if (v.id === null) return null;
  const [p] = (await tx`select co_gm, part from app.w_world_people where world_id = ${worldId} and member_id = ${v.id}`) as unknown as Raw[];
  if (!p) return null;
  if (p.co_gm === true) return "cogm";
  return p.part === "in" ? "in" : p.part === "invited" ? "invited" : null;
}

/** 사망한 캐릭터를 한 사람당 수에서 빼나(세계 설정 "사망 후 새 캐릭터" — W8-①-나 · Y159) */
export async function freshStart(tx: Tx, world: string): Promise<boolean> {
  const [p] = (await tx`select rules from app.w_world_private where world_id = ${world}`) as unknown as Raw[];
  return readRules(p?.rules).newChar;
}
async function readLine(tx: Tx, v: Viewer, id: string): Promise<WorldLine | null> {
  const [r] = (await tx`
    select w.*, b.view as board_view from app.w_worlds w join app.boards b on b.id = w.board_id
    where w.id = ${id} and w.deleted_at is null and b.deleted_at is null`) as unknown as Raw[];
  if (!r) return null;
  const [c] = (await tx`
    select count(*) filter (where part = 'in')::int as n, coalesce(array_agg(member_id) filter (where co_gm), '{}') as cogms,
           coalesce(bool_or(part = 'in' and member_id = ${v.id}), false) as joined
    from app.w_world_people where world_id = ${id}`) as unknown as Raw[];
  const [m] = (await tx`select count(*)::int as n from app.w_characters where world_id = ${id} and owner_id = ${v.id} ${(await freshStart(tx, id)) ? tx`and body <> 'dead'` : tx``}`) as unknown as Raw[];
  const gm = (r.gm_id as string | null) ?? null;
  return {
    id,
    board_id: r.board_id as string,
    name: r.name as string,
    status: r.status as WorldStatus,
    gm_id: gm,
    row: r,
    design: readDesign(r.design),
    people: Number(c?.n ?? 0),
    cogms: (c?.cogms as string[]) ?? [],
    t: {
      status: r.status as WorldStatus,
      seat: await seatOf(tx, v, id, gm),
      spec: r.spec as WorldTarget["spec"],
      join: r.join_mode as WorldTarget["join"],
      board_view: r.board_view as BoardView,
      max: Number(r.max_people),
      n: Number(c?.n ?? 0),
      per_char: Number(r.per_char),
      mine: Number(m?.n ?? 0),
      joined: c?.joined === true,
    },
  };
}

/** (읽기 문) 잠그지 않고 세계 한 줄 — 세계형을 껐으면 닫힘 · 볼 수 없으면 "없음" */
export async function peekWorld(ctx: DoorCtx, id: unknown, /** 서버가 방을 정리하는 일(regroup.ts) — 볼 수 있나를 안 봐요 */ sys = false): Promise<WorldLine | Fail> {
  if (!(await readWorldHome(ctx.tx)).on) return WORLD_OFF;
  if (!isIdLike(id)) return NOT_FOUND;
  const w = await readLine(ctx.tx, ctx.viewer, id);
  return w && (sys || seeWorld(ctx.viewer, w.t)) ? w : NOT_FOUND;
}

/** 세계 줄을 잠그고 읽어요 — 볼 수 없으면 "없음"(주인만 하는 일은 asOwner로 — 볼 수 있나를 안 봐요) */
export async function lockWorld(ctx: DoorCtx, id: unknown, asOwner = false): Promise<WorldLine | Fail> {
  if (!isIdLike(id)) return NOT_FOUND;
  const got = await lockInOrder(ctx.tx, { world: id });
  if (!got.world) return NOT_FOUND;
  const w = await readLine(ctx.tx, ctx.viewer, id);
  if (!w || (!asOwner && !seeWorld(ctx.viewer, w.t))) return NOT_FOUND;
  return w;
}
export const isFail = (x: unknown): x is Fail => !!x && typeof x === "object" && (x as { ok?: unknown }).ok === false;

/**
 * 쓰기 문의 겉(위 차례의 ① · ② · ⑥) — 같은 번호표가 다시 오면 일을 하지 않고 그때의 답을 돌려줘요.
 * 번호표는 브라우저가 누를 때마다 새로 만들어요(lib/world/data.ts).
 * keep: false = 답을 적어 두지 않아요(크고 금방 낡는 답 — 가방). 다시 온 요청은 "이미 됐어요"(null)로 답하고 화면이 지금 모습을 새로 받아요
 */
export async function onceDoor<T>(ctx: DoorCtx, door: string, key: unknown, work: (home: WorldHome) => Promise<Result<T>>, opt: { keep?: boolean } = {}): Promise<Result<T>> {
  const home = await readWorldHome(ctx.tx);
  if (!home.on) return WORLD_OFF;
  const me = ctx.viewer.id;
  if (me === null) return FORBIDDEN;
  if (!isRequestKey(key)) return invalid("key");
  const claim = await claimRequest(ctx.tx, me, key, door);
  if (!claim.fresh) return "mismatch" in claim ? invalid("key") : done(claim.result as T);
  const r = await work(home);
  if (r.ok && opt.keep !== false) await finishRequest(ctx.tx, me, key, r.data);
  return r;
}

/** 승인된 홈 멤버(멤버 · 공동 작성자 · 주인)인가 — GM · 공동 GM은 홈 멤버부터(D6a 14장 13번). 닉네임만 돌려줘요 */
export async function homeMemberNick(tx: Tx, id: unknown): Promise<string | null> {
  if (!isIdLike(id)) return null;
  const [m] = (await tx`select nickname from app.members where id = ${id} and role in ('owner', 'co', 'member')`) as unknown as Raw[];
  return (m?.nickname as string | undefined) ?? null;
}

/** 그 사람이 만든 세계 초대 링크를 지워요(GM 쪽에서 빠진 사람이 계속 사람을 들이지 못하게 — Y31). world를 안 적으면 모든 세계 */
export async function dropLinksOf(tx: Tx, memberId: string, world?: string): Promise<void> {
  await tx`delete from app.w_invites where made_by = ${memberId} ${world === undefined ? tx`` : tx`and world_id = ${world}`}`;
}

/** 공동 GM 자리에 넣기 · 빼기(참여 · 초대 상태는 그대로 · 아무것도 안 남으면 줄을 지워요) */
export async function setCoGm(tx: Tx, worldId: string, memberId: string, on: boolean, at: Date): Promise<void> {
  if (on) {
    await tx`
      insert into app.w_world_people (world_id, member_id, co_gm, co_at) values (${worldId}, ${memberId}, true, ${at}::timestamptz)
      on conflict (world_id, member_id) do update set co_gm = true, co_at = coalesce(app.w_world_people.co_at, excluded.co_at)`;
    return;
  }
  const off = await tx`update app.w_world_people set co_gm = false, co_at = null where world_id = ${worldId} and member_id = ${memberId} and co_gm returning 1`;
  if (off.length) await tx`delete from app.w_import_undo where world_id = ${worldId} and member_id = ${memberId}`;
  if (off.length) await cut(tx, { world: worldId }); // 내려온 사람이 GM 쪽의 글을 더 못 듣게(Y26)
  await tx`delete from app.w_world_people where world_id = ${worldId} and member_id = ${memberId} and part = 'none' and not co_gm`;
}

export { gmSide };
