/**
 * 가짜 문 — 제어판 › 게시판(F20 ② · 시안 12-3 · D2 4-5 · D4 8장 · D7 I3).
 *
 * 누가 무엇을(서버가 "무슨 일인가"로 봐요 — 화면에서 숨기는 것은 권한이 아니에요):
 * - board_admin_list · board_create · link_create · board_order · link_delete · board_update의 기본 · 목록 모양 칸 = "게시판 설정"(board.manage)
 * - board_update의 권한 칸(볼 · 쓸 수 있는 사람 · 댓글 · 권한 없는 글 표시) = "게시판 설정" + "게시판 권한 · 지우기"(board.perm)
 * - board_delete = board.delete(같은 두 스위치) — 글째 휴지통으로(되살리기는 휴지통에서 · 메뉴 맨 아래로 돌아와요)
 * 손님 · 승인 대기 · 세계 전용 멤버 · 멤버 · 맡기기를 끈 공동 작성자는 거절이에요(시험 door-f20b).
 *
 * - 이름은 같은 것이 둘이면 안 돼요(앞뒤 빈칸 · 큰 · 작은 영어 글자는 같은 것으로 — 바깥 링크 이름도 같이 셈).
 * - 바깥 링크 주소는 https만(URL_RULE · D4 15장 D).
 * - 글 수(count)는 보는 사람이 읽을 수 있는 글만 세요(공동 작성자에게 남의 비공개 글이 몇 개인지 알려 주지 않게 — D2 4-6과 같은 생각).
 * - 게시판의 "볼 수 있는 사람"을 좁혀도 이미 쓴 글의 공개 범위는 그대로예요. 읽기는 늘 게시판이 먼저 막아요(D3 8-2).
 */

import { can, isOk } from "@/lib/auth/can";
import { BOARD_KINDS_V1, type BoardKind } from "@/lib/config/keys";
import { BOARD_LIMITS } from "@/lib/config/limits";
import { checkBoardPatch, cleanBoardName, cleanLinkUrl, newBoardDefaults, sameBoardName } from "../boards";
import { boardPermChanged } from "../changes";
import type { AdminBoardItem, BoardRow, Fail, FakeDb, Result } from "../types";
import { noteAudit } from "./audit";
import { boardItem, FORBIDDEN, NOT_FOUND, readable } from "./read";
import { getDb, mutate } from "./store";
import { boardTarget, currentViewer } from "./targets";

const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", fields });
const done = <T>(data: T): Result<T> => ({ ok: true, data: structuredClone(data) });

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

/** 메뉴에 있는 것(지우지 않은 게시판 + 바깥 링크 · V1은 세계형 빼고) */
const live = (d: FakeDb) => d.boards.filter((b) => b.deleted_at === null && b.kind !== "world");
const nameTaken = (d: FakeDb, name: string, except?: string) => live(d).some((b) => b.id !== except && sameBoardName(b.name, name));

export async function board_admin_list(): Promise<Result<AdminBoardItem[]>> {
  const d = getDb();
  const v = currentViewer(d);
  const a = can(v, "board.manage");
  if (!isOk(a)) return refuse(a);
  const list = live(d)
    .filter((b) => b.t === "link" || isOk(can(v, "board.view", boardTarget(b))))
    .sort((x, y) => x.ord - y.ord)
    .map((b) => ({ ...boardItem(b), count: b.t === "link" ? 0 : d.posts.filter((p) => p.board_id === b.id && p.deleted_at === null && readable(d, v, p)).length }));
  return done(list);
}

/** 새 게시판 — 이름(같은 이름 금지) + 종류(만든 뒤 못 바꿔요 · V1에 세계형 없음) · 메뉴 맨 아래에 붙어요 */
export async function board_create(raw: unknown): Promise<Result<AdminBoardItem>> {
  const d = getDb();
  const a = can(currentViewer(d), "board.manage");
  if (!isOk(a)) return refuse(a);
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  if (Object.keys(r).some((k) => k !== "name" && k !== "kind")) return invalid("patch");
  const name = cleanBoardName(r.name);
  const kind = (BOARD_KINDS_V1 as readonly unknown[]).includes(r.kind) ? (r.kind as BoardKind) : null;
  if (!name || !kind) return invalid(...(!name ? ["name"] : []), ...(!kind ? ["kind"] : []));
  if (nameTaken(d, name)) return invalid("name_taken");
  if (live(d).length >= BOARD_LIMITS.max) return { ok: false, error: "blocked", reason: "board_full" };
  const row = mutate((db) => {
    const b: BoardRow = { ...newBoardDefaults(kind), id: newId("b"), name, ord: Math.max(0, ...db.boards.map((x) => x.ord)) + 1, deleted_at: null, deleted_by: null };
    db.boards.push(b);
    noteAudit(db, currentViewer(db).id, "board.create", { kind: "board", label: name }, { kind }); // 관리 기록(B4 · D3 4장)
    return b;
  });
  return done({ ...boardItem(row), count: 0 });
}

/** 메뉴의 바깥 링크 — 이름 · 주소(https만) · 새 창으로 열기 */
export async function link_create(raw: unknown): Promise<Result<AdminBoardItem>> {
  const d = getDb();
  const a = can(currentViewer(d), "board.manage");
  if (!isOk(a)) return refuse(a);
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  if (Object.keys(r).some((k) => k !== "name" && k !== "url" && k !== "new_tab")) return invalid("patch");
  const name = cleanBoardName(r.name);
  const url = cleanLinkUrl(r.url);
  if (!name || !url || (r.new_tab !== undefined && typeof r.new_tab !== "boolean")) return invalid(...(!name ? ["name"] : []), ...(!url ? ["url"] : []));
  if (nameTaken(d, name)) return invalid("name_taken");
  if (live(d).length >= BOARD_LIMITS.max) return { ok: false, error: "blocked", reason: "board_full" };
  const row = mutate((db) => {
    const b: BoardRow = {
      ...newBoardDefaults("posting"),
      t: "link",
      kind: null,
      list_theme: null,
      comments: "off",
      todo_mode: null,
      id: newId("l"),
      name,
      url,
      new_tab: r.new_tab !== false,
      on_desk: false,
      ord: Math.max(0, ...db.boards.map((x) => x.ord)) + 1,
      deleted_at: null,
      deleted_by: null,
    };
    db.boards.push(b);
    return b;
  });
  return done({ ...boardItem(row), count: 0 });
}

/** 게시판 · 바깥 링크 고치기 — 보낸 칸만(checkBoardPatch) · 권한 칸이 있으면 board.perm도 */
export async function board_update(id: unknown, raw: unknown): Promise<Result<AdminBoardItem>> {
  const d = getDb();
  const v = currentViewer(d);
  const b = typeof id === "string" ? live(d).find((x) => x.id === id) : undefined;
  if (!b || (b.t === "board" && !isOk(can(v, "board.view", boardTarget(b))))) return NOT_FOUND;
  const a = can(v, "board.manage");
  if (!isOk(a)) return refuse(a);
  const c = checkBoardPatch(b, raw);
  if (!c.ok) return invalid(c.field);
  if (c.perm) {
    const p = can(v, "board.perm");
    if (!isOk(p)) return refuse(p);
  }
  if (c.value.name !== undefined && nameTaken(d, c.value.name, b.id)) return invalid("name_taken");
  const changed = boardPermChanged(b, c.value);
  const row = mutate((db) => {
    const x = db.boards.find((y) => y.id === b.id)!;
    Object.assign(x, c.value);
    if (changed.length) noteAudit(db, v.id, "board.perm", { kind: "board", label: x.name }, { fields: changed }); // 권한 칸이 실제로 바뀌었을 때만(B4)
    return x;
  });
  return done({ ...boardItem(row), count: row.t === "link" ? 0 : d.posts.filter((p) => p.board_id === row.id && p.deleted_at === null && readable(d, v, p)).length });
}

/** 메뉴 순서 — 메뉴에 있는 것 전부를 새 차례로(빠지거나 남는 번호가 있으면 거절) */
export async function board_order(ids: unknown): Promise<Result<{ done: true }>> {
  const d = getDb();
  const a = can(currentViewer(d), "board.manage");
  if (!isOk(a)) return refuse(a);
  const all = live(d).map((b) => b.id);
  if (!Array.isArray(ids) || ids.length !== all.length || new Set(ids).size !== ids.length || !ids.every((x) => typeof x === "string" && all.includes(x))) return invalid("ids");
  mutate((db) => {
    ids.forEach((id, i) => {
      const x = db.boards.find((y) => y.id === id);
      if (x) x.ord = i + 1;
    });
  });
  return done({ done: true as const });
}

/** 게시판 지우기 — 글째 휴지통으로(되살리기는 휴지통에서 · D4 3-1 다 · D2 4-6) */
export async function board_delete(id: unknown): Promise<Result<{ count: number }>> {
  const d = getDb();
  const v = currentViewer(d);
  const b = typeof id === "string" ? live(d).find((x) => x.id === id && x.t === "board") : undefined;
  if (!b || !isOk(can(v, "board.view", boardTarget(b)))) return NOT_FOUND;
  const a = can(v, "board.delete");
  if (!isOk(a)) return refuse(a);
  const count = d.posts.filter((p) => p.board_id === b.id && p.deleted_at === null && readable(d, v, p)).length;
  mutate((db) => {
    const x = db.boards.find((y) => y.id === b.id);
    if (x) Object.assign(x, { deleted_at: new Date().toISOString(), deleted_by: v.id });
    noteAudit(db, v.id, "board.delete", { kind: "board", label: b.name }); // 관리 기록(B4)
  });
  return done({ count });
}

/** 바깥 링크 지우기 — 메뉴 항목만 사라져요(되돌리기 없음 · D4 3-1 다) */
export async function link_delete(id: unknown): Promise<Result<{ id: string }>> {
  const d = getDb();
  const b = typeof id === "string" ? live(d).find((x) => x.id === id && x.t === "link") : undefined;
  if (!b) return NOT_FOUND;
  const a = can(currentViewer(d), "board.manage");
  if (!isOk(a)) return refuse(a);
  mutate((db) => {
    db.boards = db.boards.filter((y) => y.id !== b.id);
  });
  return done({ id: b.id });
}
