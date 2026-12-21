/**
 * 가짜 문 — 프로필형(D4 4-5 · D5 7-6 · D7 10장 ① · 시안 6-1 ~ 6-6).
 *
 * - card_create · card_update = 쓰기 화면의 [올리기] · [고친 내용 저장]과 보기 화면의 바로 고치기(저절로 저장).
 *   고치기는 **쓴 사람만**(post.edit — 주인도 남의 카드는 못 고침 · D2 4-2). 보내지 않은 칸은 그대로 둬요.
 * - 로그(card_log) = 내가 읽을 수 있는 포스팅 글만 담아요(D7 E15). 읽을 때는 양쪽을 다 읽을 수 있는 사람에게만(D7 G7).
 * - 다른 버전(version) = **내가 쓴 카드끼리만** 이어요(D7 10장 ① · E16). 한 번 이으면 양쪽 카드에 보여요(줄 하나를 양쪽이 같이 읽음).
 * - card_tags = 편집 모드의 [태그 바꾸기] — 내가 쓴 카드에만 바꾸고 남의 카드는 수만 알려요(D4 4-5 · E13).
 * - card_move · card_list_font = "내가 정한 순서" · 목록 글꼴 — 게시판 전체에 걸리는 값이라 주인 · [게시판 설정]만(D4 11장 8번 · E13).
 * - find_cards = 다른 버전 고르는 창 — **내 카드만** 나와요(8장 F10 · D7 10장 ①).
 *
 * 쓴 사람 · 쓴 때 · 게시판은 문이 정해요 — 화면이 보낸 값은 안 믿어요(D7 E3).
 */

import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import { BASE_FONTS } from "@/lib/config/keys";
import { CARD_LIMITS } from "@/lib/config/limits";
import { byManualOrder, cardRefs, cardSearchText, checkCard, checkCardName, faceOf, readCard, type CardData, type CardFont, type CardVersion } from "../card";
import type { Fail, FakeDb, LinkedPost, PostRow, Result } from "../types";
import { checkPostPassword, checkTags, checkVis } from "../validate";
import { dropDraft } from "./draft";
import { attachToPost, checkMediaKinds, checkRefs } from "./files";
import { checkRelated } from "./posting";
import { FORBIDDEN, NOT_FOUND, linkedPost, readable } from "./read";
import { getDb, mutate } from "./store";
import { boardTarget, currentViewer, postTarget } from "./targets";

const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", fields });
const done = <T>(data: T): Result<T> => ({ ok: true, data });

function newId(prefix: string): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return `${prefix}-${crypto.randomUUID()}`;
  } catch {
    /* 예비 길로 */
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function refuse(a: ReturnType<typeof can>): Fail {
  if (a.result === "notfound") return NOT_FOUND;
  if (a.result === "blocked") return { ok: false, error: "blocked", reason: a.reason };
  return FORBIDDEN;
}

/** 읽을 수 있는 카드(못 읽으면 없는 것처럼) */
function readableCard(d: FakeDb, v: Viewer, id: unknown) {
  if (typeof id !== "string") return null;
  const p = d.posts.find((x) => x.id === id);
  const t = p ? postTarget(d, p) : null;
  if (!p || !t || p.kind !== "card" || !isOk(can(v, "post.view", t))) return null;
  return { p, t };
}

/* ── 읽기에 붙는 것(read.ts get_post가 불러요) ───────────── */

/** 이 카드와 이어진 다른 버전(이 카드 먼저 · 이은 차례 · 읽을 수 있는 카드만 — D7 G7) */
export function versionsOf(d: FakeDb, v: Viewer, card: PostRow): CardVersion[] {
  const others = d.post_links
    .filter((l) => l.kind === "version" && (l.a === card.id || l.b === card.id))
    .sort((x, y) => x.ord - y.ord)
    .map((l) => d.posts.find((p) => p.id === (l.a === card.id ? l.b : l.a)))
    .filter((p): p is PostRow => !!p && p.kind === "card" && readable(d, v, p));
  const seen = new Set<string>();
  const list = [card, ...others].filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
  return list.length > 1 ? list.map(versionItem) : [];
}

export function versionItem(p: PostRow): CardVersion {
  const c = readCard(p.data);
  return { id: p.id, board_id: p.board_id, title: p.title, name: c.ver.name, face: faceOf(c) };
}

/** 로그 탭의 글(쓴 사람이 정한 차례 · 읽을 수 있는 글만 — D7 G7) */
export function logsOf(d: FakeDb, v: Viewer, cardId: string): LinkedPost[] {
  return d.post_links
    .filter((l) => l.kind === "card_log" && l.a === cardId)
    .sort((x, y) => x.ord - y.ord)
    .map((l) => d.posts.find((p) => p.id === l.b))
    .filter((p): p is PostRow => readable(d, v, p))
    .map(linkedPost);
}

/* ── 검사 ───────────────────────────────────────────────── */

/** 다른 버전 번호 — 내가 쓴(고칠 수 있는) 카드끼리만 · 자기 자신 빼고 · 겹침 없이 · CARD_LIMITS.versions까지 */
function checkVersions(d: FakeDb, v: Viewer, raw: unknown, self: string | null, strict: boolean): string[] | Fail {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) return strict ? invalid("versions") : [];
  const out: string[] = [];
  for (const id of raw) {
    if (typeof id !== "string" || id === self || out.includes(id)) continue;
    const found = readableCard(d, v, id);
    if (!found || !isOk(can(v, "post.edit", found.t))) {
      if (strict) return invalid("versions"); // 남의 카드 · 못 읽는 카드(D7 E16)
      continue;
    }
    out.push(id);
  }
  if (out.length > CARD_LIMITS.versions) return strict ? invalid("versions") : out.slice(0, CARD_LIMITS.versions);
  return out;
}

export type CardInput = {
  title?: unknown;
  vis?: unknown;
  password?: unknown;
  tags?: unknown;
  /** 카드 묶음(D5 7-6) — 늘 통째로 보내요 */
  card?: unknown;
  /** 로그로 담은 포스팅 글 번호(차례대로) */
  logs?: unknown;
  /** 이어붙인 다른 버전 카드 번호(차례대로) */
  versions?: unknown;
};

type Parsed = { card: CardData; logs: string[]; versions: string[] };

/** 카드 묶음 · 로그 · 다른 버전 검사 — strict = 올리기 · 고치기 / 아니면 쓰던 글(틀린 칸은 처음 값 · 그림은 늘 봐요) */
export function cardInput(d: FakeDb, v: Viewer, raw: { card?: unknown; logs?: unknown; versions?: unknown }, postId: string | null, strict: boolean): Parsed | Fail {
  const c = checkCard(raw.card, strict);
  if (!c.ok) return invalid(c.field);
  // 그림 칸에는 그림 파일만(영상 · 글꼴 · 소리 파일은 거절 — 백엔드 B8 · 앨범과 같은 차례: 종류가 먼저) → 누구의 파일인가(X1-15)
  const refs = cardRefs(c.value);
  const bad = checkMediaKinds(d, refs, []) ?? checkRefs(d, v, refs, postId);
  if (bad) return bad;
  const logs = checkRelated(d, v, raw.logs, postId, strict, CARD_LIMITS.logs, "logs");
  if (!Array.isArray(logs)) return logs;
  const versions = checkVersions(d, v, raw.versions, postId, strict);
  if (!Array.isArray(versions)) return versions;
  return { card: c.value, logs, versions };
}

function writeLogs(db: FakeDb, id: string, ids: string[]): void {
  db.post_links = db.post_links.filter((l) => !(l.kind === "card_log" && l.a === id));
  ids.forEach((b, ord) => db.post_links.push({ a: id, b, kind: "card_log", ord }));
}

/**
 * 이 카드의 다른 버전 줄을 새로 적어요. 휴지통에 간 카드와 이어진 줄은 남겨 둬요(되살리면 다시 보이게 —
 * 고르는 창에는 안 나와서 화면이 보낼 수 없는 줄이에요).
 */
function writeVersions(db: FakeDb, id: string, ids: string[]): void {
  const trashed = (other: string) => db.posts.some((p) => p.id === other && p.deleted_at !== null);
  db.post_links = db.post_links.filter((l) => !(l.kind === "version" && (l.a === id || l.b === id) && !trashed(l.a === id ? l.b : l.a)));
  ids.forEach((b, ord) => db.post_links.push({ a: id, b, kind: "version", ord }));
}

/* ── 올리기 · 고치기 ────────────────────────────────────── */

export async function card_create(boardId: string, input: CardInput): Promise<Result<{ id: string }>> {
  const d = getDb();
  const v = currentViewer(d);
  const b = d.boards.find((x) => x.id === boardId && x.t === "board");
  if (!b || b.kind !== "card") return NOT_FOUND;
  const bt = boardTarget(b);
  const a = can(v, "post.create", bt);
  if (!isOk(a)) return refuse(a);

  const title = checkCardName(input.title);
  const vis = checkVis(input.vis);
  const tags = checkTags(input.tags);
  const bad = [title, vis, tags].filter((c) => !c.ok).map((c) => (c.ok ? "" : c.field));
  if (bad.length || !title.ok || !vis.ok || !tags.ok) return invalid(...bad);
  const choice = can(v, "post.vis_choice", { board: bt, vis: vis.value });
  if (!isOk(choice)) return refuse(choice); // 게시판보다 넓은 공개 범위는 거절(D7 E4)
  let pw: string | null = null;
  if (vis.value === "password") {
    const c = checkPostPassword(input.password);
    if (!c.ok) return invalid(c.field);
    pw = c.value;
  }
  const parsed = cardInput(d, v, input, null, true);
  if ("ok" in parsed) return parsed;

  const id = newId("p");
  const now = new Date().toISOString();
  mutate((db) => {
    db.posts.push({
      id,
      board_id: b.id,
      kind: "card",
      author_id: v.id, // 문이 정함
      title: title.value,
      vis: vis.value,
      tags: tags.value,
      pinned: false,
      manual_ord: null,
      search_text: cardSearchText(title.value, parsed.card),
      data: parsed.card,
      cover: null,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      deleted_by: null,
    });
    if (pw !== null) db.post_secrets.push({ post_id: id, pw, rev: 1 });
    attachToPost(db, v.id, cardRefs(parsed.card), id);
    writeLogs(db, id, parsed.logs);
    writeVersions(db, id, parsed.versions);
    dropDraft(db, v.id, b.id, null); // [올리기]를 누르면 쓰던 글은 지워져요(D4 3-4)
  });
  return done({ id });
}

/**
 * 고치기 — 쓰기 화면의 [고친 내용 저장](전부 보냄)과 보기 화면의 바로 고치기(공개 범위 · 비밀번호는 안 보냄)가 같이 써요.
 * 공개 범위를 바꿀 때만 게시판과 견줘요(앨범 · 메모와 같은 규칙). 비밀번호 · 공개 범위가 바뀌면 비밀번호 판을 올려요(X1-13).
 * fromWriter = 쓰기 화면에서 저장(그 사람의 고치던 내용을 지워요 — D4 3-4).
 */
export async function card_update(id: string, input: CardInput & { fromWriter?: boolean }): Promise<Result<{ id: string }>> {
  const d = getDb();
  const v = currentViewer(d);
  const found = readableCard(d, v, id);
  if (!found) return NOT_FOUND;
  const { p, t } = found;
  const a = can(v, "post.edit", t);
  if (!isOk(a)) return refuse(a);

  const title = input.title === undefined ? { ok: true as const, value: p.title } : checkCardName(input.title);
  const vis = input.vis === undefined ? { ok: true as const, value: p.vis } : checkVis(input.vis);
  const tags = input.tags === undefined ? { ok: true as const, value: p.tags } : checkTags(input.tags);
  const bad = [title, vis, tags].filter((c) => !c.ok).map((c) => (c.ok ? "" : c.field));
  if (bad.length || !title.ok || !vis.ok || !tags.ok) return invalid(...bad);
  if (vis.value !== p.vis) {
    const choice = can(v, "post.vis_choice", { board: t.board, vis: vis.value });
    if (!isOk(choice)) return refuse(choice);
  }
  let newPw: string | null = null;
  if (vis.value === "password") {
    const keep = (input.password === undefined || input.password === "") && p.vis === "password";
    if (!keep) {
      const c = checkPostPassword(input.password);
      if (!c.ok) return invalid(c.field);
      newPw = c.value;
    }
  }
  const parsed = cardInput(d, v, { card: input.card === undefined ? p.data : input.card, logs: input.logs, versions: input.versions }, id, true);
  if ("ok" in parsed) return parsed;

  const now = new Date().toISOString();
  mutate((db) => {
    const row = db.posts.find((x) => x.id === id);
    if (!row) return;
    const visChanged = row.vis !== vis.value;
    Object.assign(row, { title: title.value, vis: vis.value, tags: tags.value, data: parsed.card, search_text: cardSearchText(title.value, parsed.card), updated_at: now });
    const secret = db.post_secrets.find((x) => x.post_id === id);
    if (newPw !== null || visChanged) {
      if (secret) Object.assign(secret, { pw: newPw ?? (vis.value === "password" ? secret.pw : ""), rev: secret.rev + 1 });
      else if (newPw !== null) db.post_secrets.push({ post_id: id, pw: newPw, rev: 1 });
    }
    attachToPost(db, v.id, cardRefs(parsed.card), id);
    if (input.logs !== undefined) writeLogs(db, id, parsed.logs);
    if (input.versions !== undefined) writeVersions(db, id, parsed.versions);
    if (input.fromWriter === true) dropDraft(db, v.id, row.board_id, id);
  });
  return done({ id });
}

/* ── 편집 모드: 태그 바꾸기 · 내가 정한 순서 · 목록 글꼴 ──── */

/** [태그 바꾸기] — 고른 카드의 태그를 고른 태그로 바꿔요(0개도 돼요). 내 카드에만 · 남의 카드는 수만 */
export async function card_tags(ids: unknown, tagsRaw: unknown): Promise<Result<{ changed: number; skipped: number }>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > CARD_LIMITS.batch) return invalid("ids");
  const tags = checkTags(tagsRaw);
  if (!tags.ok) return invalid("tags");
  const mine: string[] = [];
  let skipped = 0;
  for (const id of new Set(ids)) {
    const found = readableCard(d, v, id);
    if (!found) return NOT_FOUND; // 못 읽는 카드가 하나라도 섞이면 통째로 없는 것처럼
    if (isOk(can(v, "post.edit", found.t))) mine.push(found.p.id);
    else skipped++;
  }
  const now = new Date().toISOString();
  mutate((db) => {
    for (const row of db.posts) if (mine.includes(row.id)) Object.assign(row, { tags: tags.value, updated_at: now });
  });
  return done({ changed: mine.length, skipped });
}

/** 게시판 카드의 "내가 정한 순서"(manual_ord가 없으면 최신순 자리 — lib/data/card.ts byManualOrder · 서버 문과 같은 차례) */
function manualOrder(db: FakeDb, boardId: string): PostRow[] {
  return db.posts.filter((p) => p.board_id === boardId && p.kind === "card").sort(byManualOrder);
}

/**
 * [앞으로 / 뒤로 옮기기] — 내가 읽을 수 있는 카드 가운데 바로 앞 · 뒤 카드와 자리를 바꿔요.
 * 못 읽는 카드는 건너뛰어요(그 자리는 그대로 — 못 읽는 카드의 자리를 알리지 않게).
 */
export async function card_move(id: unknown, dir: unknown): Promise<Result<{ done: true }>> {
  const d = getDb();
  const v = currentViewer(d);
  const found = readableCard(d, v, id);
  if (!found) return NOT_FOUND;
  if (dir !== "up" && dir !== "down") return invalid("dir");
  const a = can(v, "board.card_order");
  if (!isOk(a) || !isOk(can(v, "board.view", found.t.board))) return refuse(a);
  const list = manualOrder(d, found.p.board_id);
  const seen = list.filter((p) => readable(d, v, p));
  const i = seen.findIndex((p) => p.id === found.p.id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= seen.length) return done({ done: true }); // 끝이면 그대로
  const other = seen[j]!.id;
  mutate((db) => {
    const all = manualOrder(db, found.p.board_id);
    all.forEach((p, k) => (p.manual_ord = k + 1)); // 처음 옮길 때 지금 자리로 번호를 매겨요
    const x = db.posts.find((p) => p.id === found.p.id)!;
    const y = db.posts.find((p) => p.id === other)!;
    const tmp = x.manual_ord;
    x.manual_ord = y.manual_ord;
    y.manual_ord = tmp;
  });
  return done({ done: true });
}

/** 목록 글꼴(이름 · 제목 / 본문) — 주인 · [게시판 설정]만 · 기본 글꼴 넷 또는 null(테마 글꼴) */
export async function card_list_font(boardId: unknown, raw: unknown): Promise<Result<{ done: true }>> {
  const d = getDb();
  const v = currentViewer(d);
  const b = d.boards.find((x) => x.id === boardId && x.t === "board" && x.deleted_at === null);
  if (!b || b.kind !== "card" || !isOk(can(v, "board.view", boardTarget(b)))) return NOT_FOUND;
  const a = can(v, "board.card_order");
  if (!isOk(a)) return refuse(a);
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const pick = (x: unknown) => (x === null || x === undefined ? null : (BASE_FONTS as readonly unknown[]).includes(x) ? (x as CardFont["name"]) : undefined);
  const name = pick(o.name);
  const body = pick(o.body);
  if (name === undefined || body === undefined) return invalid("font");
  mutate((db) => {
    const row = db.boards.find((x) => x.id === b.id);
    if (row) row.list_font = { name, body };
  });
  return done({ done: true });
}

/* ── 다른 버전 고르는 창 ─────────────────────────────────── */

/** 내가 쓴 카드(모든 프로필 게시판 · 휴지통 빼고)를 이름으로 찾아요. 지금 카드는 빼요 */
export async function find_cards(input: { q?: unknown; exclude?: unknown }): Promise<Result<CardVersion[]>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!v.id || !isOk(can(v, "draft.own", { owner_id: v.id }))) return FORBIDDEN; // 승인된 사람만
  const q = typeof input.q === "string" ? input.q.trim().toLowerCase() : "";
  const exclude = typeof input.exclude === "string" ? input.exclude : null;
  const hits = d.posts
    .filter((p) => p.kind === "card" && p.id !== exclude && readable(d, v, p))
    .filter((p) => {
      const t = postTarget(d, p);
      return t !== null && isOk(can(v, "post.edit", t)); // 내 카드만(D7 10장 ①)
    })
    .filter((p) => !q || p.title.toLowerCase().includes(q) || readCard(p.data).ver.name.toLowerCase().includes(q))
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    .slice(0, CARD_LIMITS.find)
    .map(versionItem);
  return done(hits);
}
