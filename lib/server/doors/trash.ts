import "server-only";
import { can, isOk } from "@/lib/auth/can";
import type { PostTarget, TrashTarget, Viewer } from "@/lib/auth/types";
import { TRASH_DAYS } from "@/lib/config/limits";
import { restoredName } from "@/lib/data/boards";
import { boardTarget, postTargetOf, trashChildLabel } from "@/lib/data/readCore";
import type { BoardRow, Fail, TrashItem, WidgetRow } from "@/lib/data/types";
import { widgetFilesAfterPurge } from "@/lib/data/widgetInput";
import { plainText, type Blocks } from "@/lib/richtext/blocks";
import { dropWorldFiles } from "@/lib/world/server/pics";
import { WORLD_LIMITS } from "@/lib/world/limits";
import { worldNameKey } from "@/lib/world/input";
import { writeAudit } from "../audit";
import { toBoard, toPost } from "../boardRows";
import type { Tx } from "../db";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid, type DoorCtx } from "../door";
import { removeFiles } from "../files/refs";
import { isIdLike } from "../ids";
import { nicknames, refreshMemoSearch } from "../posts";

/**
 * 휴지통(D2 4-6 · D3 10장 · D7 J · X1-11 · 25 문서 6장 B6) — 가짜 문(lib/data/fake/read.ts의 trash_list · write.ts의
 * trash_restore · trash_purge · backup.ts의 trash_empty)과 같은 이름 · 같은 답.
 *
 * - 휴지통에 있는 것: 지운 게시판(글째 한 줄) · 지운 글 · 지운 메모 낱장 · 지운 위젯(B10) · 지운 댓글(글째 지워진 낱장 · 댓글은 글 한 줄에 같이).
 *   위젯은 지운 사람 · 주인 · 휴지통을 맡은 공동 작성자가 봐요(D2 4-6). 그 테마를 지우면 위젯 줄도 같이 없어져요(0009).
 * - 누가 무엇을 보나(can()의 trash.see): 내가 지운 것 / \"모든 사람의 휴지통\"을 맡은 공동 작성자는 남이 지운 것도(남의 비공개 글은 빼고 ·
 *   개수에도 안 셈) / 주인은 전부. 게시판 줄 영구 삭제는 주인만(X1-11) · 되살리기는 \"게시판 설정\" + \"게시판 권한 · 지우기\".
 * - 지운 줄은 DB의 읽기 규칙에서 빠져서, **목록은 서버 그대로** 읽어요(reads: \"server\" — tests/access/serverReads.ts).
 *   그래서 can()과 이 문이 고르는 칸이 유일한 겹이라, 정답지에 서버 문 줄(J1 · J2 · J2-b · I3-trash)이 꼭 같이 있어요.
 * - 지운 댓글 · 메모 낱장의 **내용 앞머리**는 그 글을 지금 읽을 수 있는 사람에게만 실어요(아니면 종류 이름만 — J2-b ·
 *   lib/data/readCore.ts의 trashChildLabel). 줄 자체와 되살리기 · 영구 삭제는 trash.see 그대로예요.
 * - 되살리기 · 영구 삭제는 고른 줄을 먼저 붙잡아요 — 둘이 같은 것을 동시에 하면 한쪽만 되고 늦은 쪽은 \"없음\"(R21).
 *   하나라도 안 되면 통째로 안 해요(R18).
 * - 영구 삭제는 줄을 지우고(딸린 댓글 · 낱장 · 연결 · 글 비밀 · 통과표 · 쓰던 글 · 사진 줄은 DB가 같이 지움),
 *   저장소의 사진 파일은 저장이 끝난 뒤에 지워요. 놓친 파일은 날마다 도는 \"떠도는 파일\" 정리(B14)가 찾아요.
 * - 세계형: 지운 세계도 한 줄(이름만). 지운 사람 · 주인 · 휴지통을 맡은 공동 작성자가 보고 되살려요 — 준비 중인 채로 지운 세계는 맡은 공동 작성자에게도
 *   없는 것처럼(D6a 15장 ④ · D7 M12 · M13). 영구 삭제는 주인만. 세계형 게시판을 영구 삭제하면 그 안의 세계 · 세계 파일도 같이 지워져요.
 * - 관리 기록: 게시판 되살리기 · 영구 삭제 · 휴지통 비우기(D3 4장).
 */

type Raw = Record<string, unknown>;
const done = <T>(data: T) => ({ ok: true as const, data });
const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v));

function refuse(a: ReturnType<typeof can>): Fail {
  if (a.result === "notfound") return NOT_FOUND;
  if (a.result === "blocked") return { ok: false, error: "blocked", reason: a.reason };
  return FORBIDDEN;
}

/** 휴지통의 한 줄 — 권한 함수의 칸(t) + 목록에 실을 칸을 만드는 데 쓰는 것 */
export type TrashEntry = Entry;
type Entry = {
  id: string;
  kind: TrashItem["kind"];
  label: string;
  deleted_at: string;
  t: TrashTarget;
  /** 게시판 줄 = 그 게시판 · 그 밖 = 글이 있던 게시판 · 위젯 = 빈 글자 */
  board_id: string;
  /** 글 · 낱장 · 댓글이 붙은 글의 종류(게시판 줄이 없을 때의 예비 값) */
  post_kind: string | null;
  /** 낱장 · 댓글이면 붙은 글 */
  post_id: string | null;
};

const ownerExpr = (tx: Tx, col: "p.author_id" | "e.author_id" | "c.author_id") =>
  col === "p.author_id"
    ? tx`exists (select 1 from app.members m where m.id = p.author_id and m.role = 'owner')`
    : col === "e.author_id"
      ? tx`exists (select 1 from app.members m where m.id = e.author_id and m.role = 'owner')`
      : tx`exists (select 1 from app.members m where m.id = c.author_id and m.role = 'owner')`;

/** 휴지통 전부(가짜 문 trashTargets와 같은 줄 · 같은 칸). 차례: 게시판 → 글 → 낱장 → 위젯 → 댓글 */
export async function trashEntries(tx: Tx): Promise<Entry[]> {
  const out: Entry[] = [];
  const boards = (await tx`select id, name, kind, deleted_at, deleted_by from app.boards where t = 'board' and deleted_at is not null order by deleted_at, id`) as unknown as Raw[];
  for (const b of boards)
    out.push({
      id: b.id as string,
      kind: "board",
      label: b.name as string,
      deleted_at: iso(b.deleted_at),
      t: { kind: "board", deleted_by: (b.deleted_by as string | null) ?? null, author_id: null, author_is_owner: false },
      board_id: b.id as string,
      post_kind: (b.kind as string | null) ?? null,
      post_id: null,
    });
  const posts = (await tx`
    select p.id, p.title, p.kind, p.vis, p.author_id, p.board_id, p.deleted_at, p.deleted_by, ${ownerExpr(tx, "p.author_id")} as author_owner,
      exists (select 1 from app.boards b where b.id = p.board_id and b.deleted_at is not null) as board_deleted
    from app.posts p where p.deleted_at is not null order by p.deleted_at, p.id`) as unknown as Raw[];
  for (const p of posts)
    out.push({
      id: p.id as string,
      kind: "post",
      label: p.title as string,
      deleted_at: iso(p.deleted_at),
      t: {
        kind: "post",
        deleted_by: (p.deleted_by as string | null) ?? null,
        author_id: (p.author_id as string | null) ?? null,
        author_is_owner: p.author_owner === true,
        vis: p.vis as TrashTarget["vis"],
        board_deleted: p.board_deleted === true,
      },
      board_id: p.board_id as string,
      post_kind: p.kind as string,
      post_id: p.id as string,
    });
  // 타래째 지워진 낱장은 타래 한 줄에 같이(D3 10장) — 낱장은 그 타래의 공개 범위를 따라가요
  const entries = (await tx`
    select e.id, e.body, e.post_id, e.deleted_at, e.deleted_by, ${ownerExpr(tx, "e.author_id")} as author_owner,
      p.author_id, p.vis, p.board_id, p.kind,
      exists (select 1 from app.boards b where b.id = p.board_id and b.deleted_at is not null) as board_deleted
    from app.memo_entries e join app.posts p on p.id = e.post_id
    where e.deleted_at is not null and p.deleted_at is null order by e.deleted_at, e.id`) as unknown as Raw[];
  for (const e of entries)
    out.push({
      id: e.id as string,
      kind: "memo_entry",
      label: plainText(e.body as Blocks).replace(/\s+/g, " ").slice(0, 30) || "메모",
      deleted_at: iso(e.deleted_at),
      t: {
        kind: "memo_entry",
        deleted_by: (e.deleted_by as string | null) ?? null,
        author_id: (e.author_id as string | null) ?? null,
        author_is_owner: e.author_owner === true,
        vis: e.vis as TrashTarget["vis"],
        board_deleted: e.board_deleted === true,
      },
      board_id: e.board_id as string,
      post_kind: e.kind as string,
      post_id: e.post_id as string,
    });
  // 지운 위젯(F16 · D3 10장 "그 밖" · B10) — 위젯 이름으로
  const widgets = (await tx`select id, name, deleted_at, deleted_by from app.widgets where deleted_at is not null order by deleted_at, id`) as unknown as Raw[];
  for (const w of widgets)
    out.push({
      id: w.id as string,
      kind: "widget",
      label: w.name as string,
      deleted_at: iso(w.deleted_at),
      t: { kind: "widget", deleted_by: (w.deleted_by as string | null) ?? null, author_id: null, author_is_owner: false },
      board_id: "",
      post_kind: null,
      post_id: null,
    });
  // 글째 지워진 댓글은 글 한 줄에 같이(D3 10장) — 댓글은 그 글의 공개 범위를 따라가요
  const comments = (await tx`
    select c.id, c.body, c.post_id, c.deleted_at, c.deleted_by, ${ownerExpr(tx, "c.author_id")} as author_owner,
      p.author_id, p.vis, p.board_id, p.kind
    from app.comments c join app.posts p on p.id = c.post_id
    where c.deleted_at is not null and p.deleted_at is null order by c.deleted_at, c.id`) as unknown as Raw[];
  for (const c of comments)
    out.push({
      id: c.id as string,
      kind: "comment",
      label: (c.body as string).slice(0, 30),
      deleted_at: iso(c.deleted_at),
      t: {
        kind: "comment",
        deleted_by: (c.deleted_by as string | null) ?? null,
        author_id: (c.author_id as string | null) ?? null,
        author_is_owner: c.author_owner === true,
        vis: c.vis as TrashTarget["vis"],
      },
      board_id: c.board_id as string,
      post_kind: c.kind as string,
      post_id: c.post_id as string,
    });
  // 지운 세계(D6a 15장 ④) — 이름 한 줄만(소개 · 상태 · GM은 안 실어요)
  const worlds = (await tx`
    select w.id, w.name, w.board_id, w.status, w.deleted_at, w.deleted_by, b.deleted_at is not null as board_deleted
    from app.w_worlds w join app.boards b on b.id = w.board_id where w.deleted_at is not null order by w.deleted_at, w.id`) as unknown as Raw[];
  for (const w of worlds)
    out.push({
      id: w.id as string,
      kind: "world",
      label: w.name as string,
      deleted_at: iso(w.deleted_at),
      t: { kind: "world", deleted_by: (w.deleted_by as string | null) ?? null, author_id: null, author_is_owner: false, board_deleted: w.board_deleted === true, prep: w.status === "prep" },
      board_id: w.board_id as string,
      post_kind: "world",
      post_id: null,
    });
  return out;
}

function daysLeft(deletedAt: string, now: Date): number {
  const passed = Math.floor((now.getTime() - Date.parse(deletedAt)) / 86_400_000);
  return Math.max(0, TRASH_DAYS - passed);
}

/** 내 휴지통 목록(보는 사람이 볼 수 있는 것만 · 지운 때가 최근인 것부터) */
export const trash_list = defineDoor<null, TrashItem[]>({
  name: "trash_list",
  mode: "read",
  open: "anyone",
  reads: "server", // 지운 줄은 읽기 규칙에서 빠져서 서버 그대로(can()이 trash.see로 걸러요 — tests/access/serverReads.ts)
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => {
    const { tx, viewer: v, now } = ctx;
    if (!isOk(can(v, "trash.own"))) return FORBIDDEN;
    const seen = (await trashEntries(tx)).filter((x) => isOk(can(v, "trash.see", x.t)));
    // 지운 때가 최근인 것부터(같은 때면 게시판 → 글 → 낱장 → 댓글 차례 그대로)
    const sorted = seen.map((x, i) => [x, i] as const).sort((a, b) => b[0].deleted_at.localeCompare(a[0].deleted_at) || a[1] - b[1]).map(([x]) => x);
    const boardIds = [...new Set(sorted.map((x) => x.board_id).filter(Boolean))];
    const boards = new Map(((boardIds.length ? await tx`select b.*, b.kind = 'world' and app.w_on() as world_on from app.boards b where b.id = any(${boardIds})` : []) as unknown as Raw[]).map((b) => [b.id as string, toBoard(b)]));
    const counts = await boardCounts(
      tx,
      v,
      sorted.filter((x) => x.kind === "board").map((x) => x.id),
    );
    const names = await nicknames(
      tx,
      sorted.map((x) => x.t.deleted_by),
    );
    const parents = await parentTargets(tx, sorted, boards);
    const items: TrashItem[] = sorted.map((x) => ({
      id: x.id,
      kind: x.kind,
      // 딸린 줄(댓글 · 낱장)의 내용 앞머리는 그 글을 읽을 수 있는 사람에게만 — 아니면 종류 이름만(J2-b)
      label: x.kind === "comment" || x.kind === "memo_entry" ? trashChildLabel(v, x.kind, x.label, (x.post_id && parents.get(x.post_id)) || null) : x.label,
      deleted_at: x.deleted_at,
      deleted_by_name: x.t.deleted_by ? (names.get(x.t.deleted_by)?.nickname ?? null) : null,
      days_left: daysLeft(x.deleted_at, now),
      deleted_by: x.t.deleted_by,
      author_id: x.t.author_id,
      author_is_owner: x.t.author_is_owner,
      ...(x.t.vis !== undefined ? { vis: x.t.vis } : {}),
      ...(x.t.board_deleted !== undefined ? { board_deleted: x.t.board_deleted } : {}),
      ...(x.t.prep !== undefined ? { prep: x.t.prep } : {}),
      ...(v.role === "owner" && x.t.vis === "private" ? { private_mark: true } : {}),
      ...placeOf(v, x, boards.get(x.board_id), counts),
    }));
    return done(items);
  },
});

/**
 * 딸린 줄(지운 댓글 · 메모 낱장)이 붙은 글의 권한 칸 — "이 사람이 그 글을 읽을 수 있나"를 can()에 물으려고(J2-b).
 * 이 문은 서버 그대로 읽어서(읽기 규칙이 안 걸러요) 공개 범위 · 쓴 사람 · 이 브라우저의 통과표를 여기서 직접 받아요.
 */
async function parentTargets(tx: Tx, list: Entry[], boards: Map<string, BoardRow>): Promise<Map<string, PostTarget>> {
  const ids = [...new Set(list.filter((x) => x.kind === "comment" || x.kind === "memo_entry").flatMap((x) => (x.post_id ? [x.post_id] : [])))];
  if (!ids.length) return new Map();
  const rows = (await tx`
    select p.id, p.board_id, p.kind, p.author_id, p.vis, p.created_at, p.deleted_at, p.id = any(app.passed_posts()) as passed,
      exists (select 1 from app.members m where m.id = p.author_id and m.role = 'owner') as author_owner
    from app.posts p where p.id = any(${ids})`) as unknown as Raw[];
  const out = new Map<string, PostTarget>();
  for (const r of rows) {
    const b = boards.get(r.board_id as string);
    if (b) out.set(r.id as string, postTargetOf(toPost(r), b, r.author_owner === true, r.passed === true));
  }
  return out;
}

/**
 * 휴지통 줄의 "종류 · 게시판" 칸(F21 ② · 가짜 문 trashPlace): 있던 게시판의 종류는 늘 · 이름은 보는 사람이 그 게시판을 볼 수 있을 때만.
 * 게시판 줄은 그 안의 글 수(보는 사람이 읽을 수 있는 글만 — 남의 비공개 글 수가 새지 않게 · D7 D14 · J2).
 */
function placeOf(v: Viewer, x: Entry, b: BoardRow | undefined, counts: Map<string, number>): Pick<TrashItem, "post_kind" | "board_name" | "post_count"> {
  if (x.kind === "widget") return { post_kind: null, board_name: null };
  if (x.kind === "board") return { post_kind: b?.kind ?? null, board_name: null, post_count: counts.get(x.id) ?? 0 };
  const seeBoard = !!b && b.deleted_at === null && isOk(can(v, "board.view", boardTarget(b)));
  return { post_kind: (b?.kind ?? x.post_kind ?? null) as TrashItem["post_kind"], board_name: seeBoard ? b!.name : null };
}

async function boardCounts(tx: Tx, v: Viewer, boardIds: string[]): Promise<Map<string, number>> {
  if (!boardIds.length) return new Map();
  const rows = (await tx`
    select p.board_id, count(*)::int as n from app.posts p join app.boards b on b.id = p.board_id
    where b.id = any(${boardIds}) and (p.deleted_at is null or p.deleted_at = b.deleted_at)
      and (${v.role === "owner"} or p.vis <> 'private' or p.author_id is not distinct from ${v.id})
    group by p.board_id`) as unknown as Raw[];
  return new Map(rows.map((r) => [r.board_id as string, r.n as number]));
}

/* ── 되살리기 · 영구 삭제 ───────────────────────────────── */

/** 고른 줄을 먼저 붙잡아요(같은 것을 동시에 되살리기 · 영구 삭제하면 늦은 쪽은 바뀐 뒤의 모습을 봐요 — R21) */
async function lockPicked(tx: Tx, ids: string[]): Promise<void> {
  const want = [...new Set(ids)].sort();
  if (!want.length) return;
  await tx`select id from app.boards where id = any(${want}) order by id for update`;
  await tx`select id from app.posts where id = any(${want}) order by id for update`;
  await tx`select id from app.memo_entries where id = any(${want}) order by id for update`;
  await tx`select id from app.widgets where id = any(${want}) order by id for update`;
  await tx`select id from app.comments where id = any(${want}) order by id for update`;
  await tx`select id from app.w_worlds where id = any(${want}) order by id for update`;
}

/** 이 조건에 걸리는 파일 줄을 지우고 저장소의 파일은 저장이 끝난 뒤에(DB가 같이 지울 줄도 먼저 읽어 둬요) */
async function dropFilesOf(ctx: Pick<DoorCtx, "tx" | "store" | "afterCommit">, rows: Raw[]): Promise<void> {
  if (!rows.length) return;
  await ctx.tx`delete from app.files where id = any(${rows.map((r) => r.id as string)})`;
  await removeFiles(rows, ctx.store, ctx.afterCommit);
}

export async function purgeOne(ctx: Pick<DoorCtx, "tx" | "store" | "afterCommit">, x: Entry): Promise<void> {
  const { tx } = ctx;
  if (x.kind === "board") {
    // 그 게시판의 글 · 글의 사진 · 쓰던 글과 그 사진 · 꾸밈 그림 · 로그 얼굴까지(D8 3-4 · 6-1)
    const files = (await tx`
      select id, state, type, variants from app.files
      where board_id = ${x.id}
         or post_id in (select id from app.posts where board_id = ${x.id})
         or draft_id in (select id from app.drafts where board_id = ${x.id})`) as unknown as Raw[];
    await dropFilesOf(ctx, files);
    // 세계형 게시판이면 그 안의 세계(휴지통에 있는 것도)의 파일까지 — 세계 줄과 딸린 줄은 DB가 같이 지워요
    await dropWorldFiles(ctx, ((await tx`select id from app.w_worlds where board_id = ${x.id}`) as unknown as Raw[]).map((w) => w.id as string));
    await tx`delete from app.boards where id = ${x.id}`; // 글 · 댓글 · 낱장 · 연결 · 글 비밀 · 통과표 · 쓰던 글은 DB가 같이 지워요
  } else if (x.kind === "post") {
    const files = (await tx`
      select id, state, type, variants from app.files
      where post_id = ${x.id} or draft_id in (select id from app.drafts where post_id = ${x.id})`) as unknown as Raw[];
    await dropFilesOf(ctx, files);
    await tx`delete from app.posts where id = ${x.id}`;
  } else if (x.kind === "memo_entry") {
    const [e] = (await tx`delete from app.memo_entries where id = ${x.id} returning photos`) as unknown as Raw[];
    const ids = ((e?.photos as unknown[]) ?? []).flatMap((r) => (r && typeof r === "object" && typeof (r as Raw).file === "string" ? [(r as Raw).file as string] : []));
    if (ids.length) await dropFilesOf(ctx, (await tx`select id, state, type, variants from app.files where state = 'post' and id = any(${ids})`) as unknown as Raw[]); // 그 낱장의 사진 원본도(D8 3-4)
    await refreshMemoSearch(tx, x.post_id!);
  } else if (x.kind === "widget") {
    // 줄째 지워요(지난 배치에 남은 번호는 읽을 때 건너뛰어요 — 가짜 문과 같음).
    // 위젯에 직접 올린 그림(B11 · Z32): 다른 위젯(복제 · 가져온 위젯 · 휴지통의 위젯)이 쓰면 그 위젯으로 옮겨 적고, 아무도 안 쓰면 지워요
    await tx`delete from app.widgets where id = ${x.id}`;
    const mine = (await tx`select id, state, type, variants from app.files where widget_id = ${x.id}`) as unknown as Raw[];
    if (mine.length) {
      const others = ((await tx`select id, kind, cfg from app.widgets`) as unknown as Raw[]).map((r) => ({ id: r.id as string, kind: r.kind as WidgetRow["kind"], cfg: (r.cfg as Record<string, unknown>) ?? {} }));
      const plan = widgetFilesAfterPurge(mine.map((r) => r.id as string), others);
      for (const [file, widget] of plan.keep) await tx`update app.files set widget_id = ${widget} where id = ${file}`;
      await dropFilesOf(ctx, mine.filter((r) => plan.drop.includes(r.id as string)));
    }
  } else if (x.kind === "comment") {
    await tx`delete from app.comments where id = ${x.id} or parent_id = ${x.id}`;
  } else if (x.kind === "world") {
    // 세계를 진짜 지울 때: 파일 줄(저장소의 파일은 저장이 끝난 뒤) → 세계 줄(세계 표끼리는 잠금 줄이라 딸린 줄은 DB가 같이)
    await dropWorldFiles(ctx, [x.id]);
    await tx`delete from app.w_worlds where id = ${x.id}`;
  }
}

async function restoreOne(ctx: DoorCtx, x: Entry): Promise<void> {
  const { tx, viewer: v } = ctx;
  if (x.kind === "board") {
    // 메뉴 맨 아래로 · 메뉴에 같은 이름이 있으면 뒤에 2(D3 10장)
    const taken = ((await tx`select name from app.boards where deleted_at is null and id <> ${x.id}`) as unknown as Raw[]).map((r) => r.name as string);
    const name = restoredName(x.label, taken);
    await tx`
      update app.boards set name = ${name}, deleted_at = null, deleted_by = null,
        ord = (select coalesce(max(ord), 0) + 1 from app.boards)
      where id = ${x.id}`;
    await writeAudit(tx, ctx.now, v.id, "board.restore", { kind: "board", label: name });
  } else if (x.kind === "post") {
    await tx`update app.posts set deleted_at = null, deleted_by = null where id = ${x.id}`;
  } else if (x.kind === "memo_entry") {
    await tx`update app.memo_entries set deleted_at = null, deleted_by = null where id = ${x.id}`;
    await refreshMemoSearch(tx, x.post_id!);
  } else if (x.kind === "widget") {
    // 되살리면 지울 때의 자리(꺼냄 / 넣어 둠)로 돌아와요
    await tx`update app.widgets set deleted_at = null, deleted_by = null, updated_at = ${ctx.now}::timestamptz where id = ${x.id}`;
  } else if (x.kind === "comment") {
    await tx`update app.comments set deleted_at = null, deleted_by = null where id = ${x.id} or parent_id = ${x.id}`;
  } else if (x.kind === "world") {
    // 그사이 같은 이름의 세계가 생겼으면 뒤에 2(게시판과 같음 · 이름 길이는 안 넘게)
    const taken = ((await tx`select name_key from app.w_worlds where deleted_at is null and id <> ${x.id}`) as unknown as Raw[]).map((r) => r.name_key as string);
    let name = x.label;
    for (let i = 2; taken.includes(worldNameKey(name)); i++) name = `${[...x.label].slice(0, WORLD_LIMITS.name - 1 - String(i).length).join("").trim()} ${i}`;
    await tx`update app.w_worlds set name = ${name}, name_key = ${worldNameKey(name)}, deleted_at = null, deleted_by = null, updated_at = ${ctx.now}::timestamptz where id = ${x.id}`;
    await writeAudit(tx, ctx.now, v.id, "world.restore", { kind: "world", label: name });
  }
}

/** 고른 번호들 → 휴지통 줄(하나라도 없거나 안 되면 그 답 — 가짜 문과 같은 차례) */
async function pick(tx: Tx, v: Viewer, ids: unknown, act: "trash.restore" | "trash.purge"): Promise<Entry[] | Fail> {
  if (!Array.isArray(ids) || ids.length === 0) return invalid("ids");
  await lockPicked(tx, ids.filter((x): x is string => isIdLike(x)));
  const all = await trashEntries(tx);
  const picked: Entry[] = [];
  for (const id of ids) {
    const x = all.find((y) => y.id === id);
    if (!x) return NOT_FOUND;
    const a = can(v, act, x.t);
    if (!isOk(a)) return refuse(a);
    picked.push(x);
  }
  return picked;
}

export const trash_restore = defineDoor<{ ids: unknown }, { count: number }>({
  name: "trash_restore",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { ids: args[0] } }),
  run: async (ctx, { ids }) => {
    const picked = await pick(ctx.tx, ctx.viewer, ids, "trash.restore");
    if (!Array.isArray(picked)) return picked;
    for (const x of picked) await restoreOne(ctx, x);
    return done({ count: picked.length });
  },
});

/** 영구 삭제 — 되돌릴 수 없어요(사진은 저장소에서도) */
export async function purgeAll(ctx: DoorCtx, picked: Entry[]): Promise<void> {
  const seen = new Set<string>();
  for (const x of picked) {
    const key = `${x.kind}:${x.id}`;
    if (seen.has(key)) continue; // 같은 번호를 두 번 보내도 한 번만 지워요
    seen.add(key);
    await purgeOne(ctx, x);
  }
}

export const trash_purge = defineDoor<{ ids: unknown }, { count: number }>({
  name: "trash_purge",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { ids: args[0] } }),
  run: async (ctx, { ids }) => {
    const picked = await pick(ctx.tx, ctx.viewer, ids, "trash.purge");
    if (!Array.isArray(picked)) return picked;
    await purgeAll(ctx, picked);
    await writeAudit(ctx.tx, ctx.now, ctx.viewer.id, "trash.purge", null, { count: picked.length });
    return done({ count: picked.length });
  },
});

/** 휴지통 비우기 — 보는 사람에게 보이는 것만 영구 삭제 · 공동 작성자에게 게시판 줄은 남아요(X1-11) */
export const trash_empty = defineDoor<null, { count: number; kept_boards: number }>({
  name: "trash_empty",
  mode: "write",
  open: "anyone",
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => {
    const { tx, viewer: v } = ctx;
    if (!isOk(can(v, "trash.empty"))) return FORBIDDEN;
    const all = await trashEntries(tx);
    await lockPicked(
      tx,
      all.map((x) => x.id),
    );
    const seen = (await trashEntries(tx)).filter((x) => isOk(can(v, "trash.see", x.t)));
    const picked = seen.filter((x) => isOk(can(v, "trash.purge", x.t)));
    const kept = seen.length - picked.length;
    if (!picked.length) return done({ count: 0, kept_boards: kept });
    await purgeAll(ctx, picked);
    await writeAudit(tx, ctx.now, v.id, "trash.empty", null, { count: picked.length }); // 휴지통 비우기(D3 4장)
    return done({ count: picked.length, kept_boards: kept });
  },
});
