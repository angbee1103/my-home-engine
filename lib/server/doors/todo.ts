import "server-only";
import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import { boardTarget } from "@/lib/data/readCore";
import { checkTodoBody, checkTodoLinks, readTodo, todoData, todoSearchText } from "@/lib/data/todo";
import type { Fail } from "@/lib/data/types";
import { checkTags, checkTitle } from "@/lib/data/validate";
import { EMPTY_BLOCKS } from "@/lib/richtext/blocks";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid } from "../door";
import { newId } from "../ids";
import { objOf } from "../postInput";
import { boardRow, postWithTarget, postsWithTarget, type PostWithTarget } from "../posts";

/**
 * 투두 / 위시형(25 문서 6장 B7 · D4 4-6 · D2 8장 13번 · D5 7-7) — 가짜 문(lib/data/fake/todo.ts)과 같은 이름 · 같은 차례 · 같은 답.
 *
 * - todo_add = 맨 위 새 항목 칸(제목 + 태그) — 그 게시판에 쓸 수 있는 사람(todo.item).
 * - todo_update = 항목 고치기(제목 · 태그 · 내용(굵게만) · 링크) — 그 게시판에 쓸 수 있는 사람이면 남이 넣은 항목에도(post.edit가 투두면 그렇게 답해요 · D7 E12).
 * - todo_check = 체크 / 체크 풀기 — 여러 개를 한 번에. 하나라도 안 되는 항목이 섞이면 통째로 안 해요(D7 9장 2번).
 * - 지우기는 post_trash(B6) · 되살리기는 trash_restore. 공개 범위는 없어요(게시판을 따라감 — 글 표의 vis는 늘 "all").
 * 쓴 사람 · 쓴 때 · 끝낸 때는 문이 정해요(D7 E3). 바꾸는 항목은 번호 차례로 붙잡아요(동시에 체크해도 반쯤 된 모습이 없게).
 */

const done = <T>(data: T) => ({ ok: true as const, data });

function refuse(a: ReturnType<typeof can>): Fail {
  if (a.result === "notfound") return NOT_FOUND;
  if (a.result === "blocked") return { ok: false, error: "blocked", reason: a.reason };
  return FORBIDDEN;
}

const viewable = (v: Viewer, x: PostWithTarget | null | undefined): x is PostWithTarget => !!x && x.p.kind === "todo" && isOk(can(v, "post.view", x.t));

/** 새 항목 — 목록 맨 위에 생겨요(최신순) */
export const todo_add = defineDoor<{ boardId: unknown; input: Record<string, unknown> }, { id: string }>({
  name: "todo_add",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { boardId: args[0], input: objOf(args[1]) } }),
  run: async (ctx, { boardId, input }) => {
    const v = ctx.viewer;
    const b = await boardRow(ctx.tx, boardId, "share");
    if (!b || b.t !== "board" || b.kind !== "todo") return NOT_FOUND;
    const a = can(v, "todo.item", boardTarget(b));
    if (!isOk(a)) return refuse(a);
    const title = checkTitle(input.title);
    const tags = checkTags(input.tags);
    const bad = [title, tags].filter((c) => !c.ok).map((c) => (c.ok ? "" : c.field));
    if (bad.length || !title.ok || !tags.ok) return invalid(...bad);

    const id = newId();
    const data = todoData({ body: EMPTY_BLOCKS, links: [], done: false, done_at: null });
    await ctx.tx`
      insert into app.posts (id, board_id, kind, author_id, title, vis, tags, pinned, search_text, data, cover, created_at, updated_at)
      values (${id}, ${b.id}, 'todo', ${v.id}, ${title.value}, 'all', ${tags.value}, false,
              ${todoSearchText(title.value, "", tags.value)}, ${ctx.tx.json(data as never)}, null, ${ctx.now}::timestamptz, ${ctx.now}::timestamptz)`;
    return done({ id });
  },
});

/** 고치기 — 보내지 않은 칸은 그대로 */
export const todo_update = defineDoor<{ id: unknown; input: Record<string, unknown> }, { id: string }>({
  name: "todo_update",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0], input: objOf(args[1]) } }),
  run: async (ctx, { id, input }) => {
    const v = ctx.viewer;
    const found = await postWithTarget(ctx.tx, id, "update");
    if (!viewable(v, found)) return NOT_FOUND;
    const a = can(v, "post.edit", found.t);
    if (!isOk(a)) return refuse(a);

    const cur = readTodo(found.p.data);
    const title = input.title === undefined ? ({ ok: true, value: found.p.title } as const) : checkTitle(input.title);
    const tags = input.tags === undefined ? ({ ok: true, value: found.p.tags } as const) : checkTags(input.tags);
    const body = input.body === undefined ? checkTodoBody(cur.body) : checkTodoBody(input.body);
    const links = input.links === undefined ? ({ ok: true, value: cur.links } as const) : checkTodoLinks(input.links);
    const bad = [title, tags, body, links].filter((c) => !c.ok).map((c) => (c.ok ? "" : c.field));
    if (bad.length || !title.ok || !tags.ok || !body.ok || !links.ok) return invalid(...bad);

    const data = todoData({ ...cur, body: body.value, links: links.value });
    await ctx.tx`
      update app.posts set title = ${title.value}, tags = ${tags.value}, data = ${ctx.tx.json(data as never)},
        search_text = ${todoSearchText(title.value, body.plain, tags.value)}, updated_at = ${ctx.now}::timestamptz
      where id = ${found.p.id}`;
    return done({ id: found.p.id });
  },
});

/** 체크 / 체크 풀기(여러 개 한 번에 — 하나라도 안 되면 통째로 안 함) */
export const todo_check = defineDoor<{ ids: unknown; isDone: unknown }, { count: number }>({
  name: "todo_check",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { ids: args[0], isDone: args[1] } }),
  run: async (ctx, { ids, isDone }) => {
    const v = ctx.viewer;
    if (!Array.isArray(ids) || ids.length === 0 || typeof isDone !== "boolean") return invalid("ids");
    const list = [...new Set(ids)];
    const found = await postsWithTarget(ctx.tx, list.filter((x): x is string => typeof x === "string"), "update");
    for (const id of list) {
      const x = typeof id === "string" ? found.get(id) : undefined;
      if (!viewable(v, x)) return NOT_FOUND;
      const a = can(v, "post.edit", x.t);
      if (!isOk(a)) return refuse(a);
    }
    const at = ctx.now.toISOString();
    for (const id of list as string[]) {
      const x = found.get(id)!;
      const cur = readTodo(x.p.data);
      if (cur.done === isDone) continue;
      const data = todoData({ ...cur, done: isDone, done_at: isDone ? at : null });
      await ctx.tx`update app.posts set data = ${ctx.tx.json(data as never)}, updated_at = ${ctx.now}::timestamptz where id = ${id}`;
    }
    return done({ count: list.length });
  },
});
