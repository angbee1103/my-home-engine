/**
 * 가짜 문 — 투두 / 위시형(D4 4-6 · D2 8장 13번 · D5 7-7 · 시안 7-1 · 7-2).
 *
 * - todo_add = 맨 위 새 항목 칸(제목 + 태그) — 그 게시판에 쓸 수 있는 사람(todo.item).
 * - todo_update = 항목 고치기(제목 · 태그 · 내용(굵게만) · 링크) — 그 게시판에 쓸 수 있는 사람이면 남이 넣은 항목에도(post.edit가 투두면 그렇게 답해요).
 * - todo_check = 체크(완료로) / 체크 풀기(할 일로) — 여러 개를 한 번에(되돌리기가 방금 옮긴 것들을 한꺼번에 돌려놔요).
 *   하나라도 안 되는 항목이 섞이면 통째로 안 해요(D7 9장 2번).
 * - 지우기는 post_trash(D2 4-2 — 쓴 사람 · 주인 · 공동 작성자) · 되살리기는 trash_restore.
 * - 공개 범위는 없어요(게시판을 따라감 — 글 표의 vis는 늘 "all").
 *
 * 쓴 사람 · 쓴 때 · 끝낸 때는 문이 정해요 — 화면이 보낸 값은 안 믿어요(D7 E3).
 */

import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import { EMPTY_BLOCKS } from "@/lib/richtext/blocks";
import { checkTodoBody, checkTodoLinks, readTodo, todoData, todoSearchText } from "../todo";
import type { Fail, FakeDb, PostRow, Result } from "../types";
import { checkTags, checkTitle } from "../validate";
import { FORBIDDEN, NOT_FOUND } from "./read";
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

/** 읽을 수 있는 투두 항목(못 읽으면 없는 것처럼) */
function readableItem(d: FakeDb, v: Viewer, id: unknown): { p: PostRow; t: NonNullable<ReturnType<typeof postTarget>> } | null {
  if (typeof id !== "string") return null;
  const p = d.posts.find((x) => x.id === id);
  const t = p ? postTarget(d, p) : null;
  if (!p || !t || p.kind !== "todo" || !isOk(can(v, "post.view", t))) return null;
  return { p, t };
}

/** 새 항목 — 목록 맨 위에 생겨요(최신순) */
export async function todo_add(boardId: string, input: { title: unknown; tags?: unknown }): Promise<Result<{ id: string }>> {
  const d = getDb();
  const v = currentViewer(d);
  const b = d.boards.find((x) => x.id === boardId && x.t === "board");
  if (!b || b.kind !== "todo") return NOT_FOUND;
  const a = can(v, "todo.item", boardTarget(b));
  if (!isOk(a)) return refuse(a);
  const title = checkTitle(input?.title);
  const tags = checkTags(input?.tags);
  const bad = [title, tags].filter((c) => !c.ok).map((c) => (c.ok ? "" : c.field));
  if (bad.length || !title.ok || !tags.ok) return invalid(...bad);

  const id = newId("p");
  const now = new Date().toISOString();
  mutate((db) => {
    db.posts.push({
      id,
      board_id: b.id,
      kind: "todo",
      author_id: v.id, // 문이 정함
      title: title.value,
      vis: "all", // 투두 항목은 게시판을 따라가요(D3 5-2)
      tags: tags.value,
      pinned: false,
      search_text: todoSearchText(title.value, "", tags.value),
      data: todoData({ body: EMPTY_BLOCKS, links: [], done: false, done_at: null }),
      cover: null,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      deleted_by: null,
    });
  });
  return done({ id });
}

/** 고치기 — 보내지 않은 칸은 그대로 */
export async function todo_update(id: string, input: { title?: unknown; tags?: unknown; body?: unknown; links?: unknown }): Promise<Result<{ id: string }>> {
  const d = getDb();
  const v = currentViewer(d);
  const found = readableItem(d, v, id);
  if (!found) return NOT_FOUND;
  const a = can(v, "post.edit", found.t);
  if (!isOk(a)) return refuse(a);

  const cur = readTodo(found.p.data);
  const title = input.title === undefined ? ({ ok: true, value: found.p.title } as const) : checkTitle(input.title);
  const tags = input.tags === undefined ? ({ ok: true, value: found.p.tags } as const) : checkTags(input.tags);
  const body = input.body === undefined ? checkTodoBody(cur.body) : checkTodoBody(input.body);
  const links = input.links === undefined ? ({ ok: true, value: cur.links } as const) : checkTodoLinks(input.links);
  const bad = [title, tags, body, links].filter((c) => !c.ok).map((c) => (c.ok ? "" : c.field));
  if (bad.length || !title.ok || !tags.ok || !body.ok || !links.ok) return invalid(...bad);

  const now = new Date().toISOString();
  mutate((db) => {
    const row = db.posts.find((x) => x.id === id);
    if (!row) return;
    Object.assign(row, {
      title: title.value,
      tags: tags.value,
      data: todoData({ ...cur, body: body.value, links: links.value }),
      search_text: todoSearchText(title.value, body.plain, tags.value),
      updated_at: now,
    });
  });
  return done({ id });
}

/** 체크 / 체크 풀기(여러 개 한 번에 — 하나라도 안 되면 통째로 안 함) */
export async function todo_check(ids: unknown, isDone: unknown): Promise<Result<{ count: number }>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!Array.isArray(ids) || ids.length === 0 || typeof isDone !== "boolean") return invalid("ids");
  const list = [...new Set(ids)];
  for (const id of list) {
    const found = readableItem(d, v, id);
    if (!found) return NOT_FOUND;
    const a = can(v, "post.edit", found.t);
    if (!isOk(a)) return refuse(a);
  }
  const now = new Date().toISOString();
  mutate((db) => {
    for (const id of list) {
      const row = db.posts.find((x) => x.id === id);
      if (!row) continue;
      const cur = readTodo(row.data);
      if (cur.done === isDone) continue;
      Object.assign(row, { data: todoData({ ...cur, done: isDone, done_at: isDone ? now : null }), updated_at: now });
    }
  });
  return done({ count: list.length });
}
