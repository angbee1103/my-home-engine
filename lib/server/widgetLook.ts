import "server-only";
import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import type { BoardTarget } from "@/lib/auth/types";
import { readTodo } from "@/lib/data/todo";
import type { WidgetRow } from "@/lib/data/types";
import { TODO_WIDGET } from "@/lib/config/limits";
import { viewNeeds, type ViewAlbumPost, type ViewBoard, type ViewLook, type ViewTodo, type ViewTodoPost } from "@/lib/data/widgetView";
import { refKey, type ImageRef } from "@/lib/media/refs";
import { todayKey } from "@/lib/widgets/ddayMath";
import type { Tx } from "./db";
import { readDdays } from "./doors/ddays";
import { readBanners, readMyBannerRow } from "./doors/links";

/**
 * 위젯 안 내용(view)을 만들 때 쓰는 "보는 사람에 맞춘 자료"를 서버가 한꺼번에 모아요(25 문서 6장 B11 · D10-B11).
 * 만드는 길(무엇을 보여 주나)은 가짜 문과 같은 함수(lib/data/widgetView.ts) — 여기는 "어디서 읽나"만이에요.
 *
 * list_widgets는 위젯 표 때문에 서버 그대로 읽어요(tests/access/serverReads.ts). 그래서 여기서는 읽기 규칙이 안 걸려요 —
 * 대신 **DB의 읽기 규칙과 같은 함수**로 줄을 골라요(한 거래에서 두 모습을 오가지 않아요 — D10-B1 ⑬):
 *   글 = app.can_read_post(지금 보는 사람 · 통과표까지) · 파일 = 0005 read_files와 같은 조건(디데이 사진은 can("dday.view")) ·
 *   게시판 = can("board.view") · 디데이 = can("dday.view")일 때만 읽음.
 * 위젯마다 DB를 오가지 않게 물음은 많아야 여덟 번(게시판 · 앨범 글 · 투두 글 · 파일 · 앨범 그림 · 디데이 · 배너 목록 · 내 배너)이고 필요할 때만.
 * 정답지 G3-widget · G4-widget · G6 · H1 ~ H5가 두 문(서버 · 가짜)이 같은 답인지 봐요.
 */

type Raw = Record<string, unknown>;
const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v));

export async function serverLook(tx: Tx, v: Viewer, widgets: readonly Pick<WidgetRow, "kind" | "cfg">[], ddayVisible: boolean, now: Date): Promise<ViewLook> {
  const needs = widgets.map(viewNeeds);
  const refs = needs.flatMap((n) => n.refs);
  const kinds = new Set(needs.flatMap((n) => n.boards));

  // ① 게시판(앨범 · 투두 — 메뉴 차례 · 누구에게나 같은 목록. 볼 수 있는지는 can()으로)
  const boards: ViewBoard[] = [];
  const targets = new Map<string, BoardTarget>();
  if (kinds.size) {
    // 권한에 쓰는 칸만(꾸밈 · 아이콘 같은 큰 칸은 안 받아요 — 24 문서 R2)
    const rows = (await tx`
      select id, name, kind, ord, view, write, comments, show_pw, show_member, todo_mode, list_theme from app.boards
      where t = 'board' and kind = any(${[...kinds]}) and deleted_at is null order by ord, id`) as unknown as Raw[];
    for (const r of rows) {
      targets.set(r.id as string, {
        id: r.id as string,
        kind: r.kind as BoardTarget["kind"],
        view: r.view as BoardTarget["view"],
        write: r.write as BoardTarget["write"],
        comments: r.comments as BoardTarget["comments"],
        show_pw: r.show_pw as BoardTarget["show_pw"],
        show_member: r.show_member as BoardTarget["show_member"],
        deleted: false,
      });
      boards.push({ id: r.id as string, name: r.name as string, kind: r.kind as string, ord: Number(r.ord), todo_mode: (r.todo_mode as string | null) ?? null, list_theme: (r.list_theme as string | null) ?? null });
    }
  }
  const visibleBoards = boards.filter((b) => isOk(can(v, "board.view", targets.get(b.id)!)));

  // ② 읽을 수 있고 사진이 있는 앨범 글(볼 수 있는 앨범 게시판만)
  const albumByBoard = new Map<string, ViewAlbumPost[]>();
  const albumIds = visibleBoards.filter((b) => b.kind === "album").map((b) => b.id);
  if (albumIds.length) {
    const rows = (await tx`
      select p.id, p.board_id, p.title, p.tags, p.created_at from app.posts p
      where p.board_id = any(${albumIds}) and p.kind = 'album' and p.deleted_at is null and app.can_read_post(p.id)
        and exists (select 1 from app.files f where f.id = p.data -> 'img' ->> 'file' and f.state = 'post' and f.post_id = p.id)`) as unknown as Raw[];
    for (const r of rows) {
      const p: ViewAlbumPost = { id: r.id as string, board_id: r.board_id as string, title: r.title as string, tags: (r.tags as string[]) ?? [], created_at: iso(r.created_at) };
      albumByBoard.set(p.board_id, [...(albumByBoard.get(p.board_id) ?? []), p]);
    }
  }

  // ③ 읽을 수 있는 투두 / 위시(볼 수 있는 투두 게시판만) — 수는 DB가 세고, 남은 항목은 새것부터 TODO_WIDGET.max개만 받아요(24 문서 R2)
  const todoByBoard = new Map<string, ViewTodo>();
  const todoIds = visibleBoards.filter((b) => b.kind === "todo").map((b) => b.id);
  if (todoIds.length) {
    const counts = (await tx`
      select board_id, count(*) filter (where data -> 'done' = 'true'::jsonb)::int as done, count(*) filter (where data -> 'done' is distinct from 'true'::jsonb)::int as open
      from app.posts where board_id = any(${todoIds}) and kind = 'todo' and deleted_at is null and app.can_read_post(id)
      group by board_id`) as unknown as Raw[];
    for (const c of counts) todoByBoard.set(c.board_id as string, { open: Number(c.open), done: Number(c.done), items: [] });
    for (const id of todoIds.filter((x) => (todoByBoard.get(x)?.open ?? 0) > 0)) {
      const rows = (await tx`
        select id, title, tags, created_at, data -> 'links' as links from app.posts
        where board_id = ${id} and kind = 'todo' and deleted_at is null and data -> 'done' is distinct from 'true'::jsonb and app.can_read_post(id)
        order by created_at desc, id limit ${TODO_WIDGET.max}`) as unknown as Raw[];
      const items: ViewTodoPost[] = rows.map((r) => ({ id: r.id as string, title: r.title as string, tags: (r.tags as string[]) ?? [], created_at: iso(r.created_at), link: readTodo({ links: r.links }).links.length > 0 }));
      todoByBoard.set(id, { ...todoByBoard.get(id)!, items });
    }
  }

  // ④ 위젯 그림 — 직접 올린 파일(0005 read_files와 같은 조건) · 앨범 글이 가리키는 그 글의 사진
  const ok = new Set<string>();
  const albumRefs = new Map<string, ViewAlbumPost>();
  const fileIds = [...new Set(refs.flatMap((r) => ("file" in r ? [r.file] : [])))];
  if (fileIds.length) {
    const rows = (await tx`
      select f.id from app.files f
      where f.id = any(${fileIds}) and (
        (f.state = 'post' and app.can_read_post(f.post_id))
        or (f.state in ('temp', 'draft') and f.owner_id = app.viewer_id() and app.my_role() in ('member', 'co', 'owner'))
        or f.state = 'decor'
        or (f.state = 'dday' and ${ddayVisible})
        or (f.state = 'face' and app.board_write_ok(f.board_id)))`) as unknown as Raw[];
    for (const r of rows) ok.add(refKey({ file: r.id as string }));
  }
  const postIds = [...new Set(refs.flatMap((r) => ("album_post" in r ? [r.album_post] : [])))];
  if (postIds.length) {
    const rows = (await tx`
      select p.id, p.board_id, p.title, p.tags, p.created_at from app.posts p
      where p.id = any(${postIds}) and p.kind = 'album' and p.deleted_at is null and app.can_read_post(p.id)
        and exists (select 1 from app.files f where f.id = p.data -> 'img' ->> 'file' and f.state = 'post' and f.post_id = p.id)`) as unknown as Raw[];
    for (const r of rows) {
      const p: ViewAlbumPost = { id: r.id as string, board_id: r.board_id as string, title: r.title as string, tags: (r.tags as string[]) ?? [], created_at: iso(r.created_at) };
      albumRefs.set(p.id, p);
      ok.add(refKey({ album_post: p.id }));
    }
  }

  // ⑤ 디데이(볼 수 있을 때만 읽어요)
  const ddays = ddayVisible && needs.some((n) => n.ddays) ? await readDdays(tx) : ddayVisible ? [] : null;

  // ⑥ 배너창(B12) — 배너 목록 · 내 배너는 누구나 읽는 기록이라 거를 것이 없어요(그림은 꾸밈 그림만 받아요). 배너창이 있을 때만 읽어요
  const links = widgets.some((w) => w.kind === "links") ? { links: await readBanners(tx), my_banner: await readMyBannerRow(tx) } : null;

  const all = new Map<string, ViewAlbumPost>([...albumRefs, ...[...albumByBoard.values()].flat().map((p) => [p.id, p] as const)]);
  return {
    today: todayKey(now),
    readable: (ref: ImageRef) => ok.has(refKey(ref)),
    albumPost: (id) => all.get(id) ?? null,
    ddays,
    boards: (kind) => boards.filter((b) => b.kind === kind),
    boardVisible: (b) => visibleBoards.some((x) => x.id === b.id),
    albumPosts: (id) => albumByBoard.get(id) ?? [],
    todo: (id) => todoByBoard.get(id) ?? { open: 0, done: 0, items: [] },
    canAddTodo: (b) => isOk(can(v, "todo.item", targets.get(b.id)!)),
    ...(links ? { links: () => structuredClone(links) } : {}),
  };
}
