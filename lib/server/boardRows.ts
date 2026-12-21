import "server-only";
import type { BoardRow, MemoInfo, PostRow } from "@/lib/data/types";
import { MEMO_NEW_SCAN } from "@/lib/config/limits";
import type { Tx } from "./db";

/**
 * 게시판 · 글 줄을 DB에서 읽어 화면의 형(lib/data/types.ts)으로 바꾸는 도우미(백엔드 B4).
 *
 * - 읽기 문은 "그 사람으로 내려가서" 불러요 — 그래서 여기의 물음은 DB의 읽기 규칙(0004)이 내준 줄만 받아요.
 * - **가벼운 칸**(LIGHT): 목록을 짜는 데 쓰는 칸만 — 본문 · 찾기용 글 · 대표 그림 없이(24 문서 R2).
 *   종류마다의 내용 묶음(data)에서도 정렬 · 거르기에 쓰는 몇 칸만 덜어 와요(메모 상태 · 투두 끝냄 · 세션 룰과 날짜 · 앨범 묶음 · 댓글 설정).
 *   이 쪽에 보일 줄만 FULL로 다시 받아요.
 * - 비어 있는 칸(null)은 형의 "없음"(undefined)으로 둬요(가짜 자료에 그 칸이 없는 줄과 같은 모양 — 화면은 둘을 같게 봐요).
 */

const iso = (v: unknown): string | null => (v instanceof Date ? v.toISOString() : typeof v === "string" ? v : null);
type Raw = Record<string, unknown>;

export function toBoard(r: Raw): BoardRow {
  const b: BoardRow = {
    id: r.id as string,
    t: r.t as BoardRow["t"],
    kind: (r.kind as BoardRow["kind"]) ?? null,
    name: r.name as string,
    in_menu: r.in_menu as boolean,
    on_desk: r.on_desk as boolean,
    ord: Number(r.ord),
    view: r.view as BoardRow["view"],
    write: r.write as BoardRow["write"],
    comments: r.comments as BoardRow["comments"],
    show_pw: r.show_pw as BoardRow["show_pw"],
    show_member: r.show_member as BoardRow["show_member"],
    list_theme: (r.list_theme as string | null) ?? null,
    per_pc: r.per_pc as number,
    per_mob: r.per_mob as number,
    url: (r.url as string | null) ?? null,
    new_tab: r.new_tab as boolean,
    deleted_at: iso(r.deleted_at),
    deleted_by: (r.deleted_by as string | null) ?? null,
  };
  if (r.todo_mode != null) b.todo_mode = r.todo_mode as "todo" | "wish";
  if (r.list_font != null) b.list_font = r.list_font as BoardRow["list_font"];
  if (r.look != null) b.look = r.look as BoardRow["look"];
  if (r.icon != null) b.icon = r.icon as BoardRow["icon"];
  if (b.kind === "world") b.world_on = r.world_on === true; // 물음이 app.w_on()을 같이 받아 와요(안 받아 왔으면 꺼진 것)
  return b;
}

/** 글 한 줄 — FULL이면 본문까지, LIGHT면 덜어 온 내용 묶음 · 찾기용 글 없이 */
export function toPost(r: Raw): PostRow {
  const p: PostRow = {
    id: r.id as string,
    board_id: r.board_id as string,
    kind: r.kind as PostRow["kind"],
    author_id: (r.author_id as string | null) ?? null,
    title: (r.title as string | null) ?? "",
    vis: r.vis as PostRow["vis"],
    tags: (r.tags as string[] | null) ?? [],
    pinned: (r.pinned as boolean | null) ?? false,
    search_text: (r.search_text as string | null) ?? "",
    data: (r.data as PostRow["data"] | null) ?? {},
    created_at: iso(r.created_at)!,
    updated_at: iso(r.updated_at) ?? iso(r.created_at)!,
    deleted_at: iso(r.deleted_at),
    deleted_by: (r.deleted_by as string | null) ?? null,
  };
  if (r.manual_ord != null) p.manual_ord = r.manual_ord as number;
  if (r.cover != null) p.cover = r.cover as PostRow["cover"];
  return p;
}

/**
 * 이 게시판의 읽을 수 있는 글 — 가벼운 칸만 + 검색 말이 찾기용 글에 들었나(hit).
 * - 줄마다 받는 것: 번호 · 제목 · 공개 범위 · 태그 · 올린 때 + 그 게시판 종류가 정렬 · 거르기에 쓰는 칸만
 *   (메모 = 상태 · 고정 / 투두 = 끝냄 · 끝낸 때 / 세션 = 룰 · 플레이 날짜 / 앨범 = 묶음 / 프로필 = 내가 정한 순서).
 *   쓴 사람은 비공개 · 비밀번호 글에만(그 글을 읽을 수 있는 까닭이 "내가 쓴 글"일 때 can()이 알아야 해서) — 줄이 가벼워요(실험 13).
 * - 검색은 DB가 견줘요(찾기용 글을 받아 오지 않으려고 · 실험 14): 작은 글자로 바꿔 글자 그대로 들었나(strpos) —
 *   가짜 문의 "toLowerCase().includes"와 같은 뜻이에요. 비밀번호 글의 본문 · 태그로는 안 걸려요(그 줄은 여기에 없어요 — D7 D6).
 */
/**
 * 목록을 세는 데 쓰는 가벼운 줄(그 게시판의 읽을 수 있는 글 전부 — 쪽 · "전체 N" · 태그 수를 화면과 같은 함수로 세려고).
 * 제목은 "가나다순"일 때만 받아요(그 밖에는 이 쪽에 보일 줄의 제목을 itemsOf가 따로 받아요) — 글이 많은 게시판에서
 * 목록 한 번에 DB에서 받는 양을 줄이려고(B16 예산 · 큰 홈 실측). 그래도 글 수에 비례해요(D10-B16 · 확정 2026-12-14 "알고 두기").
 */
export async function lightPosts(tx: Tx, board: Pick<BoardRow, "id" | "kind">, q: string, withTitle = true): Promise<{ rows: PostRow[]; hits: Set<string> }> {
  const k = board.kind;
  const extra =
    k === "memo"
      ? tx`, pinned, jsonb_build_object('status', data -> 'status') as data`
      : k === "todo"
        ? tx`, jsonb_strip_nulls(jsonb_build_object('done', data -> 'done', 'done_at', data -> 'done_at')) as data`
        : k === "session"
          ? tx`, jsonb_strip_nulls(jsonb_build_object('rule', data -> 'rule', 'dates', data -> 'dates')) as data`
          : k === "album"
            ? tx`, jsonb_strip_nulls(jsonb_build_object('group', data -> 'group', 'group_ord', data -> 'group_ord')) as data`
            : k === "card" || k === "pair"
              ? tx`, manual_ord`
              : tx``;
  const rows = (await tx`
    select id, ${withTitle ? tx`title,` : tx``} vis, tags, created_at, case when vis in ('private', 'password') then author_id end as author_id ${extra}
      ${q ? tx`, strpos(lower(search_text), ${q}) > 0 as hit` : tx``}
    from app.posts where board_id = ${board.id}`) as unknown as Raw[];
  const hits = new Set<string>();
  for (const r of rows) if (r.hit === true) hits.add(r.id as string);
  return { rows: rows.map((r) => toPost({ ...r, board_id: board.id, kind: k })), hits };
}

/** 잠금 줄 후보 — 정해진 칸만 주는 함수(app.post_locks)에서. 멤버 공개 글은 제목이 없어요 */
export async function lockPosts(tx: Tx, boardId: string): Promise<PostRow[]> {
  // 잠금 줄은 제 날짜 자리에만 쓰고(D4 3-6) 답에는 정해진 칸만 실려요(lib/data/readCore.ts의 lockRow)
  const rows = (await tx`select id, kind, vis, title, created_at from app.post_locks(${boardId})`) as unknown as Raw[];
  return rows.map((r) => toPost({ ...r, board_id: boardId, author_id: null, tags: [], pinned: false, data: {}, updated_at: r.created_at }));
}

const FULL = (tx: Tx) => tx`id, board_id, kind, author_id, title, vis, tags, pinned, manual_ord, cover, data, created_at, updated_at`;

/** 이 쪽에 보일 줄(번호로) — 본문까지. 읽기 규칙이 못 읽는 글은 빼요 */
export async function fullPosts(tx: Tx, ids: readonly string[]): Promise<Map<string, PostRow>> {
  if (!ids.length) return new Map();
  const rows = (await tx`select ${FULL(tx)} from app.posts where id = any(${ids as string[]})`) as unknown as Raw[];
  return new Map(rows.map((r) => [r.id as string, toPost(r)]));
}

/** 글 · 댓글에 붙일 이름 — 번호들 → 닉네임 · 주인인가(app.member_names — 아이디 · 역할은 안 와요) */
export async function namesOf(tx: Tx, ids: Iterable<string | null>): Promise<Map<string, { nickname: string; owner: boolean }>> {
  const list = [...new Set([...ids].filter((x): x is string => !!x))];
  if (!list.length) return new Map();
  const rows = (await tx`select id, nickname, is_owner from app.member_names(${list})`) as unknown as Raw[];
  return new Map(rows.map((r) => [r.id as string, { nickname: r.nickname as string, owner: r.is_owner === true }]));
}

/** 살아 있는 댓글 수(읽기 규칙이 지운 댓글 · 못 읽는 글의 댓글을 빼요) */
export async function commentCounts(tx: Tx, ids: readonly string[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const rows = (await tx`select post_id, count(*)::int as n from app.comments where post_id = any(${ids as string[]}) group by post_id`) as unknown as Raw[];
  return new Map(rows.map((r) => [r.post_id as string, r.n as number]));
}

/**
 * 메모 타래의 낱장 수 · 마지막 때 · 남이 쓴 낱장의 때(마지막 MEMO_NEW_SCAN개) · 이 사람의 본 곳 — 낱장 내용은 안 받아요.
 * 본 곳(seen — 백엔드 B7)은 withSeen일 때만(승인된 사람 · can memo.seen): 읽기 규칙(0007 read_memo_seen)이 본인 줄만 내주고,
 * 줄이 없는 타래는 그 사람이 승인된 때(승인한 때가 없으면 신청한 때 — 가짜 문 seenOf와 같은 뜻). 물음 하나로 받아요.
 * 낱장이 하나도 안 보이는 타래도 칸을 채워 돌려줘요(낱장 0).
 */
export async function memoInfos(tx: Tx, ids: readonly string[], viewerId: string | null, withSeen = false): Promise<Map<string, MemoInfo>> {
  if (!ids.length) return new Map();
  const rows = (await tx`
    select post_id, count(*)::int as n, max(created_at) as last_at,
      (array_agg((extract(epoch from created_at) * 1000)::bigint order by created_at desc) filter (where author_id is null or author_id is distinct from ${viewerId}))[1:${MEMO_NEW_SCAN}] as others
    from app.memo_entries where post_id = any(${ids as string[]}) group by post_id`) as unknown as Raw[];
  const out = new Map<string, MemoInfo>(ids.map((id) => [id, { count: 0, last_at: null, others: [] }]));
  for (const r of rows) {
    const others = ((r.others as unknown[] | null) ?? []).map((x) => new Date(Number(x)).toISOString()).reverse();
    out.set(r.post_id as string, { count: r.n as number, last_at: iso(r.last_at), others });
  }
  if (withSeen && viewerId) {
    const seen = (await tx`
      select x.id, coalesce(s.seen_at, (select coalesce(m.approved_at, m.applied_at) from app.members m where m.id = ${viewerId})) as seen
      from unnest(${ids as string[]}::text[]) as x(id)
      left join app.memo_seen s on s.post_id = x.id and s.member_id = ${viewerId}`) as unknown as Raw[];
    for (const r of seen) {
      const at = iso(r.seen);
      const info = out.get(r.id as string);
      if (info && at) info.seen = at;
    }
  }
  return out;
}
