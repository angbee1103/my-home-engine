import "server-only";
import { can, isOk } from "@/lib/auth/can";
import { BOARD_KINDS_V1, type BoardKind } from "@/lib/config/keys";
import { BOARD_LIMITS } from "@/lib/config/limits";
import { checkBoardLook } from "@/lib/data/boardLook";
import { checkBoardPatch, cleanBoardName, cleanLinkUrl, newBoardDefaults } from "@/lib/data/boards";
import { boardPermChanged } from "@/lib/data/changes";
import { boardItem, boardTarget } from "@/lib/data/readCore";
import type { AdminBoardItem, BoardRow, Fail } from "@/lib/data/types";
import { writeAudit } from "../audit";
import { adoptAsBoardDecor, dropBoardDecor, pickBoardDecor } from "../files/attach";
import { toBoard } from "../boardRows";
import type { Tx } from "../db";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid } from "../door";
import { isIdLike, newId } from "../ids";

/**
 * 제어판 › 게시판의 문(F20 ② · 시안 12-3 · D2 4-5 · D4 8장 · D7 I3 · 25 문서 6장 B4) — 가짜 문(lib/data/fake/boardAdmin.ts ·
 * boardLook.ts)과 같은 이름 · 같은 답.
 *
 * 누가 무엇을(서버는 "무슨 일인가"로 봐요 — 화면에서 숨기는 것은 권한이 아니에요 · D7 I4):
 * - 만들기 · 바깥 링크 · 순서 · 지우기(링크) · 이름 · 목록 모양 · 꾸밈 = "게시판 설정"(board.manage)
 * - 권한 칸(볼 · 쓸 수 있는 사람 · 댓글 · 권한 없는 글 표시) = "게시판 설정" + "게시판 권한 · 지우기"(board.perm)
 * - 게시판 지우기 = board.delete(같은 두 스위치) — 글째 휴지통으로(되살리기는 휴지통 문 · B6)
 * 쓰기 문이라 서버 그대로 읽고 `can()`이 지켜요. 역할 · 맡기기는 요청마다 DB에서 새로 읽어요(D7 A13).
 *
 * - 이름은 메뉴 안에서 겹치면 안 돼요(앞뒤 빈칸 · 큰 · 작은 영어 글자는 같은 것으로 — 바깥 링크 이름도 같이). 둘이 동시에 같은 이름을
 *   만들면 DB의 색인이 한쪽만 받아요(작은 되돌림 지점 — 늦은 쪽은 "이미 있는 이름").
 * - 만들기는 홈 설정 줄을 잠깐 붙잡아 차례로(BOARD_LIMITS.max를 둘이 동시에 넘지 못하게).
 * - 글 수(count)는 보는 사람이 읽을 수 있는 글만(DB의 읽기 규칙과 같은 알맹이 app.post_rule로 셈 — D7 D14).
 * - 관리 기록: 게시판 만들기 · 권한 바꾸기(실제로 바뀐 칸이 있을 때만) · 지우기(D3 4장). 바깥 링크 · 이름 · 순서 · 꾸밈은 안 남겨요.
 */

type Raw = Record<string, unknown>;
const done = <T>(data: T) => ({ ok: true as const, data });

function refuse(a: ReturnType<typeof can>): Fail {
  if (a.result === "notfound") return NOT_FOUND;
  if (a.result === "blocked") return { ok: false, error: "blocked", reason: a.reason };
  return FORBIDDEN;
}

/** 메뉴에 있는 것(지우지 않은 게시판 + 바깥 링크). 세계형 게시판은 세계형을 끈 동안에도 여기 있어요(제어판에 "세계형 꺼짐"으로 남아서 — 순서 · 이름 · 지우기가 돼야 해요) */
async function liveBoards(tx: Tx): Promise<BoardRow[]> {
  return ((await tx`select b.*, b.kind = 'world' and app.w_on() as world_on from app.boards b where b.deleted_at is null order by b.ord, b.id`) as unknown as Raw[]).map(toBoard);
}
async function liveBoard(tx: Tx, id: unknown): Promise<BoardRow | null> {
  if (!isIdLike(id)) return null;
  const [r] = (await tx`select b.*, b.kind = 'world' and app.w_on() as world_on from app.boards b where b.id = ${id} and b.deleted_at is null`) as unknown as Raw[];
  return r ? toBoard(r) : null;
}
/** 제어판에서 이 게시판을 볼 수 있나 — 세계형을 끈 동안의 세계형 게시판도 "볼 수 있는 사람" 칸으로만 봐요 */
const seeTarget = (b: BoardRow) => boardTarget(b.kind === "world" ? { ...b, world_on: true } : b);
const nameTaken = async (tx: Tx, name: string, except: string | null = null) =>
  (await tx`select 1 from app.boards where deleted_at is null and lower(btrim(name)) = lower(btrim(${name})) and id is distinct from ${except} limit 1`).length > 0;

/** 보는 사람이 읽을 수 있는 이 게시판의 글 수(DB의 읽기 규칙과 같은 함수 — 문 틀이 넣은 "지금 보는 사람" · 통과표로) */
async function readableCount(tx: Tx, boardId: string): Promise<number> {
  const [r] = await tx`
    select count(*)::int as n from app.posts p
    where p.board_id = ${boardId}
      and app.post_rule(p.id, p.board_id, p.vis, p.author_id, p.deleted_at,
                        (select app.viewable_boards()), (select app.passed_posts()), (select app.viewer_id()), (select app.my_role()))`;
  return (r?.n as number | undefined) ?? 0;
}

/** 이름이 겹쳐 DB 색인이 거절하면 그 물음만 되돌리고 "이미 있는 이름"(둘이 동시에 같은 이름 — 서버 오류로 끝나지 않게) */
async function uniqueName<T>(tx: Tx, fn: (sp: Tx) => Promise<T>): Promise<T | "taken"> {
  try {
    return await tx.savepoint((sp) => fn(sp as unknown as Tx));
  } catch (e) {
    if ((e as { code?: string; constraint_name?: string }).code === "23505" && (e as { constraint_name?: string }).constraint_name === "boards_name_live") return "taken";
    throw e;
  }
}

/** 새 줄의 메뉴 차례(맨 아래) + 메뉴가 꽉 찼나 — 홈 설정 줄을 잠깐 붙잡아 차례로 */
async function nextSlot(tx: Tx): Promise<{ ord: number; full: boolean }> {
  await tx`select 1 from app.home_public for update`;
  const [r] = await tx`
    select coalesce(max(ord), 0) + 1 as ord,
      count(*) filter (where deleted_at is null)::int as live
    from app.boards`;
  return { ord: Number(r!.ord), full: (r!.live as number) >= BOARD_LIMITS.max };
}

async function insertBoard(tx: Tx, b: BoardRow): Promise<BoardRow | "taken"> {
  const row: Raw = { ...b, list_font: b.list_font ?? null, look: b.look ?? null, icon: b.icon ?? null, todo_mode: b.todo_mode ?? null };
  for (const k of ["list_font", "look", "icon"]) if (row[k] !== null) row[k] = tx.json(row[k] as never);
  const cols = ["id", "t", "kind", "name", "in_menu", "on_desk", "ord", "view", "write", "comments", "show_pw", "show_member", "list_theme", "per_pc", "per_mob", "todo_mode", "list_font", "look", "icon", "url", "new_tab"];
  const got = await uniqueName(tx, async (sp) => (await sp`insert into app.boards ${sp(row, ...cols)} returning *`) as unknown as Raw[]);
  return got === "taken" ? "taken" : toBoard(got[0]!);
}

/* ── 목록은 읽기 문(lib/server/doors/boards.ts의 board_admin_list) ── */

/** 새 게시판 — 이름(같은 이름 금지) + 종류(만든 뒤 못 바꿔요 · 세계형은 세계형을 쓰는 홈에서만) · 메뉴 맨 아래에 붙어요 */
export const board_create = defineDoor<unknown, AdminBoardItem>({
  name: "board_create",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: args[0] }),
  run: async (ctx, raw) => {
    const a = can(ctx.viewer, "board.manage");
    if (!isOk(a)) return refuse(a);
    const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    if (Object.keys(r).some((k) => k !== "name" && k !== "kind")) return invalid("patch");
    const name = cleanBoardName(r.name);
    const worldOn = r.kind === "world" && (await ctx.tx`select 1 from app.w_home where use_world`).length > 0;
    const kind = (BOARD_KINDS_V1 as readonly unknown[]).includes(r.kind) || worldOn ? (r.kind as BoardKind) : null;
    if (!name || !kind) return invalid(...(!name ? ["name"] : []), ...(!kind ? ["kind"] : []));
    const slot = await nextSlot(ctx.tx);
    if (await nameTaken(ctx.tx, name)) return invalid("name_taken");
    if (slot.full) return { ok: false, error: "blocked", reason: "board_full" };
    const row = await insertBoard(ctx.tx, { ...newBoardDefaults(kind), id: newId(), name, ord: slot.ord, deleted_at: null, deleted_by: null });
    if (row === "taken") return invalid("name_taken");
    if (worldOn) row.world_on = true;
    await writeAudit(ctx.tx, ctx.now, ctx.viewer.id, "board.create", { kind: "board", label: name }, { kind });
    return done({ ...boardItem(row), count: 0 });
  },
});

/** 메뉴의 바깥 링크 — 이름 · 주소(https만) · 새 창으로 열기 */
export const link_create = defineDoor<unknown, AdminBoardItem>({
  name: "link_create",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: args[0] }),
  run: async (ctx, raw) => {
    const a = can(ctx.viewer, "board.manage");
    if (!isOk(a)) return refuse(a);
    const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    if (Object.keys(r).some((k) => k !== "name" && k !== "url" && k !== "new_tab")) return invalid("patch");
    const name = cleanBoardName(r.name);
    const url = cleanLinkUrl(r.url);
    if (!name || !url || (r.new_tab !== undefined && typeof r.new_tab !== "boolean")) return invalid(...(!name ? ["name"] : []), ...(!url ? ["url"] : []));
    const slot = await nextSlot(ctx.tx);
    if (await nameTaken(ctx.tx, name)) return invalid("name_taken");
    if (slot.full) return { ok: false, error: "blocked", reason: "board_full" };
    const row = await insertBoard(ctx.tx, {
      ...newBoardDefaults("posting"),
      t: "link",
      kind: null,
      list_theme: null,
      comments: "off",
      todo_mode: null,
      id: newId(),
      name,
      url,
      new_tab: r.new_tab !== false,
      on_desk: false,
      ord: slot.ord,
      deleted_at: null,
      deleted_by: null,
    });
    if (row === "taken") return invalid("name_taken");
    return done({ ...boardItem(row), count: 0 });
  },
});

/** 게시판 · 바깥 링크 고치기 — 보낸 칸만(checkBoardPatch) · 권한 칸이 있으면 board.perm도 */
export const board_update = defineDoor<{ id: unknown; raw: unknown }, AdminBoardItem>({
  name: "board_update",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], raw: args[1] } }),
  run: async (ctx, input) => {
    const v = ctx.viewer;
    const b = await liveBoard(ctx.tx, input.id);
    if (!b || (b.t === "board" && !isOk(can(v, "board.view", seeTarget(b))))) return NOT_FOUND;
    const a = can(v, "board.manage");
    if (!isOk(a)) return refuse(a);
    const c = checkBoardPatch(b, input.raw);
    if (!c.ok) return invalid(c.field);
    if (c.perm) {
      const p = can(v, "board.perm");
      if (!isOk(p)) return refuse(p);
    }
    if (c.value.name !== undefined && (await nameTaken(ctx.tx, c.value.name, b.id))) return invalid("name_taken");
    const patch: Raw = { ...c.value };
    const keys = Object.keys(patch);
    if (!keys.length) return done({ ...boardItem(b), count: b.t === "link" ? 0 : await readableCount(ctx.tx, b.id) });
    if ("list_font" in patch && patch.list_font !== null) patch.list_font = ctx.tx.json(patch.list_font as never);
    const got = await uniqueName(ctx.tx, async (sp) => (await sp`update app.boards set ${sp(patch, ...keys)} where id = ${b.id} returning *`) as unknown as Raw[]);
    if (got === "taken") return invalid("name_taken");
    if (!got[0]) return NOT_FOUND;
    const row = toBoard({ ...got[0], world_on: b.world_on });
    const changed = boardPermChanged(b as unknown as Record<string, unknown>, c.value as Record<string, unknown>);
    if (changed.length) await writeAudit(ctx.tx, ctx.now, v.id, "board.perm", { kind: "board", label: row.name }, { fields: changed });
    return done({ ...boardItem(row), count: row.t === "link" ? 0 : await readableCount(ctx.tx, row.id) });
  },
});

/** 메뉴 순서 — 메뉴에 있는 것 전부를 새 차례로(빠지거나 남는 번호가 있으면 거절) */
export const board_order = defineDoor<unknown, { done: true }>({
  name: "board_order",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: args[0] }),
  run: async (ctx, ids) => {
    const a = can(ctx.viewer, "board.manage");
    if (!isOk(a)) return refuse(a);
    const all = (await liveBoards(ctx.tx)).map((b) => b.id);
    if (!Array.isArray(ids) || ids.length !== all.length || new Set(ids).size !== ids.length || !ids.every((x) => typeof x === "string" && all.includes(x))) return invalid("ids");
    await ctx.tx`
      update app.boards b set ord = x.n
      from unnest(${ids as string[]}::text[]) with ordinality as x(id, n)
      where b.id = x.id`;
    return done({ done: true as const });
  },
});

/** 게시판 지우기 — 글째 휴지통으로(되살리기는 휴지통에서 · D4 3-1 다 · D2 4-6) */
export const board_delete = defineDoor<{ id: unknown }, { count: number }>({
  name: "board_delete",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, input) => {
    const v = ctx.viewer;
    const b = await liveBoard(ctx.tx, input.id);
    if (!b || b.t !== "board" || !isOk(can(v, "board.view", seeTarget(b)))) return NOT_FOUND;
    const a = can(v, "board.delete");
    if (!isOk(a)) return refuse(a);
    const count = await readableCount(ctx.tx, b.id);
    const gone = await ctx.tx`update app.boards set deleted_at = ${ctx.now}::timestamptz, deleted_by = ${v.id} where id = ${b.id} and deleted_at is null returning id`;
    if (!gone.length) return NOT_FOUND; // 같은 순간에 다른 쪽이 먼저 지웠어요
    await writeAudit(ctx.tx, ctx.now, v.id, "board.delete", { kind: "board", label: b.name });
    return done({ count });
  },
});

/** 바깥 링크 지우기 — 메뉴 항목만 사라져요(되돌리기 없음 · D4 3-1 다) */
export const link_delete = defineDoor<{ id: unknown }, { id: string }>({
  name: "link_delete",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, input) => {
    const b = await liveBoard(ctx.tx, input.id);
    if (!b || b.t !== "link") return NOT_FOUND;
    const a = can(ctx.viewer, "board.manage");
    if (!isOk(a)) return refuse(a);
    const gone = await ctx.tx`delete from app.boards where id = ${b.id} and t = 'link' returning id`;
    if (!gone.length) return NOT_FOUND;
    return done({ id: b.id });
  },
});

/**
 * 게시판 꾸밈(요청 2026-12-04 · lib/data/boardLook.ts) — 주인 · "게시판 설정"을 맡은 공동 작성자만(board.manage).
 * 뒷배경 사진: 이미 이 게시판의 꾸밈 그림이면 그대로. **새 그림을 붙이는 일은 사진 저장소(B5)가 생긴 뒤에** 돼요 —
 * 그 전에는 "그림 칸이 틀림"이에요(남이 올린 그림 · 글 사진을 끼워 넣지 못하게 처음부터 닫아 둬요 · X1-15).
 */
export const board_look = defineDoor<{ id: unknown; raw: unknown }, { done: true }>({
  name: "board_look",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { id: args[0], raw: args[1] } }),
  run: async (ctx, input) => {
    const v = ctx.viewer;
    const b = await liveBoard(ctx.tx, input.id);
    if (!b || b.t !== "board" || !isOk(can(v, "board.view", seeTarget(b)))) return NOT_FOUND;
    const a = can(v, "board.manage");
    if (!isOk(a)) return a.result === "blocked" ? { ok: false, error: "blocked", reason: a.reason } : FORBIDDEN;
    const c = checkBoardLook(input.raw);
    if (!c.ok) return invalid(c.field);
    const look = c.value;
    // 사진은 고른 때만 남겨요(단색 · 테마로 바꾸면 그림은 지움)
    const img = look.back.mode === "photo" ? look.back.img : null;
    // 새 사진(B5): 내가 올린 떠도는 그림만 이 게시판의 꾸밈 그림으로 붙여 공개 통으로 옮기고, 이미 이 게시판의 꾸밈 그림이면 그대로(X1-15 · D10-B4 60)
    let keep: string | null = null;
    if (img && "file" in img) {
      const pick = await pickBoardDecor(ctx.tx, v.id, b.id, img.file);
      if (!pick) return invalid("img");
      if (pick.adopt) await adoptAsBoardDecor(ctx.tx, ctx.store(), pick.adopt, b.id, ctx.afterCommit);
      keep = pick.keep ?? pick.adopt?.id ?? null;
    }
    // 더는 안 쓰는 이 게시판의 꾸밈 그림을 지워요(가짜 문 dropBoardDecor와 같은 뜻 — 저장소의 파일은 저장이 끝난 뒤)
    const hasDecor = (await ctx.tx`select 1 from app.files where state = 'decor' and board_id = ${b.id} limit 1`).length > 0;
    if (hasDecor) await dropBoardDecor(ctx.tx, ctx.store(), b.id, [keep], ctx.afterCommit);
    const value = { ...look, back: { ...look.back, img } };
    await ctx.tx`update app.boards set look = ${ctx.tx.json(value as never)} where id = ${b.id}`;
    return done({ done: true as const });
  },
});
