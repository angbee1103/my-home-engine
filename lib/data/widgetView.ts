/**
 * 위젯 안에 보일 것(view)을 만드는 길 하나 — 가짜 문(lib/data/fake/widgetContent.ts)과 서버 문(lib/server/doors/widgets.ts의
 * list_widgets)이 같이 써요(25 문서 7장 1번 "규칙을 두 번 쓰지 않아요" · 25 문서 6장 B11 · D10-B11).
 *
 * 누가 볼 수 있나 / 못 보나 (D3 6장 · 8-3 · D4 5-5 · X1-07 · X1-15 · D8 15장 ② · D7 G3 · G4 · G6)
 * - view는 **보는 사람마다** 만들어요. 그 사람이 못 읽는 것은 처음부터 안 줘요(칸째 빠짐 — 번호도 안 감).
 *   · 배너 · 미니갤러리 · 캘린더 달마다 · 테마 위젯 · 브금 판 · 대사 그림이 앨범 글을 가리키면 그 글을 읽을 수 있는 사람에게만.
 *   · 미니갤러리 "앨범 게시판 통째로" · 캘린더 "앨범 태그에서 달마다"는 그 게시판을 볼 수 있고 그 글을 읽을 수 있을 때만.
 *   · 디데이(이름 · 날짜 · 한 줄 글 · 사진)는 "손님에게 디데이 보이기"를 따라요(못 보면 빈 목록 — 위젯 자체도 안 가요: list_widgets).
 *   · 투두 / 위시 위젯은 고른 게시판을 볼 수 있을 때만(못 보면 null — 항목 · 수 · 이름 0).
 * - 두 문은 "자료를 어디서 읽나"만 달라요: 가짜 = 이 브라우저의 자료 · 서버 = 문이 필요한 줄을 미리 모아 둔 것(ViewLook).
 *   무엇을 미리 모을지는 viewNeeds가 알려 줘요(서버가 위젯마다 DB를 오가지 않게 — 한꺼번에 몇 번만).
 * - 배너창(links)의 view = 배너 목록 · 내 배너(누구나 읽는 기록 — 서버는 B12부터 · ViewLook.links가 없으면 안 줘요).
 */

import { CAL_LIMITS, TODO_WIDGET } from "@/lib/config/limits";
import type { ImageRef } from "@/lib/media/refs";
import { readCalendar } from "@/lib/widgets/calendarCfg";
import { readBanner, readDday, readGallery, DDAY_PHOTO_0, type DdayCfg } from "@/lib/widgets/content";
import { readBgm, readThemeW, readTodoW, type PicCfg } from "@/lib/widgets/f18Cfg";
import type { MyBanner } from "@/lib/widgets/f18bCfg";
import { readQuote } from "@/lib/widgets/f19Cfg";
import type { DdayRow, DdayView, GalleryPhotoView, LinkBannerItem, TodoWidgetView, WidgetRow, WidgetView } from "./types";

/** view를 만드는 데 쓰는 게시판 한 줄(앨범 · 투두 게시판만) */
export type ViewBoard = { id: string; name: string; kind: string; ord: number; todo_mode: string | null; list_theme: string | null };
/** 읽을 수 있고 사진이 있는 앨범 글(그 글의 사진은 { album_post: id }로 가리켜요) */
export type ViewAlbumPost = { id: string; board_id: string; title: string; tags: string[]; created_at: string };
/** 읽을 수 있는 투두 / 위시 항목(남은 것) */
export type ViewTodoPost = { id: string; title: string; tags: string[]; created_at: string; link: boolean };
/**
 * 읽을 수 있는 그 게시판의 투두 / 위시 — 남은 수 · 다 한 수와 남은 항목.
 * 남은 항목은 새것부터 TODO_WIDGET.max개만 있어도 돼요(서버는 그만큼만 읽어요 — 24 문서 R2).
 */
export type ViewTodo = { open: number; done: number; items: readonly ViewTodoPost[] };

/** 보는 사람에 맞춘 자료(문이 만들어 넘겨요) */
export type ViewLook = {
  /** 홈 시간대의 오늘(무작위 차례가 날마다 같게) */
  today: string;
  /** 이 사람이 이 그림을 읽을 수 있나 */
  readable(ref: ImageRef): boolean;
  /** 읽을 수 있는 앨범 글 하나(직접 고른 사진의 설명 · 글로 가기) — 읽을 수 없으면 null */
  albumPost(id: string): ViewAlbumPost | null;
  /** 디데이(차례대로) — 못 보면 null */
  ddays: readonly DdayRow[] | null;
  /** 그 종류의 살아 있는 게시판(메뉴 차례 — 볼 수 있는지와 상관없이 누구에게나 같은 목록) */
  boards(kind: "album" | "todo"): readonly ViewBoard[];
  boardVisible(b: ViewBoard): boolean;
  /** 이 사람이 읽을 수 있고 사진이 있는 그 게시판의 앨범 글 */
  albumPosts(boardId: string): readonly ViewAlbumPost[];
  /** 이 사람이 읽을 수 있는 그 게시판의 투두 / 위시 */
  todo(boardId: string): ViewTodo;
  /** 새 항목 · 체크를 할 수 있나(todo.item) */
  canAddTodo(b: ViewBoard): boolean;
  /** 배너창(B12) — 배너창 위젯이 없으면 문이 안 읽어요(없으면 view를 안 줘요) */
  links?: () => { links: LinkBannerItem[]; my_banner: MyBanner };
};

/** 날마다 같은 차례가 되는 섞기(무작위 순서 — 다시 받을 때마다 바뀌어 깜빡이지 않게) */
export function seeded<T>(list: readonly T[], seed: string): T[] {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    const j = h % (i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** 새 글이 앞(같은 때면 번호 차례) */
const newest = (a: { created_at: string; id: string }, z: { created_at: string; id: string }) =>
  a.created_at < z.created_at ? 1 : a.created_at > z.created_at ? -1 : a.id.localeCompare(z.id);

/** 고른 게시판(비면 그 종류의 첫 게시판 — 누구에게나 같은 것) */
function pickBoard(look: ViewLook, kind: "album" | "todo", chosen: string | null): ViewBoard | null {
  const list = look.boards(kind);
  return (chosen ? list.find((b) => b.id === chosen) : list[0]) ?? null;
}

/* ── 무엇을 미리 모을지(서버가 한꺼번에 읽으려고) ─────── */

export type ViewNeeds = { refs: ImageRef[]; boards: ("album" | "todo")[]; ddays: boolean };

/** 이 위젯의 view가 물을 그림 · 게시판 · 디데이 */
export function viewNeeds(w: Pick<WidgetRow, "kind" | "cfg">): ViewNeeds {
  const out: ViewNeeds = { refs: [], boards: [], ddays: false };
  if (w.kind === "banner") out.refs.push(...readBanner(w.cfg).slides.map((s) => s.img));
  else if (w.kind === "gallery") {
    const c = readGallery(w.cfg);
    if (c.src === "mine") out.refs.push(...c.mine.map((m) => m.img));
    else out.boards.push("album");
  } else if (w.kind === "dday") {
    out.ddays = true;
    out.refs.push(...Object.values(readDday(w.cfg).photo).flatMap((p) => (p.img ? [p.img] : [])));
  } else if (w.kind === "calendar") {
    const c = readCalendar(w.cfg);
    if (c.ps === "mine") out.refs.push(...Object.values(c.months));
    else out.boards.push("album");
  } else if (w.kind === "todo") out.boards.push("todo");
  else if (w.kind === "bgm") {
    const img = readBgm(w.cfg).disc_img;
    if (img) out.refs.push(img);
  } else if (w.kind === "theme") out.refs.push(...Object.values(readThemeW(w.cfg).pics).map((p) => p.img));
  else if (w.kind === "quote") {
    const img = readQuote(w.cfg).img;
    if (img) out.refs.push(img);
  }
  return out;
}

/* ── 위젯마다 ─────────────────────────────────────────── */

function galleryPhotos(look: ViewLook, w: Pick<WidgetRow, "id" | "cfg">): GalleryPhotoView[] {
  const c = readGallery(w.cfg);
  if (c.src === "mine") {
    const out: GalleryPhotoView[] = [];
    for (const m of c.mine) {
      if (!look.readable(m.img)) continue;
      const p = "album_post" in m.img ? look.albumPost(m.img.album_post) : null;
      out.push({ img: m.img, cap: m.cap || (p ? p.title : ""), post: p ? { board_id: p.board_id, id: p.id } : null, look: { fit: m.fit, zoom: m.zoom, x: m.x, y: m.y } });
    }
    return out;
  }
  const b = pickBoard(look, "album", c.board);
  if (!b || !look.boardVisible(b)) return [];
  let posts = [...look.albumPosts(b.id)];
  if (c.tag) posts = posts.filter((p) => p.tags.includes(c.tag));
  posts.sort(newest);
  if (c.ord === "old") posts.reverse();
  if (c.ord === "rand") posts = seeded(posts, `${w.id}:${look.today}`);
  return posts.slice(0, c.num).map((p) => ({ img: { album_post: p.id }, cap: p.title, post: { board_id: b.id, id: p.id } }));
}

function ddayViews(look: ViewLook, c: DdayCfg): DdayView[] {
  const rows = look.ddays ?? [];
  const list = c.show === null ? [...rows] : c.show.map((id) => rows.find((r) => r.id === id)).filter((r): r is DdayRow => !!r);
  return list.map((r) => {
    const p = c.photo[r.id] ?? DDAY_PHOTO_0;
    const img = p.img && look.readable(p.img) ? p.img : null;
    return { id: r.id, name: r.name, since: r.since, line: r.line, photo: { ...p, img } };
  });
}

/**
 * 캘린더의 사진(F17 ② · 포토 캘린더 · 사진 위 달력 — 시안 8-7 "사진" 탭).
 * - 앨범 태그에서 달마다: 고른 앨범 게시판(안 골랐으면 첫 앨범 게시판)에서 그 태그가 붙은 사진 가운데 보는 사람이 읽을 수 있는 것을
 *   최신순으로(CAL_LIMITS.albumScan장까지) — 화면이 달마다 하나씩 돌려 써요. 태그가 비면 그 게시판의 사진 전부.
 * - 달마다 직접: 넣은 사진 가운데 보는 사람이 읽을 수 있는 것만.
 * 사진 칸은 "손님에게 일정 보이기"와 상관없이 보여요(D4 5-5 "포토 캘린더 사진"은 달력 그대로).
 */
function calendarView(look: ViewLook, w: Pick<WidgetRow, "cfg">): WidgetView {
  const c = readCalendar(w.cfg);
  if (c.ps === "mine") {
    const cal_months: Record<string, ImageRef> = {};
    for (const [ym, img] of Object.entries(c.months)) if (look.readable(img)) cal_months[ym] = img;
    return { cal_months };
  }
  const b = pickBoard(look, "album", c.board);
  if (!b || !look.boardVisible(b)) return { cal_photos: [] };
  const posts = look
    .albumPosts(b.id)
    .filter((p) => !c.tag || p.tags.includes(c.tag))
    .sort(newest)
    .slice(0, CAL_LIMITS.albumScan);
  return { cal_photos: posts.map((p) => ({ album_post: p.id })) };
}

/** 투두 / 위시 위젯(F18 ① · D7 G6) — 고른 게시판(비면 홈의 첫 투두 게시판)을 볼 수 있을 때만 */
function todoView(look: ViewLook, w: Pick<WidgetRow, "cfg">): TodoWidgetView | null {
  const b = pickBoard(look, "todo", readTodoW(w.cfg).board);
  if (!b || !look.boardVisible(b)) return null;
  const t = look.todo(b.id);
  const open = [...t.items].sort(newest);
  return {
    board: { id: b.id, name: b.name, mode: b.todo_mode === "wish" ? "wish" : "todo", theme: b.list_theme ?? "note" },
    open: t.open,
    done: t.done,
    items: open.slice(0, TODO_WIDGET.max).map((p) => ({ id: p.id, title: p.title, tags: [...p.tags], link: p.link })),
    can_add: look.canAddTodo(b),
  };
}

/** 위젯 하나의 view(스티커 보관함 · 꾸밈 창 · 공지는 view가 없어요: 붙인 스티커는 placed_sticker_list) */
export function widgetView(look: ViewLook, w: Pick<WidgetRow, "id" | "kind" | "cfg">): WidgetView | undefined {
  if (w.kind === "banner") return { slides: readBanner(w.cfg).slides.filter((s) => look.readable(s.img)) };
  if (w.kind === "gallery") return { photos: galleryPhotos(look, w) };
  if (w.kind === "dday") return { ddays: look.ddays ? ddayViews(look, readDday(w.cfg)) : [] };
  if (w.kind === "calendar") return calendarView(look, w);
  if (w.kind === "todo") return { todo: todoView(look, w) };
  if (w.kind === "bgm") {
    const img = readBgm(w.cfg).disc_img;
    return { disc: img && look.readable(img) ? img : null };
  }
  // 배너창(F18 ②): 배너 목록 · 내 배너는 누구나 읽는 기록(그림은 꾸밈 그림만 받아서 거를 것이 없어요)
  if (w.kind === "links") return look.links ? look.links() : undefined;
  if (w.kind === "theme") {
    const theme_pics: Record<string, PicCfg> = {};
    for (const [id, pic] of Object.entries(readThemeW(w.cfg).pics)) if (look.readable(pic.img)) theme_pics[id] = pic;
    return { theme_pics };
  }
  // 대사 이미지(F19): 그림이 앨범 글이면 그 글을 읽을 수 있는 사람에게만 · 직접 올린 그림은 꾸밈 그림(누구나)
  if (w.kind === "quote") {
    const img = readQuote(w.cfg).img;
    return { quote_img: img && look.readable(img) ? img : null };
  }
  return undefined;
}
