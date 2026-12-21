/**
 * 글 읽기의 알맹이 — 가짜 문(lib/data/fake/read.ts)과 서버 문(lib/server/doors/boards.ts)이 **같이** 써요(백엔드 B4).
 *
 * 25 문서 7장 1번 "규칙을 두 번 쓰지 않아요": 목록의 정렬 · 잠금 줄의 자리 · 쪽 나누기 · 태그 세기 · 앨범 묶음 접기 ·
 * 세션 머리 값은 여기 한 곳에만 있어요. 두 문은 "자료를 어디서 가져오나"만 달라요.
 * - 가짜 문: 브라우저에 둔 가짜 자료 전부에서.
 * - 서버 문: DB에서 "그 사람으로 내려가서" 읽은 줄(읽을 수 있는 글) + 잠금 줄을 주는 함수가 준 칸만(D3 16장 C).
 *   목록의 나머지 줄은 가벼운 칸만 받아요(본문 없이 — 24 문서 R2). 이 쪽에 보일 줄만 다시 통째로 받아요.
 *
 * 이 파일은 브라우저 저장소 · DB에 닿지 않아요(순수한 계산뿐). 권한은 늘 화면과 같은 함수 `can()`에 물어요.
 */

import { can, isOk } from "@/lib/auth/can";
import type { BoardTarget, PostTarget, Viewer } from "@/lib/auth/types";
import type { BoardKind } from "@/lib/config/keys";
import { readAlbum } from "./album";
import { faceOf, readCard, type CardVersion } from "./card";
import { readMemo } from "./memo";
import { excerptOf } from "./posting";
import { checkSort, type SortKey } from "./sort";
import { readTodo } from "./todo";
import { firstDay, playMinutes, readSession } from "./trpg";
import type { BoardItem, BoardRow, LinkedPost, ListPostsResult, ListRow, LockRow, MemoInfo, PostItem, PostRow, SessionSummary } from "./types";

/* ── 칸 덜어 내기 · 모양 바꾸기 ─────────────────────────── */

/** 칸 몇 개를 뺀 복사본(문 밖으로 안 나가는 칸을 덜어 낼 때) */
export function without<T extends object, K extends keyof T>(o: T, keys: readonly K[]): Omit<T, K> {
  const copy = { ...o };
  for (const k of keys) delete copy[k];
  return copy;
}

export function boardItem(b: BoardRow): BoardItem {
  return without(b, ["deleted_at", "deleted_by"]);
}

export function boardTarget(b: BoardRow): BoardTarget {
  return {
    id: b.id,
    kind: b.kind ?? "posting",
    view: b.view,
    write: b.write,
    comments: b.comments,
    show_pw: b.show_pw,
    show_member: b.show_member,
    deleted: b.deleted_at !== null,
    ...(b.kind === "world" ? { world_on: b.world_on === true } : {}),
  };
}

/** 글 한 줄 → 권한 함수가 보는 모양. unlocked = 이 브라우저가 이 글의 비밀번호를 풀었나(서버는 통과표 · 가짜는 브라우저 저장소) */
export function postTargetOf(p: PostRow, b: BoardRow, authorIsOwner: boolean, unlocked: boolean): PostTarget {
  const data = p.data as { comments?: { on?: boolean; photos?: boolean }; status?: string };
  return {
    id: p.id,
    board: boardTarget(b),
    author_id: p.author_id,
    author_is_owner: authorIsOwner,
    vis: p.vis,
    deleted: p.deleted_at !== null,
    unlocked: p.vis === "password" && unlocked,
    comments_on: data.comments?.on !== false,
    comment_photos: data.comments?.photos === true,
    memo_done: data.status === "done",
  };
}

/* ── 휴지통의 딸린 줄(댓글 · 메모 낱장)의 이름 칸 ───────── */

/** 내용 대신 싣는 종류 이름(화면의 종류 칸과 같은 낱말 — lib/text/adminTrash.ts의 kind) */
export const TRASH_CHILD_NAME = { comment: "댓글", memo_entry: "메모" } as const;

/**
 * 휴지통 줄의 이름 칸(두 문이 같이 써요): 지운 댓글 · 메모 낱장의 **내용 앞머리는 그 글을 지금 읽을 수 있는 사람에게만** 실어요.
 * 아니면 종류 이름만("못 볼 것은 보내지 않는다" — 맡은 공동 작성자가 못 여는 비밀번호 글의 댓글 앞머리를 보던 것 ·
 * V1 보안 점검 1차 · 27 문서 2장 나 · 정답지 J2-b). 줄 자체(누가 · 언제 지웠나 · 되살리기 · 영구 삭제)는 전과 같아요.
 * - post = 붙은 글의 권한 칸(못 찾았으면 null = 못 읽는 것으로).
 * - 게시판이 휴지통에 있는지는 빼고 봐요(휴지통 화면이라 지운 것을 보는 자리) — 게시판 보기 권한 · 공개 범위 · 비밀번호만.
 */
export function trashChildLabel(v: Viewer, kind: keyof typeof TRASH_CHILD_NAME, label: string, post: PostTarget | null): string {
  const live: PostTarget | null = post ? { ...post, deleted: false, board: { ...post.board, deleted: false } } : null;
  return live && isOk(can(v, "post.view", live)) ? label : TRASH_CHILD_NAME[kind];
}

/** 이어진 글 한 줄(제목 · 첫 태그 · 날짜만) */
export function linkedPost(p: Pick<PostRow, "id" | "board_id" | "title" | "tags" | "created_at">): LinkedPost {
  return { id: p.id, board_id: p.board_id, title: p.title, tag: p.tags[0] ?? null, created_at: p.created_at };
}

/** 잠금 줄 — 정해진 칸만(D3 16장 C · D7 D1 · D2): 비밀번호 글은 제목 · 날짜, 멤버 공개 글은 번호 · 종류뿐 */
export function lockRow(p: Pick<PostRow, "id" | "title" | "created_at">, kind: "password" | "member"): LockRow {
  return kind === "password" ? { lock: "password", id: p.id, vis: "password", title: p.title, created_at: p.created_at } : { lock: "member", id: p.id, vis: "member" };
}

/** 프로필의 다른 버전 한 칸(F10) */
export function versionItem(p: PostRow): CardVersion {
  const c = readCard(p.data);
  return { id: p.id, board_id: p.board_id, title: p.title, name: c.ver.name, face: faceOf(c) };
}

/** 읽을 수 있는 글 한 줄 — 이 함수는 can()으로 읽을 수 있다고 정해진 글에만 불러요 */
export function postItemOf(p: PostRow, extra: { author_name: string | null; author_is_owner: boolean; comment_count: number | null; memo?: MemoInfo }): PostItem {
  const rest = without(p, ["search_text", "deleted_at", "deleted_by"]);
  return {
    ...rest,
    author_name: extra.author_name,
    author_is_owner: extra.author_is_owner,
    open: true,
    excerpt: p.kind === "posting" ? excerptOf(p.data) : "",
    comment_count: extra.comment_count,
    ...(p.kind === "memo" && extra.memo ? { memo: extra.memo } : {}),
  };
}

/** 댓글 수 칸: 포스팅 글이고 게시판 댓글이 켜져 있을 때만(아니면 null — 댓글 칸이 통째로 안 보여요 · D4 4-1) */
export function commentCountOf(p: Pick<PostRow, "kind">, b: Pick<BoardRow, "comments"> | undefined, live: number): number | null {
  if (p.kind !== "posting") return null;
  if (!b || b.comments === "off") return null;
  return live;
}

export function withGroup(item: PostItem, ids: string[]): PostItem {
  return ids.length ? { ...item, group_ids: ids } : item;
}

export const newestFirst = (a: { created_at: string }, b: { created_at: string }) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0);

/* ── 목록 (D3 16장 C list_posts · D4 3-6 · 3-10 · 15장 C) ─ */

export type ListPostsInput = {
  page?: number;
  q?: string;
  tag?: string;
  device?: "pc" | "mobile";
  /** 정렬 — 이 게시판에 없는 값이면 처음 값(lib/data/sort.ts) */
  sort?: string;
  /** 쪽 번호 없이 이어서 보는 목록(TRPG · 페어 띠지형 — D4 3-10)이면 한 번에 다 */
  all?: boolean;
  /** 메모(F9): 진행 상태로 거르기(진행 중 / 완결) — 거르면 잠금 줄은 안 나와요(잠긴 글의 상태는 보내지 않으니까) */
  status?: string;
  /** 투두 / 위시(F9): 할 일 탭(open) / 완료 탭(done — 끝낸 때 최신순 · 쪽 없이) */
  todo?: string;
  /** TRPG 세션(F13): 룰로 거르기 — 거르면 잠금 줄은 안 나와요(잠긴 세션의 룰은 보내지 않으니까) */
  rule?: string;
};

export type Line = { p: PostRow; lock: "password" | "member" | null };
export type Cell = { line: Line; ids: string[] };

/**
 * 정렬. 잠금 줄은 그 줄에 실린 칸으로만 자리를 정해요(못 읽는 글의 내용으로 자리가 바뀌면 그 자리로 내용이 새니까):
 * - 최신순 · 오래된 순: 잠금 줄도 제 날짜 자리에(D4 3-6)
 * - 가나다순: 비밀번호 잠금 줄은 제목이 실려 있어 제 자리에 · 멤버 공개 잠금 줄은 맨 뒤(날짜 순)
 * - 내가 정한 순서 · 플레이 시간순: 잠금 줄은 맨 뒤(날짜 순)
 */
export function sortLines(lines: Line[], sort: SortKey, kind: BoardKind | null = null): Line[] {
  // 세션(F13): 최신순 · 오래된 순은 처음 플레이한 날로(시안 9-1) — 잠금 줄은 실린 날짜(올린 날) 그대로
  const when = (l: Line) => {
    if (kind !== "session" || l.lock !== null) return l.p.created_at;
    const first = firstDay(readSession(l.p.data));
    return first ? `${first}T12:00:00.000Z` : l.p.created_at;
  };
  const byNew = (a: Line, b: Line) => (when(a) < when(b) ? 1 : when(a) > when(b) ? -1 : 0) || newestFirst(a.p, b.p) || a.p.id.localeCompare(b.p.id);
  const known = (l: Line) => {
    if (l.lock === null) return true;
    return sort === "name" && l.lock === "password";
  };
  const head = lines.filter(known);
  const tail = sort === "new" || sort === "old" ? [] : lines.filter((l) => !known(l)).sort(byNew);
  const body = sort === "new" || sort === "old" ? lines : head;

  const cmp: Record<SortKey, (a: Line, b: Line) => number> = {
    new: byNew,
    old: (a, b) => -byNew(a, b),
    name: (a, b) => a.p.title.localeCompare(b.p.title, "ko") || byNew(a, b),
    manual: (a, b) => {
      const x = a.p.manual_ord ?? Number.POSITIVE_INFINITY;
      const y = b.p.manual_ord ?? Number.POSITIVE_INFINITY;
      return x === y ? byNew(a, b) : x < y ? -1 : 1;
    },
    play: (a, b) => playMinutes(b.p.data) - playMinutes(a.p.data) || byNew(a, b),
  };
  return [...[...body].sort(cmp[sort]), ...tail];
}

/** TRPG 세션 목록의 머리 값 — 읽을 수 있는 세션에서만(F13 · 시안 9-1 RULE 줄 · 통계) */
export function sessionSummary(list: PostRow[]): SessionSummary {
  const rules = new Map<string, number>();
  let all = 0;
  let max = 0;
  for (const p of list) {
    const s = readSession(p.data);
    const m = playMinutes(s);
    all += m;
    max = Math.max(max, m);
    if (s.rule) rules.set(s.rule, (rules.get(s.rule) ?? 0) + 1);
  }
  return {
    rules: [...rules.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko")).map(([name, count]) => ({ name, count })),
    all_min: all,
    max_min: max,
  };
}

/**
 * 앨범 묶음 접기(D4 4-2 "묶음은 1번 사진 한 칸으로 보이고 열면 안에서 넘겨요").
 * - 읽을 수 있는 줄만 묶어요(잠금 줄에는 묶음 번호가 안 실려서 늘 따로 — 못 읽는 사진이 어느 묶음인지 새지 않게).
 * - 칸의 자리 = 그 묶음에서 정렬상 가장 앞에 온 사진의 자리 · 칸의 사진 = 묶음 안의 차례(group_ord)로 가장 앞.
 * - 거른 뒤에 묶어요: 태그 · 검색에 맞은 사진만 그 칸에 들어가요.
 */
export function collapseGroups(rows: Line[]): Cell[] {
  const out: { line: Line; ids: string[]; members: Line[] }[] = [];
  const at = new Map<string, number>();
  for (const line of rows) {
    const group = line.lock === null ? readAlbum(line.p.data).group : null;
    if (!group) {
      out.push({ line, ids: [], members: [] });
      continue;
    }
    const i = at.get(group);
    if (i === undefined) {
      at.set(group, out.length);
      out.push({ line, ids: [], members: [line] });
    } else out[i]!.members.push(line);
  }
  return out.map((c) => {
    if (c.members.length === 0) return { line: c.line, ids: [] };
    const sorted = [...c.members].sort((a, b) => readAlbum(a.p.data).group_ord - readAlbum(b.p.data).group_ord || a.p.id.localeCompare(b.p.id));
    return { line: sorted[0]!, ids: sorted.map((m) => m.p.id) };
  });
}

/** 목록 한 쪽의 계획 — 줄(잠금 줄 · 읽을 수 있는 줄)과 머리 값. 읽을 수 있는 줄의 "글 한 줄" 모양은 부른 쪽이 만들어요 */
export type ListPlan = { slice: Cell[]; head: Omit<ListPostsResult, "rows"> };

/**
 * 게시판 하나의 목록을 짜요(게시판 문 앞 검사를 지난 뒤).
 * - rows = 그 게시판의 글 줄(지운 글 · 못 볼 글이 섞여 있어도 돼요 — 여기서 can()이 다시 가려요).
 *   서버는 "읽을 수 있는 글(가벼운 칸)"과 "잠금 줄 후보(정해진 칸만)"를 넘겨요.
 * - targetOf = 줄 → 권한 함수의 모양(게시판을 못 찾으면 null)
 * - search(p, q) = 읽을 수 있는 글이 검색 말에 맞나(가짜: 찾기용 글 · 서버: DB가 미리 견준 답). 비밀번호 잠금 줄은 제목으로만 여기서.
 */
export function planList(board: BoardRow, v: Viewer, rows: readonly PostRow[], targetOf: (p: PostRow) => PostTarget | null, input: ListPostsInput, search: (p: PostRow, q: string) => boolean): ListPlan {
  const readable: PostRow[] = [];
  const locked: { p: PostRow; kind: "password" | "member" }[] = [];
  for (const p of rows) {
    const t = targetOf(p);
    if (!t) continue;
    const a = can(v, "post.list", t);
    if (a.result === "ok") readable.push(p);
    else if (a.result === "blocked" && (a.reason === "password" || a.reason === "login")) {
      locked.push({ p, kind: a.reason === "password" ? "password" : "member" });
    }
  }

  // 태그 줄 = 읽을 수 있는 글에서만 셈(잠긴 글의 태그는 안 보냄)
  const tagCount = new Map<string, number>();
  for (const p of readable) for (const t of p.tags) tagCount.set(t, (tagCount.get(t) ?? 0) + 1);

  const q = input.q?.trim().toLowerCase() ?? "";
  const tag = input.tag?.trim() ?? "";
  const all = readable.length + locked.length; // "전체 N"(D4 3-6)
  let lines: Line[] = [...readable.map((p) => ({ p, lock: null })), ...locked.map((x) => ({ p: x.p, lock: x.kind }))];
  if (tag) lines = lines.filter((r) => r.lock === null && r.p.tags.includes(tag)); // 태그로 거르면 잠금 줄 없음
  // 메모의 진행 상태로 거르기(F9) — 잠금 줄은 상태를 모르니 빠져요
  const status = board.kind === "memo" && (input.status === "open" || input.status === "done") ? input.status : null;
  if (status) lines = lines.filter((r) => r.lock === null && readMemo(r.p.data).status === status);
  // 투두 / 위시의 탭(F9) — 항목에는 공개 범위가 없어 잠금 줄이 없어요
  const todoTab = board.kind === "todo" ? (input.todo === "done" ? "done" : "open") : null;
  if (todoTab) lines = lines.filter((r) => r.lock === null && readTodo(r.p.data).done === (todoTab === "done"));
  // TRPG 세션의 룰로 거르기(F13) — 잠금 줄은 룰을 모르니 빠져요
  const rule = board.kind === "session" && typeof input.rule === "string" ? input.rule.trim() : "";
  if (rule) lines = lines.filter((r) => r.lock === null && readSession(r.p.data).rule === rule);
  if (q) {
    lines = lines.filter((r) => {
      if (r.lock === "member") return false; // 멤버 공개 잠금 줄은 검색에 안 나옴
      if (r.lock === "password") return r.p.title.toLowerCase().includes(q); // 제목으로만(D4 12장 ③)
      return search(r.p, q);
    });
  }
  const sort = checkSort(board.kind, input.sort);
  lines = sortLines(lines, sort, board.kind);
  // 메모의 "맨 앞 고정"(F9 · D4 4-3) — 읽을 수 있는 고정 타래만 맨 앞으로(잠금 줄은 제 자리 — 못 읽는 글이 고정인지 알리지 않게)
  if (board.kind === "memo") lines = [...lines.filter((r) => r.lock === null && r.p.pinned), ...lines.filter((r) => !(r.lock === null && r.p.pinned))];
  // 완료 탭은 끝낸 때 최신순(D4 4-6 "완료 탭은 끝낸 날짜별로")
  if (todoTab === "done") lines = [...lines].sort((a, b) => (readTodo(b.p.data).done_at ?? "").localeCompare(readTodo(a.p.data).done_at ?? "") || newestFirst(a.p, b.p));
  // 앨범: 같이 올린 묶음은 한 칸(1번 사진 — D4 4-2). 칸 수로 쪽을 나눠요
  const album = board.kind === "album";
  const cells: Cell[] = album ? collapseGroups(lines) : lines.map((line) => ({ line, ids: [] }));
  const allCells = album ? collapseGroups(sortLines(readable.map((p) => ({ p, lock: null })), sort)).length + locked.length : all;

  const total = cells.length;
  const per = input.all || todoTab === "done" ? Math.max(1, total) : input.device === "mobile" ? board.per_mob : board.per_pc;
  const pages = Math.max(1, Math.ceil(total / per));
  const page = Math.min(Math.max(1, Math.floor(Number(input.page) || 1)), pages);
  const slice = cells.slice((page - 1) * per, page * per);
  const todoCounts = board.kind === "todo" ? { open: readable.filter((p) => !readTodo(p.data).done).length, done: readable.filter((p) => readTodo(p.data).done).length } : null;

  return {
    slice,
    head: {
      ...(todoCounts ? { counts: todoCounts } : {}),
      ...(board.kind === "memo" ? { pins: readable.filter((p) => p.pinned).length } : {}),
      ...(board.kind === "session" ? { session: sessionSummary(readable) } : {}),
      total,
      all: allCells,
      sort,
      page,
      pages,
      per,
      tags: [...tagCount.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name, count]) => ({ name, count })),
    },
  };
}

/** 계획한 쪽을 답으로 — 잠금 줄은 정해진 칸만 · 읽을 수 있는 줄은 부른 쪽이 만든 "글 한 줄"(+ 앨범 묶음) */
export function finishList(plan: ListPlan, item: (p: PostRow) => PostItem): ListPostsResult {
  const rows: ListRow[] = plan.slice.map(({ line: r, ids }) => (r.lock ? lockRow(r.p, r.lock) : withGroup(item(r.p), ids)));
  const h = plan.head;
  // 칸의 차례를 가짜 문의 답과 같게(counts · pins · session → rows → total …)
  return {
    ...("counts" in h ? { counts: h.counts } : {}),
    ...("pins" in h ? { pins: h.pins } : {}),
    ...("session" in h ? { session: h.session } : {}),
    rows,
    total: h.total,
    all: h.all,
    sort: h.sort,
    page: h.page,
    pages: h.pages,
    per: h.per,
    tags: h.tags,
  };
}

/** 글 하나를 받을 때 이전 · 다음 글(D4 11장 3번 — 읽을 수 있는 글끼리만 · 최신순) */
export function nearOf(siblings: readonly Pick<PostRow, "id" | "title" | "created_at">[], id: string): { prev: { id: string; title: string } | null; next: { id: string; title: string } | null } {
  const list = [...siblings].sort((a, b) => newestFirst(a, b) || a.id.localeCompare(b.id)); // 같은 때면 번호 차례(두 문이 같은 답이게)
  const i = list.findIndex((x) => x.id === id);
  const near = (x: Pick<PostRow, "id" | "title"> | undefined) => (x ? { id: x.id, title: x.title } : null);
  return { prev: near(list[i + 1]), next: near(list[i - 1]) };
}

/** 글 하나의 앨범 묶음(그 묶음에서 읽을 수 있는 사진들 · 묶음 안의 차례) */
export function groupIdsOf(p: PostRow, readableInBoard: readonly PostRow[]): string[] {
  if (p.kind !== "album") return [];
  const group = readAlbum(p.data).group;
  if (!group) return [];
  return readableInBoard
    .filter((x) => x.board_id === p.board_id && x.kind === "album" && readAlbum(x.data).group === group)
    .sort((a, b) => readAlbum(a.data).group_ord - readAlbum(b.data).group_ord || a.id.localeCompare(b.id))
    .map((x) => x.id);
}

/** 권한 함수가 "읽을 수 있음"이라고 답하나 */
export const readableBy = (v: Viewer, t: PostTarget | null): boolean => t !== null && isOk(can(v, "post.view", t));
