import "server-only";
import type { PostTarget } from "@/lib/auth/types";
import { memoSearchText } from "@/lib/data/memo";
import { postTargetOf } from "@/lib/data/readCore";
import type { BoardRow, PostRow } from "@/lib/data/types";
import { toBoard, toPost } from "./boardRows";
import type { Tx } from "./db";
import { plainText, type Blocks } from "@/lib/richtext/blocks";
import { isIdLike } from "./ids";

/**
 * 쓰기 문이 글 · 게시판 한 줄을 읽는 길(백엔드 B6) — 쓰기 문은 서버 그대로 읽어요(D10-B1 ⑫). 그래서 지운 글 · 못 읽는 글도
 * 줄이 나오고, "이 사람이 해도 되나"는 늘 화면과 같은 `can()`이 정해요(가짜 문의 postTarget과 같은 모양).
 *
 * - 비밀번호를 푼 브라우저인가 = 문 틀이 넣은 통과표(app.pass_key)로 app.passed_posts()가 봐요(가짜 문의 hasPass와 같은 뜻).
 * - lock: 그 줄을 붙잡아요 — share = 다른 요청이 그 글을 지우거나 고치는 동안 기다림(댓글 · 쓰던 글 — D7 R17) /
 *   update = 내가 바꿀 줄(지우기 · 되살리기 — 둘이 같은 줄을 동시에 바꾸면 늦은 쪽은 바뀐 뒤의 모습을 봐요 · R21).
 */

type Raw = Record<string, unknown>;
export type Lock = "none" | "share" | "update";

export type PostWithTarget = { p: PostRow; b: BoardRow; t: PostTarget };

/** 글 한 줄 + 게시판 + 권한 함수의 모양(없으면 null) */
export async function postWithTarget(tx: Tx, id: unknown, lock: Lock = "none"): Promise<PostWithTarget | null> {
  if (!isIdLike(id)) return null;
  const tail = lock === "share" ? tx`for share of p` : lock === "update" ? tx`for update of p` : tx``;
  const [r] = (await tx`
    select p.*, p.id = any(app.passed_posts()) as passed,
      exists (select 1 from app.members m where m.id = p.author_id and m.role = 'owner') as author_owner
    from app.posts p where p.id = ${id} ${tail}`) as unknown as Raw[];
  if (!r) return null;
  const [b] = (await tx`select * from app.boards where id = ${r.board_id as string}`) as unknown as Raw[];
  if (!b) return null;
  const p = toPost(r);
  const board = toBoard(b);
  return { p, b: board, t: postTargetOf(p, board, r.author_owner === true, r.passed === true) };
}

/** 글 여럿(지우기 · 되살리기 — 요청 차례대로 · 한꺼번에 붙잡아요: 번호 차례로 잠가 서로 기다리다 멈추지 않게) */
export async function postsWithTarget(tx: Tx, ids: readonly string[], lock: Lock = "none"): Promise<Map<string, PostWithTarget>> {
  const want = [...new Set(ids.filter(isIdLike))];
  if (!want.length) return new Map();
  const tail = lock === "share" ? tx`for share of p` : lock === "update" ? tx`for update of p` : tx``;
  const rows = (await tx`
    select p.*, p.id = any(app.passed_posts()) as passed,
      exists (select 1 from app.members m where m.id = p.author_id and m.role = 'owner') as author_owner
    from app.posts p where p.id = any(${want}) order by p.id ${tail}`) as unknown as Raw[];
  const boardIds = [...new Set(rows.map((r) => r.board_id as string))];
  const boards = new Map(((boardIds.length ? await tx`select * from app.boards where id = any(${boardIds})` : []) as unknown as Raw[]).map((b) => [b.id as string, toBoard(b)]));
  const out = new Map<string, PostWithTarget>();
  for (const r of rows) {
    const board = boards.get(r.board_id as string);
    if (!board) continue;
    const p = toPost(r);
    out.set(p.id, { p, b: board, t: postTargetOf(p, board, r.author_owner === true, r.passed === true) });
  }
  return out;
}

/** 게시판 한 줄(바깥 링크 · 지운 게시판 · 세계형도 줄은 나와요 — 권한은 can()이 정해요) */
export async function boardRow(tx: Tx, id: unknown, lock: Lock = "none"): Promise<BoardRow | null> {
  if (!isIdLike(id)) return null;
  const tail = lock === "share" ? tx`for share` : lock === "update" ? tx`for update` : tx``;
  const [b] = (await tx`select * from app.boards where id = ${id} ${tail}`) as unknown as Raw[];
  return b ? toBoard(b) : null;
}

/** 이 사람이 읽을 수 있는 글 가운데 이 번호들(DB의 읽기 규칙과 같은 함수 — 쓰기 문에서도 지금 보는 사람 · 통과표로 셈) */
export async function readableIds(tx: Tx, ids: readonly string[], where: { kind?: string; author?: string | null } = {}): Promise<Set<string>> {
  const want = [...new Set(ids.filter(isIdLike))];
  if (!want.length) return new Set();
  const rows = (await tx`
    select id from app.posts
    where id = any(${want}) and app.can_read_post(id)
      ${where.kind ? tx`and kind = ${where.kind}` : tx``}
      ${where.author !== undefined ? tx`and author_id = ${where.author}` : tx``}`) as unknown as Raw[];
  return new Set(rows.map((r) => r.id as string));
}

/** 닉네임 · 주인인가(승인된 사람만 — 나간 사람 · 모르는 번호는 없어요). 글 · 댓글 · 휴지통 줄에 붙여요 */
export async function nicknames(tx: Tx, ids: Iterable<string | null>): Promise<Map<string, { nickname: string; owner: boolean }>> {
  const list = [...new Set([...ids].filter((x): x is string => !!x))];
  if (!list.length) return new Map();
  const rows = (await tx`select id, nickname, role = 'owner' as owner from app.members where id = any(${list})`) as unknown as Raw[];
  return new Map(rows.map((r) => [r.id as string, { nickname: r.nickname as string, owner: r.owner === true }]));
}

/** 메모 타래의 찾기용 글을 살아 있는 낱장으로 다시(낱장을 잇거나 고치거나 지우거나 되살리거나 영구 삭제하면 · 타래 제목 · 태그를 바꾸면 — 가짜 문 searchOf) */
export async function refreshMemoSearch(tx: Tx, postId: string): Promise<void> {
  const [p] = (await tx`select title, tags from app.posts where id = ${postId}`) as unknown as Raw[];
  if (!p) return;
  const rows = (await tx`select body from app.memo_entries where post_id = ${postId} and deleted_at is null order by created_at, id`) as unknown as Raw[];
  const text = memoSearchText(p.title as string, rows.map((r) => plainText(r.body as Blocks)), (p.tags as string[]) ?? []);
  await tx`update app.posts set search_text = ${text} where id = ${postId}`;
}
