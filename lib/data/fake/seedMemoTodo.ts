/**
 * 가짜 자료의 처음 모습 — 메모형 · 투두 / 위시형(F9).
 *
 * - 메모 게시판 "썰 타래"(누구나 보고 멤버가 쓰는 게시판)를 더해요. 원래 있던 "작업실"은 공동 작성자부터라 멤버가 못 봐서요.
 *   타래: 고정한 것 · 멤버 공개 · 비밀번호 · 비공개 · 완결 · 낱장이 많은 것 · 쪽 번호가 생길 만큼.
 * - 위시 게시판 "위시"(멤버부터 · 매거진 목차 모양)를 더하고, "할 일"은 줄노트 모양 · 항목을 늘려 쪽 번호와 완료 탭이 보이게 해요.
 * - 숨겨야 하는 낱장에는 표식 낱말(CANARY-)을 심어요 — 못 볼 사람의 응답에 나오면 시험이 잡아요(D7 2장 3번).
 * - 이름 · 글은 모두 지어낸 것이에요.
 */

import type { Blocks, Segment } from "@/lib/richtext/blocks";
import { memoData } from "../memo";
import { readTodo, todoData } from "../todo";
import type { BoardRow, MemoEntryRow, PostRow } from "../types";
import { CANARY, day, PEOPLE, post, type PostSpec } from "./seed";

export const F9_BOARDS = { memo: "b-memo", wish: "b-wish" } as const;

/** "**굵게**"를 쓴 글 → 굵게만 되는 서식 글(시안 7-1의 ** 표시와 같은 모양) */
export function boldBlocks(text: string): Blocks {
  return {
    v: 1,
    blocks: text.split("\n").map((line) => {
      const c: Segment[] = line
        .split("**")
        .map((t, k) => ({ text: t, ...(k % 2 === 1 ? { b: true as const } : {}) }))
        .filter((x) => x.text !== "");
      return { t: "p" as const, c };
    }),
  };
}

const plain = (text: string) => text.replace(/\*\*/g, "");

/** 새 게시판 두 개(게시판 줄의 처음 값은 seed.ts의 board()가 채워 줘요) */
export function f9Boards(make: (id: string, name: string, kind: "memo" | "todo", ord: number, over: Partial<BoardRow>) => BoardRow): BoardRow[] {
  return [
    make(F9_BOARDS.memo, "썰 타래", "memo", 4.5, { write: "member" }),
    make(F9_BOARDS.wish, "위시", "todo", 7.5, { view: "member", write: "member", list_theme: "mag", todo_mode: "wish" }),
  ];
}

type EntrySpec = { who: string | null; text: string; bg?: string | null; at: string };

function entry(postId: string, i: number, e: EntrySpec): MemoEntryRow {
  return { id: `${postId}-e${i + 1}`, post_id: postId, author_id: e.who, body: boldBlocks(e.text), photos: [], bg: e.bg ?? null, created_at: e.at, updated_at: e.at, deleted_at: null, deleted_by: null };
}

/**
 * 처음부터 있던 메모 글(작업실의 표준 묶음)을 새 모양으로: data.first(또는 옛 memo) → 첫 낱장 · data → { status }.
 * 투두 글은 옛 모양(body가 그냥 글자)을 서식 글로. 이미 바꾼 글은 그대로 둬요(직접 쓴 글 포함).
 */
export function convertMemoTodo(posts: PostRow[], entries: MemoEntryRow[]): { posts: PostRow[]; entries: MemoEntryRow[] } {
  const out = [...entries];
  const next = posts.map((p) => {
    if (p.kind === "memo") {
      const d = p.data as { first?: unknown; memo?: unknown; status?: unknown };
      const first = typeof d.first === "string" ? d.first : typeof d.memo === "string" ? d.memo : null;
      if (first === null) return p;
      if (!out.some((e) => e.post_id === p.id)) out.push(entry(p.id, 0, { who: p.author_id, text: first, at: p.created_at }));
      return { ...p, data: memoData(d.status === "done" ? "done" : "open") };
    }
    if (p.kind === "todo" && typeof (p.data as { body?: unknown }).body === "string") return { ...p, data: todoData(readTodo(p.data)) };
    return p;
  });
  return { posts: next, entries: out };
}

/** "썰 타래"의 타래와 낱장 */
function memoThreads(c: () => string): { posts: PostRow[]; entries: MemoEntryRow[] } {
  const B = F9_BOARDS.memo;
  const t = (n: number, h: number) => day(n, h);
  const specs: { spec: Omit<PostSpec, "board" | "kind" | "body">; status?: "done"; pinned?: boolean; entries: EntrySpec[] }[] = [
    {
      spec: { id: "p-memo-walk", author: PEOPLE.member1, vis: "all", title: "가을 산책 이야기", tags: ["산책"], n: 14 },
      pinned: true,
      entries: [
        { who: PEOPLE.member1, text: "은행잎이 노랗게 깔린 길을 걸었어요.\n바스락 소리가 좋았어요.", at: t(14, 13) },
        { who: PEOPLE.member2, text: "어디 길이에요? 저도 가 보고 싶어요.", bg: "#dde7f3", at: t(14, 15) },
        { who: PEOPLE.member1, text: "학교 뒤 언덕길이요. **해 질 무렵**이 제일 예뻐요.", at: t(14, 18) },
        { who: PEOPLE.owner, text: "다음 주에 같이 가요", bg: "#f5e8c6", at: t(15, 10) },
      ],
    },
    {
      spec: { id: "p-memo-winter", author: PEOPLE.member2, vis: "member", title: `겨울 준비 ${c()}`, tags: ["겨울", c()], n: 13 },
      entries: [
        { who: PEOPLE.member2, text: `목도리 꺼내기 ${c()}`, at: t(13, 11) },
        { who: PEOPLE.member1, text: `난로 청소도 ${c()}`, at: t(13, 12) },
      ],
    },
    {
      spec: { id: "p-memo-done", author: PEOPLE.owner, vis: "all", title: "끝난 이야기", tags: ["모임"], n: 12 },
      status: "done",
      entries: [
        { who: PEOPLE.owner, text: "모임 장소는 도서관 앞으로 정했어요.", at: t(12, 10) },
        { who: PEOPLE.co, text: "좋아요. 이 타래는 여기서 끝!", bg: "#e1edd9", at: t(12, 11) },
      ],
    },
    {
      spec: { id: "p-memo-pw", author: PEOPLE.member1, vis: "password", title: "비밀번호 메모", tags: [c()], n: 11 },
      entries: [{ who: PEOPLE.member1, text: `비밀번호를 푼 사람만 보는 메모 ${c()}`, at: t(11, 20) }],
    },
    {
      spec: { id: "p-memo-private", author: PEOPLE.member1, vis: "private", title: `혼자 보는 메모 ${c()}`, tags: [c()], n: 10 },
      entries: [{ who: PEOPLE.member1, text: `쓴 사람과 주인만 ${c()}`, at: t(10, 21) }],
    },
    {
      spec: { id: "p-memo-long", author: PEOPLE.co, vis: "all", title: "길게 이어진 타래", tags: ["작업"], n: 9 },
      entries: Array.from({ length: 9 }, (_, i) => ({
        who: i % 2 ? PEOPLE.member1 : PEOPLE.co,
        text: i === 0 ? "작업 순서를 하나씩 적어 볼게요." : i === 4 ? "중간 점검\n- 바탕 색 고르기\n- **글자 크기** 맞추기\n\n여기까지 끝!" : `${i + 1}번째 이어진 메모`,
        bg: i % 2 ? "#ebe6dd" : null,
        at: t(9, 9 + i),
      })),
    },
    {
      spec: { id: "p-memo-weekend", author: PEOPLE.member2, vis: "all", title: "주말 계획", tags: ["주말"], n: 8 },
      entries: [{ who: PEOPLE.member2, text: "토요일엔 빨래, 일요일엔 영화", at: t(8, 9) }],
    },
    {
      spec: { id: "p-memo-idea", author: PEOPLE.member1, vis: "all", title: "그림 아이디어", tags: ["그림"], n: 7 },
      entries: [{ who: PEOPLE.member1, text: "창가에 앉은 고양이 · 비 오는 버스 정류장", at: t(7, 22) }],
    },
  ];
  const posts: PostRow[] = [];
  const entries: MemoEntryRow[] = [];
  for (const s of specs) {
    const body = s.entries.map((e) => plain(e.text)).join(" ");
    const p = post({ ...s.spec, board: B, kind: "memo", body });
    posts.push({ ...p, pinned: s.pinned === true, data: memoData(s.status ?? "open") });
    s.entries.forEach((e, i) => entries.push(entry(p.id, i, e)));
  }
  return { posts, entries };
}

type TodoSpec = { id: string; board: string; who: string; title: string; tags: string[]; body?: string; links?: string[]; done?: number; n: number };

function todoPost(s: TodoSpec): PostRow {
  const p = post({ id: s.id, board: s.board, kind: "todo", author: s.who, vis: "all", title: s.title, body: plain(s.body ?? ""), tags: s.tags, n: s.n });
  const done = s.done !== undefined;
  return { ...p, data: todoData({ body: boldBlocks(s.body ?? ""), links: s.links ?? [], done, done_at: done ? day(s.done!, 21) : null }) };
}

/** 할 일 · 위시 항목(할 일 게시판의 처음 세 항목 p-todo-1 ~ 3은 seed.ts에 그대로 있어요) */
function todoItems(todoBoard: string): PostRow[] {
  const T = todoBoard;
  const W = F9_BOARDS.wish;
  const m1 = PEOPLE.member1;
  const m2 = PEOPLE.member2;
  const specs: TodoSpec[] = [
    { id: "p-todo-4", board: T, who: PEOPLE.owner, title: "모임 공지 초안 쓰기", tags: ["모임"], body: "**금요일까지** 올리기. 장소는 도서관 앞.", n: 16 },
    { id: "p-todo-5", board: T, who: m1, title: "그림 연습 한 장", tags: ["그림", "마감"], body: "표정 연습 먼저.", n: 15 },
    { id: "p-todo-6", board: T, who: PEOPLE.co, title: "책상 정리", tags: ["생활"], n: 15 },
    { id: "p-todo-7", board: T, who: m1, title: "위젯 참고 모으기", tags: ["갠홈"], body: "글자만 있는 달력 위주로.", links: ["https://example.com/widgets"], n: 14 },
    { id: "p-todo-8", board: T, who: m2, title: "산책 코스 찾기", tags: ["생활"], n: 13 },
    { id: "p-todo-9", board: T, who: PEOPLE.owner, title: "답장 보내기", tags: [], n: 12 },
    { id: "p-todo-10", board: T, who: PEOPLE.co, title: "모임 장소 예약", tags: ["모임"], n: 11 },
    { id: "p-todo-d1", board: T, who: m1, title: "택배 보내기", tags: ["생활"], done: 29, n: 5 },
    { id: "p-todo-d2", board: T, who: m2, title: "화분 물 주기", tags: ["생활"], done: 29, n: 4 },
    { id: "p-todo-d3", board: T, who: PEOPLE.owner, title: "일정 정리", tags: ["모임"], done: 27, n: 3 },
    { id: "p-todo-d4", board: T, who: m1, title: "가입 인사 쓰기", tags: [], done: 20, n: 2 },
    { id: "p-wish-1", board: W, who: m1, title: "따뜻한 목도리", tags: ["갖고 싶은 것"], n: 14 },
    { id: "p-wish-2", board: W, who: m2, title: "바다 보러 가기", tags: ["해보고 싶은 것"], body: "사진 많이 찍기. **필름 카메라** 챙기기.", n: 13 },
    { id: "p-wish-3", board: W, who: m1, title: "겨울 전시 보기", tags: ["가고 싶은 곳"], body: "**1월 전에** 예매.", links: ["https://example.com/exhibition"], n: 12 },
    { id: "p-wish-4", board: W, who: PEOPLE.co, title: "필름 카메라", tags: ["갖고 싶은 것"], n: 11 },
    { id: "p-wish-5", board: W, who: m2, title: "한 달에 그림 한 장", tags: ["해보고 싶은 것"], n: 10 },
    { id: "p-wish-d1", board: W, who: m1, title: "불꽃놀이 보기", tags: ["해보고 싶은 것"], done: 4, n: 1 },
    { id: "p-wish-d2", board: W, who: m2, title: "겨울 코트", tags: ["갖고 싶은 것"], done: 28, n: 2 },
  ];
  return specs.map(todoPost);
}

/** F9에서 더하는 글 · 낱장 전부 */
export function seedMemoTodo(todoBoard: string, c: () => string = () => `${CANARY}F9`): { posts: PostRow[]; entries: MemoEntryRow[] } {
  const memo = memoThreads(c);
  return { posts: [...memo.posts, ...todoItems(todoBoard)], entries: memo.entries };
}
