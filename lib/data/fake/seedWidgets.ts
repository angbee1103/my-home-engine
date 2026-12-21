/**
 * 위젯 · 컬러 세트의 처음 모습(F16) — 이름은 지어낸 것 · 자리는 시안 8-27의 예시 배치를 바탕화면 폴더 줄 오른쪽으로 옮긴 것.
 * (store.ts가 이 파일을 부르니 여기서는 store를 부르지 않아요 — 서로 부르는 고리가 생기지 않게)
 */

import { SEED_COLOR_SETS, type WidgetColors } from "@/lib/widgets/colors";
import type { ColorSetRow, DdayRow, FileRow, LinkBannerRow, PlacedStickerRow, StickerRow, WidgetRow } from "../types";
import { MY_BANNER_0, NOTICE_0, type MyBanner } from "@/lib/widgets/f18bCfg";
import { CALENDAR_0 } from "@/lib/widgets/calendarCfg";
import { addMonths } from "@/lib/widgets/calendarMath";
import { todayKey } from "@/lib/widgets/ddayMath";

type Seed = Pick<WidgetRow, "kind" | "layout" | "name" | "out" | "x" | "y" | "w" | "on_mobile"> & { colors?: WidgetColors };

/** 테마마다의 예시 위젯(시안 8-27의 예시 배치를 바탕화면 폴더 줄 오른쪽으로 옮긴 것 · 이름은 지어낸 것) */
export function seedWidgets(themes: { paper: string; night: string; spring: string }, now = new Date().toISOString()): WidgetRow[] {
  const night = { line: "#e8e4da", bar: "#2c2c31", bg: "#1f1f22", tx: "#efece4", ac: "#e0a458" };
  const plan: Record<string, Seed[]> = {
    [themes.paper]: [
      { kind: "banner", layout: "web", name: "배너", out: true, x: 150, y: 24, w: 280, on_mobile: true },
      { kind: "bgm", layout: "card", name: "브금", out: true, x: 460, y: 24, w: 250, on_mobile: true },
      { kind: "calendar", layout: "dots", name: "캘린더", out: true, x: 740, y: 24, w: 280, on_mobile: true },
      { kind: "dday", layout: "row", name: "디데이", out: true, x: 150, y: 400, w: 560, on_mobile: true },
      { kind: "todo", layout: "", name: "할 일", out: true, x: 740, y: 400, w: 260, on_mobile: false },
      { kind: "popup", layout: "error", name: "꾸밈 창", out: true, x: 1050, y: 60, w: 270, on_mobile: false, colors: night },
      { kind: "quote", layout: "", name: "대사", out: true, x: 1080, y: 330, w: 130, on_mobile: false },
      { kind: "gallery", layout: "grid", name: "미니갤러리", out: false, x: 0, y: 0, w: 300, on_mobile: true },
      { kind: "stickers", layout: "sheet", name: "스티커", out: false, x: 0, y: 0, w: 260, on_mobile: false },
    ],
    [themes.night]: [
      { kind: "gallery", layout: "grid", name: "밤 갤러리", out: true, x: 150, y: 24, w: 300, on_mobile: true },
      { kind: "dday", layout: "poster", name: "300일", out: true, x: 480, y: 24, w: 240, on_mobile: true },
      { kind: "bgm", layout: "turn", name: "겨울 플리", out: true, x: 480, y: 450, w: 240, on_mobile: true },
      { kind: "notice", layout: "text", name: "공지", out: false, x: 0, y: 0, w: 280, on_mobile: true },
    ],
    [themes.spring]: [
      { kind: "theme", layout: "card", name: "테마", out: true, x: 150, y: 24, w: 260, on_mobile: true },
      { kind: "links", layout: "list", name: "배너창", out: true, x: 440, y: 24, w: 280, on_mobile: true },
      // F18 ②: 흐르는 공지 — 메뉴줄 아래 띠 · 바탕화면에 붙인 테이프
      { kind: "notice", layout: "bar", name: "알림 띠", out: true, x: 0, y: 0, w: 420, on_mobile: true },
      { kind: "notice", layout: "tape", name: "테이프 공지", out: true, x: 760, y: 60, w: 420, on_mobile: false },
      // F19: 스티커 보관함(칸칸 보관함) — 끌어서 바탕화면에 붙여 봐요
      { kind: "stickers", layout: "tin", name: "스티커 보관함", out: true, x: 760, y: 220, w: 260, on_mobile: false },
    ],
  };
  const rows: WidgetRow[] = [];
  for (const [theme, list] of Object.entries(plan)) {
    list.forEach((s, i) => {
      rows.push({
        id: `w-${theme.replace(/^t-/, "")}-${i + 1}`,
        theme_id: theme,
        kind: s.kind,
        layout: s.layout,
        name: s.name,
        out: s.out,
        x: s.x,
        y: s.y,
        w: s.w,
        z: i + 1,
        color_mode: s.colors ? "custom" : "follow",
        colors: s.colors ?? null,
        on_mobile: s.on_mobile,
        mobile_ord: i + 1,
        cfg: {},
        cfg_v: 1,
        created_at: now,
        deleted_at: null,
        deleted_by: null,
      });
    });
  }
  return rows;
}

/** 컬러 세트 셋(시안의 예시 이름 · 색) */
export function seedColorSets(): ColorSetRow[] {
  return SEED_COLOR_SETS.map((s, i) => ({ id: `cs-seed-${i + 1}`, name: s.name, colors: { ...s.colors }, ord: i + 1 }));
}

/* ── 위젯 안의 내용(F17) ─────────────────────────────── */

/**
 * 배너 · 미니갤러리 · D-day 예시 내용 — 사진은 코드로 그린 무늬(이름표 = 지어낸 글), 디데이 이름도 지어낸 것.
 * - 배너(종이): 위젯에 직접 올린 무늬 둘 + 멤버만 보는 앨범 사진 하나 + 남의 비공개 앨범 사진 하나(손님 · 다른 멤버에게는 빠지는지 보려고)
 * - 미니갤러리(밤 산책): 골라 넣기 — 직접 올린 무늬 셋 / (종이 · 넣어 둠): 앨범 게시판 통째로(게시판을 안 고름 = 첫 앨범 게시판)
 * - D-day(종이 · 밤 산책): 디데이 넷(앞의 하나는 원래 있던 표식 낱말 디데이) · 첫 디데이에 디데이 사진(비공개 통)
 * owner = 올린 사람(주인) · albumPosts = 쓸 앨범 글 번호(멤버만 보는 것 · 남의 비공개)
 */
export function seedWidgetContent(
  widgets: WidgetRow[],
  owner: string,
  albumPosts: { member: string | null; privateOther: string | null },
  now = new Date().toISOString(),
): { widgets: WidgetRow[]; files: FileRow[]; ddays: DdayRow[] } {
  const files: FileRow[] = [];
  const file = (id: string, widget: string, state: "decor" | "dday", label: string, hue: number): string => {
    files.push({ id, owner_id: owner, state, post_id: null, draft_id: null, widget_id: widget, type: "image/png", bytes: 1200 * 800, w: 1200, h: 800, name: `${label}.png`, pattern: { label, hue }, created_at: now });
    return id;
  };
  const out = widgets.map((w) => ({ ...w, cfg: { ...w.cfg } }));
  const find = (theme: string, kind: string) => out.find((w) => w.theme_id === theme && w.kind === kind);
  const paperBanner = find("t-paper", "banner");
  if (paperBanner) {
    const slides: Record<string, unknown>[] = [
      { img: { file: file("f-w-banner-1", paperBanner.id, "decor", "여름 단체 그림", 200) }, cap: "이번 달 새 그림", link: "", fit: "cover", zoom: 100, x: 50, y: 40 },
      { img: { file: file("f-w-banner-2", paperBanner.id, "decor", "공지 배너", 30) }, cap: "공지 배너", link: "/b/b-diary", fit: "cover", zoom: 100, x: 50, y: 50 },
    ];
    if (albumPosts.member) slides.push({ img: { album_post: albumPosts.member }, cap: "앨범에서 고른 사진", link: "", fit: "cover", zoom: 100, x: 50, y: 50 });
    if (albumPosts.privateOther) slides.push({ img: { album_post: albumPosts.privateOther }, cap: "", link: "", fit: "contain", zoom: 100, x: 50, y: 50 });
    paperBanner.cfg = { slides, auto: 5, trans: "slide" };
  }
  const nightGallery = find("t-night", "gallery");
  if (nightGallery) {
    nightGallery.cfg = {
      src: "mine",
      board: null,
      tag: "",
      ord: "new",
      num: 12,
      mine: ["밤 하늘", "가로등", "골목 끝"].map((label, i) => ({ img: { file: file(`f-w-gallery-${i + 1}`, nightGallery.id, "decor", label, 220 + i * 30) }, cap: label })),
      cap_mode: "split",
      cap_icon: "person",
      tap: "big",
      tx: {},
    };
  }
  // F17 ② 확인: 캘린더 "달마다 직접 넣기"의 예시 — 이달 · 다음 달 사진(꾸밈 그림 무늬). 처음 가져오는 법은 "앨범에서 달마다" 그대로예요
  const paperCal = find("t-paper", "calendar");
  if (paperCal && !Object.keys(paperCal.cfg).length) {
    const ym = todayKey().slice(0, 7);
    paperCal.cfg = { ...CALENDAR_0, months: { [ym]: { file: file("f-w-cal-1", paperCal.id, "decor", "이달 사진", 160) }, [addMonths(ym, 1)]: { file: file("f-w-cal-2", paperCal.id, "decor", "다음 달 사진", 280) } } };
  }
  const ddays: DdayRow[] = [
    { id: "d-2", name: "커뮤 시작", since: "2026-08-21", line: "여름 단체 사진", ord: 2 },
    { id: "d-3", name: "사진 없는 디데이", since: "2024-11-02", line: "사진을 빼면 글이 위로 올라가요", ord: 3 },
    { id: "d-4", name: "다가오는 날", since: "2027-01-01", line: "아직 오지 않은 날은 D-로 세요", ord: 4 },
  ];
  const paperDday = find("t-paper", "dday");
  // F17: 배너 안이 생겨 키가 커졌어요 — 처음 자리(F16)에 그대로 있으면 배너 밑으로 내려요(직접 옮긴 자리는 그대로)
  for (const w of out) {
    if (w.theme_id === "t-paper" && (w.kind === "dday" || w.kind === "todo") && (w.y === 290 || w.y === 360)) w.y = 400;
    // F17 ②: 캘린더 안이 생겨 키가 커졌어요(그날 보기를 열면 더) — 캘린더 밑의 할 일 위젯(처음 자리 그대로)은 오른쪽 아래로 비켜요
    if (w.theme_id === "t-paper" && w.kind === "todo" && w.x === 740 && (w.y === 290 || w.y === 360 || w.y === 400)) Object.assign(w, { x: 1050, y: 560 });
    if (w.theme_id === "t-night" && w.kind === "bgm" && w.y === 260) w.y = 450;
  }
  if (paperDday) {
    paperDday.cfg = {
      show: null,
      photo: {
        "d-1": { on: true, img: { file: file("f-w-dday-1", paperDday.id, "dday", "디데이 사진", 330) }, fit: "cover", zoom: 100, x: 50, y: 40, rule: true },
        "d-2": { on: true, img: null, fit: "contain", zoom: 100, x: 50, y: 50, rule: true },
      },
      from1: true,
      fmt: "dplus",
      ann: "both",
      tx: {},
    };
  }
  return { widgets: out, files, ddays };
}

/* ── 흐르는 공지 · 배너창(F18 ②) ─────────────────────── */

/**
 * 공지 문구 · 배너 목록 · 내 배너의 예시 — 이름 · 주소는 지어낸 것(.example 주소) · 그림은 코드로 그린 무늬.
 * - 밤 산책(넣어 둠)의 글씨만 공지 · 봄 나들이의 상단 띠 · 테이프 공지에 공지 문구(봄 나들이 띠의 둘째 공지는 홈 안 주소로 가는 링크)
 * - 배너 다섯(그림 둘 · 글자 셋 — 하나는 주소 없음) · 내 배너(그림 하나 · 200×40 · 이름은 비워서 홈 이름)
 * 위젯 cfg는 비어 있을 때만 채워요(직접 쓴 공지는 그대로).
 */
export function seedNoticeLinks(widgets: WidgetRow[], owner: string, now = new Date().toISOString()): { widgets: WidgetRow[]; files: FileRow[]; banners: LinkBannerRow[]; my: MyBanner } {
  const files: FileRow[] = [];
  const file = (id: string, banner: string, label: string, hue: number, w: number, h: number): string => {
    files.push({ id, owner_id: owner, state: "decor", post_id: null, draft_id: null, link_banner_id: banner, type: "image/png", bytes: w * h * 4, w, h, name: `${label}.png`, pattern: { label, hue }, created_at: now });
    return id;
  };
  const msgs: Record<string, { t: string; link: string }[]> = {
    "t-night": [
      { t: "밤 산책 테마에 어서 와요", link: "" },
      { t: "겨울 플리를 새로 넣었어요", link: "" },
    ],
    "t-spring": [
      { t: "봄 나들이 테마에 어서 와요", link: "" },
      { t: "새 일기 올렸어요 · 보러 가기", link: "/b/b-diary" },
      { t: "이번 주 세션은 토요일 밤", link: "" },
    ],
  };
  const out = widgets.map((w) => {
    if (w.kind !== "notice" || Object.keys(w.cfg).length || !msgs[w.theme_id]) return w;
    return { ...w, cfg: { ...NOTICE_0, msgs: msgs[w.theme_id]!.map((m) => ({ ...m })) } };
  });
  const B = (id: string, name: string, url: string, bc: string, ord: number, pic?: [string, number, number, number]): LinkBannerRow => ({
    id,
    img: pic ? { file: file(`f-lb-${id}`, id, pic[0], pic[1], pic[2], pic[3]) } : null,
    name,
    url,
    bc,
    ord,
    created_at: now,
  });
  const banners: LinkBannerRow[] = [
    B("lb-1", "숲속 작업실", "https://forest-studio.example", "#2f3a4a", 1, ["숲속 작업실 배너", 140, 400, 80]),
    B("lb-2", "달빛 기록장", "https://moonlog.example/home", "#4a3a2f", 2, ["달빛 기록장 배너", 40, 400, 80]),
    B("lb-3", "구름 아카이브", "https://cloud-archive.example", "#3d5a99", 3),
    B("lb-4", "자캐 정리장", "https://oc-note.example", "#5b7f5f", 4),
    B("lb-5", "새 배너", "", "#888888", 5),
  ];
  const my: MyBanner = { ...MY_BANNER_0, img: { file: file("f-lb-my", "my", "내 배너", 10, 400, 80) } };
  return { widgets: out, files, banners, my };
}

/* ── 대사 이미지 · 스티커 · 꾸밈 창(F19) ─────────────── */

/**
 * 대사 이미지 · 스티커 보관함 · 붙인 스티커 · 꾸밈 창의 예시 — 그림은 코드로 그린 투명 모양(별 · 하트 · 동글이 · 구름 — 사람 그림 아님) · 대사는 지어낸 것.
 * - 스티커 보관함(테마마다): 종이에 넷(직접 올린 꾸밈 그림) · 봄 나들이에 둘(같은 그림 파일) · 종이 바탕화면에 셋 · 봄 나들이에 둘 붙여 둠
 * - 대사 이미지(종이): 동글이 그림 + 대사 넷 · 꾸밈 창(종이 · 오류창): 옛날 윈도우 · 누르면 연달아 뜨기
 * 위젯 cfg는 비어 있을 때만 채워요(직접 고친 것은 그대로).
 */
export function seedDeco(
  widgets: WidgetRow[],
  owner: string,
  now = new Date().toISOString(),
): { widgets: WidgetRow[]; files: FileRow[]; stickers: StickerRow[]; placed: PlacedStickerRow[] } {
  const files: FileRow[] = [];
  const shapeFile = (id: string, shape: "star" | "heart" | "blob" | "cloud", label: string, hue: number, w: number, h: number, link: { sticker_id?: string; widget_id?: string }): string => {
    files.push({ id, owner_id: owner, state: "decor", post_id: null, draft_id: null, ...link, type: "image/png", bytes: w * h * 4, w, h, name: `${label}.png`, pattern: { label, hue, shape }, created_at: now });
    return id;
  };
  const stk: [string, "star" | "heart" | "blob" | "cloud", string, number, number, number][] = [
    ["stk-1", "star", "별 스티커", 45, 300, 300],
    ["stk-2", "heart", "하트 스티커", 350, 300, 300],
    ["stk-3", "blob", "동글이 스티커", 200, 300, 300],
    ["stk-4", "cloud", "구름 스티커", 210, 360, 240],
  ];
  // 보관함은 테마마다(D10-B12 190): 종이 = 넷 · 봄 나들이 = 둘(종이의 별 · 동글이와 **같은 그림 파일** — 테마를 복사한 것처럼) · 밤 = 비어 있음
  const stickers: StickerRow[] = stk.map(([id, shape, label, hue, w, h], i) => ({
    id,
    theme_id: "t-paper",
    img: { file: shapeFile(`f-${id}`, shape, label, hue, w, h, { sticker_id: id }) },
    name: `내 스티커 ${i + 1}`,
    ord: i + 1,
    created_at: now,
  }));
  stickers.push(
    { id: "stk-sp-1", theme_id: "t-spring", img: { file: "f-stk-3" }, name: "내 스티커 1", ord: 1, created_at: now },
    { id: "stk-sp-2", theme_id: "t-spring", img: { file: "f-stk-1" }, name: "내 스티커 2", ord: 2, created_at: now },
  );
  const P = (id: string, theme: string, sticker: string, x: number, y: number, w: number, rot: number, z: number): PlacedStickerRow => ({ id, theme_id: theme, sticker_id: sticker, x, y, w, rot, flip: false, z, created_at: now });
  const placed: PlacedStickerRow[] = [
    P("ps-paper-1", "t-paper", "stk-1", 420, 330, 70, 8, 1),
    P("ps-paper-2", "t-paper", "stk-2", 900, 500, 64, -9, 2),
    P("ps-paper-3", "t-paper", "stk-4", 640, 360, 120, 4, 3),
    P("ps-spring-1", "t-spring", "stk-sp-1", 700, 180, 90, -6, 1),
    P("ps-spring-2", "t-spring", "stk-sp-2", 1060, 40, 60, 12, 2),
  ];
  const out = widgets.map((w) => {
    if (Object.keys(w.cfg).length) return w;
    if (w.theme_id === "t-paper" && w.kind === "quote") {
      const img = { file: shapeFile("f-w-quote-1", "blob", "대사 캐릭터", 25, 300, 320, { widget_id: w.id }) };
      return { ...w, cfg: { img, flip: false, lines: ["오늘도 왔어?", "밥은 먹고 다니지?", "그림 보러 왔구나", "…뭘 그렇게 봐"], ord: "rand", mo: "bounce", idle: "float", bub: "round", pos: "top", dur: 3, color: "home", cols: { bb: "#ffffff", bt: "#111111", bl: "#111111" } } };
    }
    if (w.theme_id === "t-paper" && w.kind === "popup") return { ...w, cfg: { chrome: "retro", fx: "cascade", max: 7, icon: "x", tx: {} } };
    return w;
  });
  return { widgets: out, files, stickers, placed };
}
