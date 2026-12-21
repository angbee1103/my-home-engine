/**
 * 가짜 문 — TRPG 세션 카드형(D4 4-7 · D5 7-7 · 시안 9-1 · 9-2).
 *
 * - session_create = [+ 세션] 등록 창의 [세션 올리기] — 그 게시판에 쓸 수 있는 사람.
 * - session_update = 정보창 [편집] → 같은 창의 [고친 내용 저장] — **쓴 사람만**(post.edit — 주인 · 공동 작성자도 남의 세션은 못 고침 · D2 4-2).
 *   보내지 않은 칸은 그대로 · 공개 범위는 바뀔 때만 게시판과 견줘요(프로필 · 페어와 같은 규칙) · 비밀번호가 바뀌면 비밀번호 판을 올려요(X1-13).
 * - has_log(백업 로그가 있나) · log_view는 이 문이 안 받아요 — 로그 가져오기(F14)만 바꿔요. 고칠 때도 옛 값을 그대로 둬요.
 * - 세션카드 그림은 "이 글의 것 또는 내가 올린 것"만(X1-15) · 그림 파일만(글꼴 · 영상 파일은 거절).
 * - 지우기 · 되살리기는 다른 글과 같은 post_trash · trash_restore예요.
 *
 * 쓴 사람 · 쓴 때 · 게시판은 문이 정해요 — 화면이 보낸 값은 안 믿어요(D7 E3).
 */

import { can, isOk } from "@/lib/auth/can";
import { IMG_TYPES } from "@/lib/config/limits";
import { checkSession, readSession, sessionRefs, sessionSearchText, type SessionData } from "../trpg";
import type { Fail, FakeDb, Result } from "../types";
import { checkPostPassword, checkTags, checkTitle, checkVis } from "../validate";
import { attachToPost, checkRefs } from "./files";
import { FORBIDDEN, NOT_FOUND } from "./read";
import { getDb, mutate } from "./store";
import { boardTarget, currentViewer, postTarget } from "./targets";

const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", fields });
const done = <T>(data: T): Result<T> => ({ ok: true, data });
const IMAGE_TYPES: readonly string[] = IMG_TYPES;

function newId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return `p-${crypto.randomUUID()}`;
  } catch {
    /* 예비 길로 */
  }
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function refuse(a: ReturnType<typeof can>): Fail {
  if (a.result === "notfound") return NOT_FOUND;
  if (a.result === "blocked") return { ok: false, error: "blocked", reason: a.reason };
  return FORBIDDEN;
}

/** 세션카드 그림은 그림 파일만(남의 파일 · 다른 글의 파일은 checkRefs가 막아요) */
function checkImageKind(d: FakeDb, s: Pick<SessionData, "card">): Fail | null {
  const img = s.card.img;
  if (!img || !("file" in img)) return null;
  const f = d.files.find((x) => x.id === img.file);
  if (f && !IMAGE_TYPES.includes(f.type)) return invalid("card");
  return null;
}

export type SessionInput = {
  /** 시나리오 제목(꼭) */
  title?: unknown;
  vis?: unknown;
  password?: unknown;
  tags?: unknown;
  /** 세션 묶음(D5 7-7) — 늘 통째로 보내요 */
  session?: unknown;
};

/** [+ 세션] → [세션 올리기] */
export async function session_create(boardId: string, input: SessionInput): Promise<Result<{ id: string }>> {
  const d = getDb();
  const v = currentViewer(d);
  const b = d.boards.find((x) => x.id === boardId && x.t === "board" && x.deleted_at === null);
  if (!b || b.kind !== "session") return NOT_FOUND;
  const bt = boardTarget(b);
  if (!isOk(can(v, "board.view", bt))) return NOT_FOUND;
  const a = can(v, "post.create", bt);
  if (!isOk(a)) return refuse(a);

  const title = checkTitle(input.title);
  const vis = checkVis(input.vis);
  const tags = checkTags(input.tags);
  const s = checkSession(input.session);
  const bad = [title, vis, tags, s].filter((c) => !c.ok).map((c) => (c.ok ? "" : c.field));
  if (bad.length || !title.ok || !vis.ok || !tags.ok || !s.ok) return invalid(...bad);
  const choice = can(v, "post.vis_choice", { board: bt, vis: vis.value });
  if (!isOk(choice)) return refuse(choice); // 게시판보다 넓은 공개 범위는 거절(D7 E4)
  let pw: string | null = null;
  if (vis.value === "password") {
    const c = checkPostPassword(input.password);
    if (!c.ok) return invalid(c.field);
    pw = c.value;
  }
  const kind = checkImageKind(d, s.value);
  if (kind) return kind;
  const refs = checkRefs(d, v, sessionRefs({ ...s.value, has_log: false }), null);
  if (refs) return refs;

  const data: SessionData = { ...s.value, has_log: false };
  const id = newId();
  const now = new Date().toISOString();
  mutate((db) => {
    db.posts.push({
      id,
      board_id: b.id,
      kind: "session",
      author_id: v.id, // 문이 정함
      title: title.value,
      vis: vis.value,
      tags: tags.value,
      pinned: false,
      manual_ord: null,
      search_text: sessionSearchText(title.value, data, tags.value),
      data,
      cover: null,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      deleted_by: null,
    });
    if (pw !== null) db.post_secrets.push({ post_id: id, pw, rev: 1 });
    attachToPost(db, v.id, sessionRefs(data), id);
  });
  return done({ id });
}

/** 정보창 [편집] → [고친 내용 저장] — 쓴 사람만 · 보내지 않은 칸은 그대로 */
export async function session_update(id: string, input: SessionInput): Promise<Result<{ id: string }>> {
  const d = getDb();
  const v = currentViewer(d);
  const p = typeof id === "string" ? d.posts.find((x) => x.id === id) : undefined;
  const t = p ? postTarget(d, p) : null;
  if (!p || !t || p.kind !== "session" || !isOk(can(v, "post.view", t))) return NOT_FOUND; // 못 읽으면 없는 것처럼
  const a = can(v, "post.edit", t);
  if (!isOk(a)) return refuse(a);

  const title = input.title === undefined ? { ok: true as const, value: p.title } : checkTitle(input.title);
  const vis = input.vis === undefined ? { ok: true as const, value: p.vis } : checkVis(input.vis);
  const tags = input.tags === undefined ? { ok: true as const, value: p.tags } : checkTags(input.tags);
  const old = readSession(p.data);
  const s = input.session === undefined ? { ok: true as const, value: old } : checkSession(input.session);
  const bad = [title, vis, tags, s].filter((c) => !c.ok).map((c) => (c.ok ? "" : c.field));
  if (bad.length || !title.ok || !vis.ok || !tags.ok || !s.ok) return invalid(...bad);
  if (vis.value !== p.vis) {
    const choice = can(v, "post.vis_choice", { board: t.board, vis: vis.value });
    if (!isOk(choice)) return refuse(choice); // 게시판보다 넓은 공개 범위는 거절(D7 E4)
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
  // 백업 로그 · 로그 보기의 처음 모습은 이 창이 못 바꿔요(F14만)
  const data: SessionData = { ...s.value, has_log: old.has_log, ...(old.log_view !== undefined ? { log_view: old.log_view } : {}), ...(old.log_from ? { log_from: old.log_from } : {}) };
  const kind = checkImageKind(d, data);
  if (kind) return kind;
  const refs = checkRefs(d, v, sessionRefs(data), id);
  if (refs) return refs;

  const now = new Date().toISOString();
  mutate((db) => {
    const row = db.posts.find((x) => x.id === id);
    if (!row) return;
    const visChanged = row.vis !== vis.value;
    Object.assign(row, { title: title.value, vis: vis.value, tags: tags.value, data, search_text: sessionSearchText(title.value, data, tags.value), updated_at: now });
    const secret = db.post_secrets.find((x) => x.post_id === id);
    if (newPw !== null || visChanged) {
      if (secret) Object.assign(secret, { pw: newPw ?? (vis.value === "password" ? secret.pw : ""), rev: secret.rev + 1 });
      else if (newPw !== null) db.post_secrets.push({ post_id: id, pw: newPw, rev: 1 });
    }
    attachToPost(db, v.id, sessionRefs(data), id);
  });
  return done({ id });
}
