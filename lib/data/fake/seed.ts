/**
 * 가짜 자료의 처음 모습 — 역할 6 · 공개 범위 4 · 볼 수 있는 사람 3단계가 다 나오게 짰어요(23 문서 F1).
 *
 * - 이름 · 글은 모두 지어낸 것이에요(실제 홈 사람들의 글 · 그림 · 닉네임은 넣지 않아요 — 23 문서 7장 4번).
 * - 숨겨야 하는 칸에는 표식 낱말 `CANARY-번호`를 심어 뒀어요(D7 2장 3번).
 *   못 볼 사람이 받는 응답에 이 낱말이 한 번이라도 나오면 시험이 실패해요.
 *   비밀번호 글의 **제목**은 잠금 줄에 보이기로 한 칸이라(D3 13장 ②) 표식을 넣지 않아요.
 * - 그림 파일은 넣지 않아요(저장소에 그림을 두지 않음 — 23 문서 7장 4번). 앨범 사진은 코드로 그린 무늬예요(pattern.ts).
 */

import { DELEGATE_KEYS, type BoardKind, type DelegateKey, type Visibility } from "@/lib/config/keys";
import { AGE_NOTICE, PER_PAGE_0 } from "@/lib/config/limits";
import { convertMemoTodo, f9Boards, seedMemoTodo } from "./seedMemoTodo";
import { seedCards } from "./seedCards";
import { seedPairs } from "./seedPairs";
import { seedLogs } from "./seedLogs";
import { seedSessions } from "./seedSessions";
import { seedColorSets, seedDeco, seedNoticeLinks, seedWidgetContent, seedWidgets } from "./seedWidgets";
import { CAL_COLORS_0, seedCalendar } from "./seedCalendar";
import { seedCursor, seedScreenFx } from "./seedEffects";
import { SCREEN_FX_0 } from "@/lib/effects/config";
import type { BoardRow, CommentRow, FakeDb, FileRow, InviteCodeRow, MemberRow, MemberSecretRow, NotificationRow, PostLinkRow, PostRow, PostSecretRow, ThemeRow } from "../types";

/** 가짜 자료의 모양 번호 — 모양을 바꾸면 올리고 store.ts의 upgrade()에 한 걸음을 더해요 */
export const FAKE_DB_VERSION = 31;
export const CANARY = "CANARY-";

/** 가짜 사람 — 보는 사람 바꾸기 도구가 이 번호로 들어가요 */
export const PEOPLE = {
  owner: "u-owner",
  co: "u-co",
  member1: "u-mem1",
  member2: "u-mem2",
  world: "u-world",
  pending: "u-pending",
} as const;

/** 가입이 거절된 사람(보는 사람 바꾸기 막대에는 없어요 — 로그인 화면에서 아이디 pebble로 들어가 봐요 · F6) */
export const REJECTED = "u-rejected";

/**
 * 가짜 계정의 비밀번호(확인 표에 적어 드려요) — 가짜 사람 모두 같은 값이에요.
 * 진짜 서버는 비밀번호를 되돌려 읽을 수 없는 모양으로만 두고, 아무에게도(주인에게도) 내보내지 않아요.
 */
export const FAKE_LOGIN_PASSWORD = "practice1234";

/** 가짜 설치 비밀 값(SETUP_SECRET_MIN 이상) — 진짜는 설치하는 사람이 서버 설정에 넣는 값이에요(D8 7-1) */
export const FAKE_SETUP_SECRET = "practice-setup-secret-2026";

/** 가짜 초대 코드 — 쓸 수 있는 것 하나 · 기한이 끝난 것 하나(INVITE_FORM 모양) */
export const FAKE_INVITE = { ok: "TKQ7M2XP4R", expired: "EXPRD7K2M4" } as const;

/** 비밀번호 글의 가짜 비밀번호(확인 표에 적어 드려요) */
export const FAKE_POST_PASSWORD = "123456";

export const day = (n: number, hour = 12) => new Date(Date.UTC(2026, 10, 1 + n, hour - 9, 0, 0)).toISOString();
/** 휴지통에 간 때 — 오늘에서 n일 앞(정해 둔 날짜로 두면 30일 뒤에 정말로 지워질 때가 돼서 시험이 저절로 떨어져요 · 2026-12-26) */
const trashed = (n: number) => new Date(Math.floor(Date.now() / 86_400_000) * 86_400_000 - n * 86_400_000).toISOString();

function members(): MemberRow[] {
  const m = (id: string, login_id: string, nickname: string, role: MemberRow["role"], n: number): MemberRow => ({
    id,
    login_id,
    nickname,
    role,
    applied_at: day(n),
    approved_at: role === "pending" ? null : day(n, 18),
  });
  return [
    { ...m(PEOPLE.owner, "pinecone", "솔방울", "owner", 0), last_seen_at: day(36, 9) },
    { ...m(PEOPLE.co, "acorn", "도토리", "co", 1), last_seen_at: day(36, 8) },
    { ...m(PEOPLE.member1, "chestnut", "밤송이", "member", 2), last_seen_at: day(35) },
    { ...m(PEOPLE.member2, "ginkgo", "은행잎", "member", 3), last_seen_at: day(33) },
    { ...m(PEOPLE.world, "wanderer", "길손", "world_only", 4), last_seen_at: day(30) },
    { ...m(PEOPLE.pending, "sprout", "새싹", "pending", 20), age_ok: true },
    m(REJECTED, "pebble", "조약돌", "rejected", 21),
    ...extraMembers(),
  ];
}

/**
 * 멤버 탭 · 가입 승인 탭을 눌러 볼 사람 더(F21 — 멤버 셋 · 승인 대기 둘).
 * 멤버 목록이 한 쪽(PC 6 · 모바일 5)을 넘어 쪽 번호가 생기게 했어요. 이름은 지어낸 것이에요.
 */
export function extraMembers(): MemberRow[] {
  const m = (id: string, login_id: string, nickname: string, role: MemberRow["role"], n: number, extra: Partial<MemberRow>): MemberRow => ({
    id,
    login_id,
    nickname,
    role,
    applied_at: day(n),
    approved_at: role === "pending" ? null : day(n, 18),
    ...extra,
  });
  return [
    m("u-mem3", "maple", "단풍", "member", 5, { last_seen_at: day(22) }),
    m("u-mem4", "moss", "이끼", "member", 6, { last_seen_at: null }),
    m("u-mem5", "pineneedle", "솔잎", "member", 7, { last_seen_at: day(34) }),
    m("u-pend2", "squirrel", "다람쥐", "pending", 34, { answer: "친구 커뮤에서 소개받아 왔어요", age_ok: true }),
    m("u-pend3", "mole", "두더지", "pending", 35, { answer: null, age_ok: true }),
  ];
}

/** 가짜 사람 모두의 비밀번호 줄 */
export function seedSecrets(list: MemberRow[]): MemberSecretRow[] {
  return list.map((m) => ({ member_id: m.id, pw: FAKE_LOGIN_PASSWORD }));
}

export function seedInvites(): InviteCodeRow[] {
  return [
    { code: FAKE_INVITE.ok, expires_at: null, uses_left: 5, made_at: day(-10) },
    { code: FAKE_INVITE.expired, expires_at: day(-1), uses_left: 5, made_at: day(-8) },
  ];
}

/** 가입 화면의 칸(5 — F6): 가입 질문 · 연령 안내 */
export const JOIN_FIELDS_0 = { join_q: "어디서 오셨어요? (한 줄)", age_on: AGE_NOTICE.defaultOn, age_text: AGE_NOTICE.defaultText } as const;

/** 포스팅 목록 모양마다 한 쪽 개수의 처음 값(PER_PAGE_0 · 제어판 시안 12-3 — 모양을 바꾸면 처음 값도 따라감 · F20) */
export function postingPer(theme: string | null) {
  return theme === "thumb" ? PER_PAGE_0.postingThumb : theme === "photo" ? PER_PAGE_0.postingPhoto : PER_PAGE_0.postingList;
}

function board(id: string, name: string, kind: BoardKind, ord: number, over: Partial<BoardRow> = {}): BoardRow {
  const theme = over.list_theme ?? (kind === "posting" ? "list" : kind === "todo" ? "note" : kind === "card" ? "3x5" : kind === "pair" ? "receipt" : kind === "session" ? "grid" : null);
  const per = { posting: postingPer(theme), album: PER_PAGE_0.album, memo: PER_PAGE_0.memo, pair: PER_PAGE_0.pair, card: PER_PAGE_0.card, todo: PER_PAGE_0.todo, session: PER_PAGE_0.postingList, world: PER_PAGE_0.postingList }[kind];
  return {
    list_theme: theme,
    id,
    t: "board",
    kind,
    name,
    in_menu: true,
    on_desk: true,
    ord,
    view: "all",
    write: "co",
    comments: "on",
    show_pw: "lock",
    show_member: "lock",
    per_pc: per.pc,
    per_mob: per.mobile,
    todo_mode: kind === "todo" ? "todo" : null,
    url: null,
    new_tab: false,
    deleted_at: null,
    deleted_by: null,
    ...over,
  };
}

export const BOARDS = {
  diary: "b-diary", // 포스팅 · 누구나 · 잠금 표시
  hidden: "b-log", // 포스팅 · 누구나 · 숨기기 · 댓글 끔
  album: "b-album", // 앨범 · 멤버부터
  studio: "b-studio", // 메모 · 공동 작성자부터
  pair: "b-pair",
  card: "b-card",
  todo: "b-todo",
  session: "b-session",
  link: "b-link",
  old: "b-old", // 휴지통에 간 게시판
  memo: "b-memo", // 메모 · 누구나 · 멤버가 씀(F9 — seedMemoTodo의 F9_BOARDS와 같은 값)
  wish: "b-wish", // 투두 · 위시 · 멤버부터(F9)
} as const;

function boards(): BoardRow[] {
  return [
    board(BOARDS.diary, "일기", "posting", 1, { write: "member" }),
    board(BOARDS.hidden, "기록", "posting", 2, { write: "member", show_pw: "hide", show_member: "hide", comments: "off", list_theme: "thumb" }),
    board(BOARDS.album, "사진첩", "album", 3, { view: "member", write: "member" }),
    board(BOARDS.studio, "작업실", "memo", 4, { view: "co", write: "co" }),
    board(BOARDS.pair, "페어", "pair", 5, { write: "member" }),
    board(BOARDS.card, "프로필", "card", 6, { write: "member" }),
    board(BOARDS.todo, "할 일", "todo", 7, { write: "member" }),
    board(BOARDS.session, "세션", "session", 8, { write: "member" }),
    { ...board(BOARDS.link, "바깥 링크", "posting", 9), t: "link", kind: null, list_theme: null, url: "https://example.com", new_tab: true },
    board(BOARDS.old, "옛 게시판", "posting", 10, { deleted_at: trashed(5), deleted_by: PEOPLE.owner }),
    ...f9Boards(board),
  ];
}

/** 새 게시판 줄 하나(F9 업그레이드가 써요 — 처음 값은 board()와 같아요) */
export const makeBoard = board;

function dataFor(kind: BoardKind, text: string): PostRow["data"] {
  switch (kind) {
    case "posting":
      return { v: 1, body: { v: 1, blocks: [{ t: "p", c: [{ text }] }] }, frame: true, comments: { on: true, photos: true } };
    case "album":
      return { v: 1, img: null, desc: text };
    case "memo":
      return { v: 1, status: "open", first: text };
    case "todo":
      return { v: 1, body: text, links: [], done: false };
    default:
      return { v: 1, memo: text };
  }
}

export type PostSpec = { id: string; board: string; kind: BoardKind; author: string | null; vis: Visibility; title: string; body: string; tags: string[]; n: number; deleted?: boolean };

export function post(s: PostSpec): PostRow {
  return {
    id: s.id,
    board_id: s.board,
    kind: s.kind,
    author_id: s.author,
    title: s.title,
    vis: s.vis,
    tags: s.tags,
    pinned: false,
    search_text: [s.title, s.body, ...s.tags].join(" "),
    data: dataFor(s.kind, s.body),
    created_at: day(s.n),
    updated_at: day(s.n),
    deleted_at: s.deleted ? trashed(2) : null,
    deleted_by: s.deleted ? s.author : null,
  };
}

/**
 * 게시판마다 같은 묶음: 멤1이 쓴 전체 공개 · 멤버 공개 · 비밀번호 · 비공개 / 주인의 비공개 / 나간 멤버의 비공개 / 휴지통에 간 글(D7 3장).
 * 번호 = `p-<게시판 줄임>-<무엇>`
 */
function standardSet(boardId: string, kind: BoardKind, short: string, base: number, c: () => string): PostRow[] {
  const id = (what: string) => `p-${short}-${what}`;
  return [
    post({ id: id("all"), board: boardId, kind, author: PEOPLE.member1, vis: "all", title: `${short} 누구나 보는 글`, body: "산책길에 은행잎이 노랗게 깔렸어요.", tags: ["산책"], n: base }),
    post({ id: id("member"), board: boardId, kind, author: PEOPLE.member1, vis: "member", title: `멤버 글 ${c()}`, body: `멤버에게만 보이는 내용 ${c()}`, tags: ["모임", c()], n: base + 1 }),
    post({ id: id("pw"), board: boardId, kind, author: PEOPLE.member1, vis: "password", title: `${short} 비밀번호 글`, body: `비밀번호를 푼 사람만 보는 내용 ${c()}`, tags: [c()], n: base + 2 }),
    post({ id: id("private"), board: boardId, kind, author: PEOPLE.member1, vis: "private", title: `비공개 ${c()}`, body: `쓴 사람과 주인만 ${c()}`, tags: [c()], n: base + 3 }),
    post({ id: id("owner-private"), board: boardId, kind, author: PEOPLE.owner, vis: "private", title: `주인 비공개 ${c()}`, body: `주인만 ${c()}`, tags: [c()], n: base + 4 }),
    post({ id: id("left-private"), board: boardId, kind, author: null, vis: "private", title: `나간 멤버 비공개 ${c()}`, body: `주인만 ${c()}`, tags: [c()], n: base + 5 }),
    post({ id: id("trashed"), board: boardId, kind, author: PEOPLE.member2, vis: "all", title: `휴지통 글 ${c()}`, body: `지워진 글 ${c()}`, tags: [c()], n: base + 6, deleted: true }),
  ];
}

/** 앨범 사진의 크기(가로 · 세로) — 자르기를 눌러 볼 수 있게 가로 · 세로 · 정사각을 섞었어요 */
const SIZES: [number, number][] = [[900, 600], [1139, 700], [744, 520], [600, 800], [800, 800], [1200, 500], [640, 960], [1000, 750]];

/** 앨범 사진 더 — 앨범에서 고르기에 쪽이 생기게(모두 멤버 1 · 2 · 공동 작성자가 올린 전체 공개 글) */
function albumExtras(): PostRow[] {
  const who = [PEOPLE.member2, PEOPLE.co, PEOPLE.member1, PEOPLE.owner];
  const names = ["단풍길", "바닷가", "골목 고양이", "창가", "첫눈", "야경", "꽃시장", "커피 한 잔"];
  return names.map((title, i) => post({ id: `p-album-extra-${i + 1}`, board: BOARDS.album, kind: "album", author: who[i % who.length]!, vis: "all", title, body: `${title} 사진`, tags: i % 2 ? ["풍경"] : ["일상"], n: 12 + i }));
}

/** 앨범 글마다 사진 파일 하나(무늬) — 글의 data.img가 이 파일을 가리켜요 */
export function seedFiles(posts: PostRow[]): FileRow[] {
  const album = posts.filter((p) => p.kind === "album");
  return album.map((p, i) => {
    const [w, h] = SIZES[i % SIZES.length]!;
    return {
      id: `f-seed-${i + 1}`,
      owner_id: p.author_id,
      state: "post",
      post_id: p.id,
      draft_id: null,
      type: "image/png",
      bytes: w * h,
      w,
      h,
      name: `사진-${i + 1}.png`,
      // 이름표 = 글 제목(멤버 · 비밀번호 · 비공개 글의 제목에는 표식 낱말이 있어서, 못 읽는 사람이 받으면 시험이 잡아요)
      pattern: { label: p.title, hue: (i * 47) % 360 },
      created_at: p.created_at,
    };
  });
}

/**
 * 앨범 묶음(F8) — 밤송이가 "한 묶음으로 올리기"로 올린 사진 세 장(전체 공개 · 목록에는 1번 사진 한 칸).
 * 파일 번호는 따로(f-group-N) — 처음 모습의 다른 사진 번호가 밀리지 않게.
 */
export const SEED_GROUP = { id: "g-seed-picnic", posts: ["p-album-group-1", "p-album-group-2", "p-album-group-3"] } as const;
export function seedAlbumGroup(): { posts: PostRow[]; files: FileRow[] } {
  const descs = ["소풍 가는 길", "돗자리 위 도시락", "돌아오는 노을"];
  const sizes: [number, number][] = [[1000, 750], [800, 800], [1200, 500]];
  const at = day(11, 15);
  const posts: PostRow[] = [];
  const files: FileRow[] = [];
  descs.forEach((desc, i) => {
    const id = SEED_GROUP.posts[i]!;
    const fileId = `f-group-${i + 1}`;
    const [w, h] = sizes[i]!;
    const created = new Date(Date.parse(at) - i).toISOString();
    posts.push({
      id,
      board_id: BOARDS.album,
      kind: "album",
      author_id: PEOPLE.member1,
      title: desc,
      vis: "all",
      tags: i === 1 ? ["소풍", "일상"] : ["소풍"],
      pinned: false,
      search_text: [desc, "소풍", ...(i === 1 ? ["일상"] : [])].join(" "),
      data: { v: 1, img: { file: fileId }, thumb: { zoom: 100, x: 50, y: 50 }, desc, group: SEED_GROUP.id, group_ord: i },
      created_at: created,
      updated_at: created,
      deleted_at: null,
      deleted_by: null,
    });
    files.push({ id: fileId, owner_id: PEOPLE.member1, state: "post", post_id: id, draft_id: null, type: "image/png", bytes: w * h, w, h, name: `소풍-${i + 1}.png`, pattern: { label: desc, hue: (i * 83 + 140) % 360 }, created_at: created });
  });
  return { posts, files };
}

/**
 * 메모의 본 곳(백엔드 B7) — 멤버 1이 "가을 산책 이야기"를 둘째 낱장까지 본 한 줄(그 뒤에 이어진 낱장 둘이 "새"로 보여요).
 * 다른 사람 · 다른 타래는 줄이 없어서 본 곳 = 승인한 때예요.
 */
export function seedMemoSeen(entries: { post_id: string; created_at: string }[]): { member_id: string; post_id: string; seen_at: string }[] {
  const walk = entries.filter((e) => e.post_id === "p-memo-walk").sort((a, b) => a.created_at.localeCompare(b.created_at));
  return walk[1] ? [{ member_id: PEOPLE.member1, post_id: "p-memo-walk", seen_at: walk[1].created_at }] : [];
}

/** 앨범 글이 그 사진을 가리키게 */
export function linkAlbumImages(posts: PostRow[], files: FileRow[]): void {
  for (const f of files) {
    const p = posts.find((x) => x.id === f.post_id);
    if (p && p.kind === "album") p.data = { ...p.data, img: { file: f.id }, thumb: { zoom: 100, x: 50, y: 50 } };
  }
}

/**
 * 포스팅 대표 이미지(F7) — 일기의 "가을 기록" 몇 편에 코드로 그린 무늬 그림을 붙여요(썸네일 목록 · 사진 카드에 보이게).
 * 셋 가운데 하나는 대표 이미지 없이 둬서 "글자 카드"도 보여요.
 */
export function seedCovers(posts: PostRow[]): FileRow[] {
  const out: FileRow[] = [];
  posts
    .filter((p) => p.id.startsWith("p-diary-extra-"))
    .forEach((p, i) => {
      if (i % 3 === 2) return;
      const [w, h] = SIZES[(i + 3) % SIZES.length]!;
      const id = `f-cover-${i + 1}`;
      out.push({ id, owner_id: p.author_id, state: "post", post_id: p.id, draft_id: null, type: "image/png", bytes: w * h, w, h, name: `대표-${i + 1}.png`, pattern: { label: p.title, hue: (i * 61 + 20) % 360 }, created_at: p.created_at });
      p.cover = { img: { file: id }, pc: { zoom: 100, x: 50, y: 50 }, mob: { zoom: 100, x: 50, y: 50 } };
    });
  return out;
}

/** 연관 포스트(F7) — 일기의 "누구나 보는 글"에 묶어 둔 글. 멤버 공개 글이 하나 끼어 있어 손님에게는 그 줄이 빠져요(D7 G7) */
export function seedLinks(posts: PostRow[]): PostLinkRow[] {
  const has = (id: string) => posts.some((p) => p.id === id);
  const to = ["p-diary-extra-1", "p-일기-member", "p-diary-extra-2", "p-diary-extra-4"].filter(has);
  return has("p-일기-all") ? to.map((b, ord) => ({ a: "p-일기-all", b, kind: "related" as const, ord })) : [];
}

/**
 * 테마 세 벌(F5) — 이름 · 색은 지어낸 예시예요. 브금 주소는 비워 둬요(저장소에 남의 영상 주소를 넣지 않음 —
 * 직접 미리보기의 확인용 화면에서 자기 플리 주소를 넣어 시험해요).
 * "봄 나들이"는 바탕 사진 두 장(코드로 그린 무늬)이 WALL_SLIDE마다 바뀌어요.
 */
export const THEMES = { paper: "t-paper", night: "t-night", spring: "t-spring" } as const;

export function seedThemes(): { themes: ThemeRow[]; decor: FileRow[] } {
  const decor: FileRow[] = ["봄 바탕 1", "봄 바탕 2"].map((label, i) => ({
    id: `f-decor-${i + 1}`,
    owner_id: PEOPLE.owner,
    state: "decor",
    post_id: null,
    draft_id: null,
    type: "image/png",
    bytes: 1600 * 1000,
    w: 1600,
    h: 1000,
    name: `바탕-${i + 1}.png`,
    pattern: { label, hue: i === 0 ? 270 : 320 },
    created_at: day(0),
  }));
  const bgm = { url: "", skip: [], rep: "all", start: "first", vol: 60 } as const;
  const t = (id: string, name: string, ord: number, over: Omit<ThemeRow, "id" | "name" | "ord" | "v" | "bgm" | "sfx_file" | "fx"> & { fx?: ThemeRow["fx"] }): ThemeRow => ({
    id,
    name,
    ord,
    fx: { ...SCREEN_FX_0 },
    cursor: seedCursor(id),
    bgm: { ...bgm, skip: [] },
    sfx_file: null,
    v: 1,
    ...over,
  });
  const themes: ThemeRow[] = [
    t(THEMES.paper, "종이", 1, {
      colors: { bg: "#ebe6dd", sf: "#fffdf8", tx: "#1d1b18", ac: "#c4553f" },
      font: { body: "sans", title: "serif" },
      shadow: "4",
      wall: { kind: "grid", photos: [] },
      sfx: "tok",
    }),
    t(THEMES.night, "밤 산책", 2, {
      colors: { bg: "#1b2030", sf: "#242b3d", tx: "#ece8df", ac: "#e0a458" },
      font: { body: "serif", title: "serif" },
      shadow: "0",
      wall: { kind: "dots", photos: [] },
      sfx: "none",
      fx: seedScreenFx(THEMES.night),
    }),
    t(THEMES.spring, "봄 나들이", 3, {
      colors: { bg: "#efe9ff", sf: "#ffffff", tx: "#2d2640", ac: "#8a6fd1" },
      font: { body: "hand", title: "hand" },
      shadow: "2",
      wall: { kind: "photo", photos: decor.map((f) => ({ file: f.id })) },
      sfx: "ppyong",
      fx: seedScreenFx(THEMES.spring),
    }),
  ];
  return { themes, decor };
}

export function buildSeed(): FakeDb {
  let k = 0;
  const c = () => `${CANARY}${String(++k).padStart(3, "0")}`;

  const posts: PostRow[] = [
    ...standardSet(BOARDS.diary, "posting", "일기", 0, c),
    ...standardSet(BOARDS.hidden, "posting", "기록", 1, c),
    ...standardSet(BOARDS.album, "album", "사진", 2, c),
    ...albumExtras(),
    ...standardSet(BOARDS.studio, "memo", "작업", 3, c),
    ...standardSet(BOARDS.pair, "pair", "페어", 4, c),
    ...standardSet(BOARDS.card, "card", "카드", 5, c),
    // 투두 / 위시 항목은 공개 범위가 없어요(게시판을 따라감 — D3 5-2)
    ...["장보기", "편지 쓰기", "사진 정리"].map((title, i) =>
      post({ id: `p-todo-${i + 1}`, board: BOARDS.todo, kind: "todo", author: i === 0 ? PEOPLE.member1 : PEOPLE.member2, vis: "all", title, body: "", tags: ["이번 주"], n: 6 + i }),
    ),
    ...standardSet(BOARDS.session, "session", "세션", 7, c),
    // 일기에 전체 공개 글을 더 넣어 쪽 번호가 생기게
    ...Array.from({ length: 9 }, (_, i) =>
      post({ id: `p-diary-extra-${i + 1}`, board: BOARDS.diary, kind: "posting", author: i % 3 === 0 ? PEOPLE.owner : i % 3 === 1 ? PEOPLE.co : PEOPLE.member2, vis: "all", title: `가을 기록 ${i + 1}`, body: `오늘의 날씨는 맑음 ${i + 1}`, tags: i % 2 ? ["날씨"] : ["산책", "날씨"], n: 10 + i }),
    ),
    // 휴지통에 간 게시판 안의 글
    post({ id: "p-old-1", board: BOARDS.old, kind: "posting", author: PEOPLE.member1, vis: "all", title: `옛 글 ${c()}`, body: `옛 게시판 ${c()}`, tags: [], n: 1 }),
  ];

  const f9 = seedMemoTodo(BOARDS.todo, c);
  posts.push(...f9.posts);
  const converted = convertMemoTodo(posts, f9.entries);
  posts.splice(0, posts.length, ...converted.posts);

  const files = seedFiles(posts);
  linkAlbumImages(posts, files);
  const covers = seedCovers(posts);
  const group = seedAlbumGroup(); // 무늬 사진 번호가 밀리지 않게 seedFiles 뒤에 더해요
  posts.push(...group.posts);
  files.push(...group.files);
  const cards = seedCards(posts, files); // 프로필(F10) — 카드 모양 · 전신 그림 · 다른 버전 · 로그
  posts.push(...cards.posts);
  files.push(...cards.files);
  const pairs = seedPairs(posts, files); // 페어(F11) — 페어 모양 · 목록 카드 그림 · 페어 셋 더
  posts.push(...pairs.posts);
  files.push(...pairs.files);
  const sessions = seedSessions(posts, files); // TRPG 세션(F13) — 세션 모양 · 세션카드 그림 · 세션 아홉 더
  posts.push(...sessions.posts);
  files.push(...sessions.files);
  const logs = seedLogs(posts, []); // TRPG 백업 로그(F14) — 로그 줄 · 화자 · 얼굴 그림
  files.push(...logs.files);
  const look = seedThemes();
  const has = (id: string) => (posts.some((p) => p.id === id) ? id : null);
  const wc0 = seedWidgetContent(seedWidgets(THEMES), PEOPLE.owner, { member: has("p-album-extra-1"), privateOther: has("p-사진-private") });
  // F18 ②: 흐르는 공지 문구 · 배너창의 배너 목록 · 내 배너
  const nl = seedNoticeLinks(wc0.widgets, PEOPLE.owner);
  const deco = seedDeco(nl.widgets, PEOPLE.owner);
  const wc = { ...wc0, widgets: deco.widgets, files: [...wc0.files, ...nl.files, ...deco.files] };

  const post_secrets: PostSecretRow[] = posts.filter((p) => p.vis === "password").map((p) => ({ post_id: p.id, pw: FAKE_POST_PASSWORD, rev: 1 }));

  const cm = (id: string, post_id: string, author_id: string | null, body: string, n: number, extra: Partial<CommentRow> = {}): CommentRow => ({
    id,
    post_id,
    author_id,
    guest_name: null,
    parent_id: null,
    body,
    created_at: day(n, 15),
    updated_at: day(n, 15),
    deleted_at: null,
    deleted_by: null,
    ...extra,
  });
  const comments: CommentRow[] = [
    cm("c-1", "p-일기-all", PEOPLE.member2, "사진도 보고 싶어요!", 1),
    cm("c-2", "p-일기-all", null, "지나가다 들렀어요", 1, { guest_name: "나그네" }),
    cm("c-3", "p-일기-all", PEOPLE.owner, "다음엔 같이 가요", 2),
    cm("c-4", "p-일기-all", PEOPLE.member1, "좋아요", 2, { parent_id: "c-1" }),
    cm("c-5", "p-일기-member", PEOPLE.member2, `멤버 댓글 ${c()}`, 2),
    cm("c-6", "p-일기-pw", PEOPLE.owner, `비밀번호 글 댓글 ${c()}`, 3),
    cm("c-7", "p-일기-private", PEOPLE.owner, `비공개 글 댓글 ${c()}`, 4),
  ];

  // 캘린더(F17 ②): 일정 · 날짜 스티커 · 이달 메모 — 날짜는 이달 · 다음 달
  const cal = seedCalendar({ owner: PEOPLE.owner, co: PEOPLE.co }, c);

  const delegates = Object.fromEntries(DELEGATE_KEYS.map((key) => [key, true])) as Record<DelegateKey, boolean>;
  const people = members();

  return {
    v: FAKE_DB_VERSION,
    home_public: {
      name: "예시 홈",
      name_en: "sample",
      intro: "가짜 자료로 돌아가는 미리보기 홈이에요",
      join_mode: "open",
      guest_calendar: false,
      guest_dday: false,
      motion_off: false,
      main_theme: THEMES.paper,
      ...JOIN_FIELDS_0,
      my_banner: nl.my,
      v: 1,
    },
    home_private: { home_id: "fake-home", delegates, installed_at: day(0, 9), backup_remind: true, backup_key: FAKE_BACKUP_KEY },
    members: people,
    boards: boards(),
    posts,
    post_secrets,
    comments,
    memo_entries: converted.entries,
    log_lines: logs.lines,
    log_speakers: logs.speakers,
    log_styles: [],
    book_presets: [],
    post_links: [...seedLinks(posts), ...cards.links],
    drafts: [],
    files: [...files, ...covers, ...look.decor, ...wc.files],
    calendar_events: cal.events,
    calendar_colors: CAL_COLORS_0.map((x) => ({ ...x })),
    calendar_stickers: cal.stickers,
    calendar_memos: cal.memos,
    stickers: deco.stickers,
    placed_stickers: deco.placed,
    ddays: [{ id: "d-1", name: `처음 만난 날 ${c()}`, since: "2025-03-01", line: `기념 ${c()}`, ord: 1 }, ...wc.ddays],
    link_banners: nl.banners,
    themes: look.themes,
    widgets: wc.widgets,
    layout_history: [],
    color_sets: seedColorSets(),
    member_secrets: seedSecrets(people),
    invite_codes: seedInvites(),
    reset_codes: [],
    ...seedBackupBits(),
    ...seedNotifyBits(),
    // 관리 기록(B3): 처음 모습에는 없어요(제어판에서 무엇을 하면 그때 생겨요)
    audit_log: [],
    memo_seen: seedMemoSeen(converted.entries),
  };
}

/** 백업 도장 열쇠(가짜 — 진짜는 설치할 때 무작위로 만들어 서버만 읽어요 · X1-03) */
export const FAKE_BACKUP_KEY = "practice-backup-seal-2026";

/** 휴지통 · 백업(F21 ②): 백업 기록 한 줄(주인이 한 달쯤 전에 만듦) · 자동 백업 목록(비어 있음 — 주마다 것은 백업 탭을 열 때 흉내로) · 공지 읽은 표시 */
export function seedBackupBits(): Pick<FakeDb, "backup_log" | "auto_backups" | "notice_reads"> {
  return { backup_log: [{ id: "bk-1", at: day(5, 21), by: PEOPLE.owner, what: "make" }], auto_backups: [], notice_reads: [] };
}

/**
 * 알림(F22): 보는 사람마다 알림 창에 몇 줄(읽음 · 안 읽음 · 합친 줄 · 볼 수 없게 된 글) — 제목은 저장하지 않아요(볼 때 채움).
 * 알림 설정 · 기기 알림 기기는 비어 있음(처음 값으로 읽어요) · 날마다 도는 일은 아직 안 돎.
 */
export function seedNotifyBits(): Pick<FakeDb, "notifications" | "notify_prefs" | "push_devices" | "job_state"> {
  const n = (id: string, to_id: string, kind: NotificationRow["kind"], extra: Partial<NotificationRow>, at: string, read: boolean): NotificationRow => ({
    id,
    to_id,
    kind,
    ref_kind: "none",
    ref_id: null,
    group_key: id,
    count: 1,
    actor_id: null,
    created_at: at,
    read_at: read ? at : null,
    ...extra,
  });
  const post = (pid: string, k: "comment" | "memo") => ({ ref_kind: "post" as const, ref_id: pid, group_key: k === "comment" ? `post:${pid}:comments` : `memo:${pid}` });
  return {
    notifications: [
      // 주인(솔방울): 내 글 "가을 기록 1"에 댓글 둘 · 가입 신청 · 공동 작성자가 만든 백업(읽음)
      n("n-seed-1", PEOPLE.owner, "comment", { ...post("p-diary-extra-1", "comment"), count: 2, actor_id: PEOPLE.member2 }, day(36, 20), false),
      n("n-seed-2", PEOPLE.owner, "join", { group_key: "join", actor_id: PEOPLE.pending }, day(36, 9), false),
      n("n-seed-3", PEOPLE.owner, "co_backup", { actor_id: PEOPLE.co, what: "make" }, day(30, 22), true),
      // 공동 작성자(도토리): 가입 신청
      n("n-seed-4", PEOPLE.co, "join", { group_key: "join", actor_id: PEOPLE.pending }, day(36, 9), false),
      // 멤버(밤송이): 내 글에 댓글 · 가을 산책 타래가 이어짐 · 내 비공개 글에 주인 댓글(읽음)
      n("n-seed-5", PEOPLE.member1, "comment", { ...post("p-일기-all", "comment"), actor_id: PEOPLE.member2 }, day(36, 18), false),
      n("n-seed-6", PEOPLE.member1, "memo", { ...post("p-memo-walk", "memo"), actor_id: PEOPLE.owner, entry: "p-memo-walk-e4" }, day(15, 10), false),
      n("n-seed-7", PEOPLE.member1, "comment", { ...post("p-일기-private", "comment"), actor_id: PEOPLE.owner }, day(4, 15), true),
      // 멤버 2(은행잎): 휴지통에 간 내 글의 댓글 알림 → "볼 수 없는 글이에요" · 가을 산책 타래(읽음)
      n("n-seed-8", PEOPLE.member2, "comment", { ...post("p-일기-trashed", "comment"), actor_id: PEOPLE.member1 }, day(34, 11), false),
      n("n-seed-9", PEOPLE.member2, "memo", { ...post("p-memo-walk", "memo"), actor_id: PEOPLE.owner, entry: "p-memo-walk-e4" }, day(15, 10), true),
    ],
    notify_prefs: [],
    push_devices: [],
    job_state: { daily_on: null },
  };
}
