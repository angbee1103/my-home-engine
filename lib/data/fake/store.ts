/**
 * 가짜 자료가 사는 곳 — 그 브라우저 안에만 있어요(23 문서 7장 3번).
 *
 * - 자료 전체는 localStorage 한 칸(LOCAL_KEYS.fakeDb)에 두고, 새로 고쳐도 남아요.
 * - 지금 보는 사람(가짜 로그인)은 LOCAL_KEYS.fakeSession, 비밀번호를 푼 통과표는 sessionStorage에 둬요.
 * - 브라우저 저장소가 막힌 곳(사생활 보호 모드 · 시험)에서는 메모리에만 둬요 — 읽기 · 쓰기는 늘 try/catch로 감싸요.
 * - 서버나 다른 기기로는 아무것도 안 가요.
 */

import { LOCAL_KEYS } from "@/lib/config/keys";
import { POSTPW_OPEN } from "@/lib/config/limits";
import type { FakeDb } from "../types";
import { MEMO_BG_OLD } from "@/lib/config/swatches";
import { readCursor, readScreenFx } from "@/lib/effects/config";
import { seedCursor, seedScreenFx } from "./seedEffects";
import { BOARDS, buildSeed, day, extraMembers, FAKE_BACKUP_KEY, FAKE_DB_VERSION, seedBackupBits, FAKE_LOGIN_PASSWORD, PEOPLE, JOIN_FIELDS_0, linkAlbumImages, seedNotifyBits, makeBoard, postingPer, REJECTED, seedAlbumGroup, seedCovers, seedFiles, seedInvites, seedLinks, seedSecrets, seedThemes, THEMES } from "./seed";
import { convertMemoTodo, f9Boards, seedMemoTodo } from "./seedMemoTodo";
import { seedCards } from "./seedCards";
import { readPair } from "../pair";
import { SEED_PAIR, seedPairs, withFrames, withFrames2 } from "./seedPairs";
import { seedLogs } from "./seedLogs";
import { seedSessions } from "./seedSessions";
import { clearBlobs } from "./blobs";
import { seedColorSets, seedDeco, seedNoticeLinks, seedWidgetContent, seedWidgets } from "./seedWidgets";
import { CAL_COLORS_0, seedCalendar } from "./seedCalendar";
import { upgradeTo31 } from "./upgrade31";

type Area = "local" | "session";

const memory = new Map<string, string>();

function storage(area: Area): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return area === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

export function readRaw(area: Area, key: string): string | null {
  try {
    const value = storage(area)?.getItem(key) ?? null;
    if (value !== null) return value;
  } catch {
    /* 저장소가 막혀 있으면 메모리로 */
  }
  return memory.get(`${area}:${key}`) ?? null;
}

export function writeRaw(area: Area, key: string, value: string | null): void {
  try {
    const s = storage(area);
    if (s) {
      if (value === null) s.removeItem(key);
      else s.setItem(key, value);
      return;
    }
  } catch {
    /* 꽉 찼거나 막혔으면 메모리로 — 저장소에 남은 옛 값은 지워요(읽을 때 옛 값이 먼저 나와 방금 쓴 것이 사라지지 않게) */
    try {
      storage(area)?.removeItem(key);
    } catch {
      /* 막혀 있으면 그대로 */
    }
  }
  if (value === null) memory.delete(`${area}:${key}`);
  else memory.set(`${area}:${key}`, value);
}

/* ── 자료 전체 ──────────────────────────────────────────── */

let db: FakeDb | null = null;
/** 마지막으로 읽거나 쓴 저장 글 — 다른 탭이 자료를 바꿨으면 다시 읽으려고 */
let lastRaw: string | null = null;

/**
 * 옛 모양의 가짜 자료를 새 모양으로(덧붙이기만 — CLAUDE.md 9장과 같은 생각).
 * 직접 미리보기에서 써 둔 글이 묶음이 바뀔 때마다 사라지지 않게 해요. 모르는 모양이면 null(처음 모습으로).
 */
function upgrade(d: FakeDb | null): FakeDb | null {
  if (!d || typeof d !== "object" || typeof d.v !== "number") return null;
  let x = d;
  // 1 → 2 (F3): 쓰던 글 표가 생김
  if (x.v === 1) x = { ...x, v: 2, drafts: [] };
  // 2 → 3 (F4): 사진 파일 표가 생김 · 처음 모습의 앨범 글에 무늬 사진을 붙임(직접 쓴 글은 그대로)
  if (x.v === 2) {
    const posts = x.posts.map((p) => ({ ...p }));
    const files = seedFiles(posts.filter((p) => p.id.startsWith("p-사진-") || p.id.startsWith("p-album-")));
    linkAlbumImages(posts, files);
    x = { ...x, v: 3, posts, files };
  }
  // 3 → 4 (F5): 테마 세 벌 · 대표 테마 · 꾸밈 그림(바탕 사진)이 생김
  if (x.v === 3) {
    const look = seedThemes();
    x = { ...x, v: 4, home_public: { ...x.home_public, main_theme: THEMES.paper }, themes: look.themes, files: [...x.files, ...look.decor] };
  }
  // 4 → 5 (F6): 계정 비밀번호 · 초대 코드 · 다시 정하기 코드 · 가입 화면의 칸 · 설치한 때 · 거절된 사람 하나
  if (x.v === 4) {
    const members = x.members.some((m) => m.id === REJECTED)
      ? x.members
      : [...x.members, { id: REJECTED, login_id: "pebble", nickname: "조약돌", role: "rejected" as const, applied_at: new Date().toISOString(), approved_at: null }];
    x = {
      ...x,
      v: 5,
      members,
      home_public: { ...JOIN_FIELDS_0, ...x.home_public },
      home_private: { ...x.home_private, installed_at: x.home_private.installed_at ?? new Date().toISOString() },
      member_secrets: seedSecrets(members),
      invite_codes: seedInvites(),
      reset_codes: [],
    };
  }
  // 5 → 6 (F7): 게시판 목록 모양 · 연관 포스트 표 · 처음 모습의 대표 이미지(직접 쓴 글 · 바꾼 게시판 값은 그대로)
  if (x.v === 5) {
    const boards = x.boards.map((b) => {
      if (b.list_theme !== undefined) return b;
      const theme = b.kind === "posting" && b.t === "board" ? (b.id === BOARDS.hidden ? "thumb" : "list") : null;
      const per = b.kind === "posting" && b.id === BOARDS.hidden ? postingPer(theme) : null;
      return { ...b, list_theme: theme, ...(per ? { per_pc: per.pc, per_mob: per.mobile } : {}) };
    });
    const posts = x.posts.map((p) => ({ ...p }));
    const covers = x.files.some((f) => f.id.startsWith("f-cover-")) ? [] : seedCovers(posts);
    x = { ...x, v: 6, boards, posts, files: [...x.files, ...covers], post_links: seedLinks(posts) };
  }
  // 6 → 7 (F8): 앨범 묶음 하나(사진 세 장 · 직접 쓴 글은 그대로)
  if (x.v === 6) {
    const group = seedAlbumGroup();
    const has = x.posts.some((p) => p.id === group.posts[0]!.id);
    x = { ...x, v: 7, posts: has ? x.posts : [...x.posts, ...group.posts], files: has ? x.files : [...x.files, ...group.files] };
  }
  // 7 → 8 (F9): 메모 낱장 표 · 메모 글의 첫 메모를 낱장으로 · 투두 본문을 서식 글로 · 투두 게시판의 종류와 목록 모양 ·
  // 새 게시판 둘(썰 타래 · 위시)과 그 글(직접 쓴 글 · 바꾼 게시판 값은 그대로)
  if (x.v === 7) {
    const boards = x.boards.map((b) => (b.kind === "todo" && b.todo_mode === undefined ? { ...b, todo_mode: "todo" as const, list_theme: b.list_theme ?? "note" } : b));
    for (const nb of f9Boards(makeBoard)) if (!boards.some((b) => b.id === nb.id)) boards.push(nb);
    const f9 = seedMemoTodo(BOARDS.todo);
    const posts = [...x.posts, ...f9.posts.filter((p) => !x.posts.some((q) => q.id === p.id))];
    const converted = convertMemoTodo(posts, f9.entries.filter((e) => !x.posts.some((q) => q.id === e.post_id)));
    x = { ...x, v: 8, boards, posts: converted.posts, memo_entries: converted.entries };
  }
  // 8 → 9 (F9 고침): 메모 바탕 견본을 한 단계 진하게 — 낱장 · 쓰던 새 메모의 옛 바탕 값을 새 값으로(글은 그대로)
  if (x.v === 8) {
    const mapBg = (bg: string | null) => (bg && MEMO_BG_OLD[bg]) || bg;
    const memo_entries = x.memo_entries.map((e) => (e.bg && MEMO_BG_OLD[e.bg] ? { ...e, bg: mapBg(e.bg) } : e));
    const drafts = x.drafts.map((d) => (d.data.memo?.bg && MEMO_BG_OLD[d.data.memo.bg] ? { ...d, data: { ...d.data, memo: { ...d.data.memo, bg: mapBg(d.data.memo.bg) } } } : d));
    x = { ...x, v: 9, memo_entries, drafts };
  }
  // 9 → 10 (F10): 프로필 — 카드 모양 · 전신 그림(무늬) · 카드 넷 더 · 다른 버전 · 로그 연결 · 카드 게시판의 카드 비율(직접 쓴 글 · 바꾼 값은 그대로)
  if (x.v === 9) {
    const boards = x.boards.map((b) => (b.kind === "card" && b.t === "board" && !b.list_theme ? { ...b, list_theme: "3x5" } : b));
    const posts = x.posts.map((p) => ({ ...p }));
    const seededOnly = posts.filter((p) => p.kind === "card" && p.id.startsWith("p-카드-")); // 처음 모습의 카드만 바꿔요
    const cards = seedCards(seededOnly, x.files, posts);
    const add = cards.posts.filter((p) => !posts.some((q) => q.id === p.id));
    const links = cards.links.filter((l) => [...posts, ...add].some((p) => p.id === l.b) && !x.post_links.some((m) => m.a === l.a && m.b === l.b && m.kind === l.kind));
    x = { ...x, v: 10, boards, posts: [...posts, ...add], files: [...x.files, ...cards.files], post_links: [...x.post_links, ...links] };
  }
  // 10 → 11 (F11): 페어 — 페어 모양 · 목록 카드 그림(무늬) · 페어 셋 더 · 페어 게시판의 목록 모양(직접 쓴 글 · 바꾼 값은 그대로)
  if (x.v === 10) {
    const boards = x.boards.map((b) => (b.kind === "pair" && b.t === "board" && !b.list_theme ? { ...b, list_theme: "receipt" } : b));
    const posts = x.posts.map((p) => ({ ...p }));
    const seededOnly = posts.filter((p) => p.kind === "pair" && p.id.startsWith("p-페어-")); // 처음 모습의 페어만 바꿔요
    const pairs = seedPairs(seededOnly, x.files);
    const add = pairs.posts.filter((p) => !posts.some((q) => q.id === p.id));
    x = { ...x, v: 11, boards, posts: [...posts, ...add], files: [...x.files, ...pairs.files] };
  }
  // 11 → 12 (F12): 처음 모습의 페어에 메인 그림 · 틀에만 있는 칸 예시(직접 쓴 페어 · 그림이나 틀 칸을 넣은 페어는 그대로)
  if (x.v === 11) {
    const seeded = new Set<string>(SEED_PAIR.extras);
    const posts = x.posts.map((p) => {
      if (p.kind !== "pair" || !(p.id.startsWith("p-페어-") || seeded.has(p.id))) return p;
      const d = readPair(p.data);
      const cover = d.card.cover_img?.img;
      const m = cover && "file" in cover ? cover.file.match(/^f-pair-(\d+)$/) : null;
      return m ? { ...p, data: withFrames(d, Number(m[1]) - 1) } : p;
    });
    x = { ...x, v: 12, posts };
  }
  // 12 → 13 (F12 ②): 처음 모습의 페어에 게임 스토어풍 · RPG 정보창 · 메신저 대화형의 예시 칸(세 틀 칸이 하나라도 있으면 그대로)
  if (x.v === 12) {
    const seeded = new Set<string>(SEED_PAIR.extras);
    const posts = x.posts.map((p) => {
      if (p.kind !== "pair" || !(p.id.startsWith("p-페어-") || seeded.has(p.id))) return p;
      const d = readPair(p.data);
      const cover = d.card.cover_img?.img;
      const m = cover && "file" in cover ? cover.file.match(/^f-pair-(\d+)$/) : null;
      return m ? { ...p, data: withFrames2(d, Number(m[1]) - 1) } : p;
    });
    x = { ...x, v: 13, posts };
  }
  // 13 → 14 (F13): TRPG 세션 — 세션 모양 · 세션카드 그림(무늬) · 세션 아홉 더 · 세션 게시판의 보기 방식(직접 쓴 글 · 바꾼 값은 그대로)
  if (x.v === 13) {
    const boards = x.boards.map((b) => (b.kind === "session" && b.t === "board" && !b.list_theme ? { ...b, list_theme: "grid" } : b));
    const posts = x.posts.map((p) => ({ ...p }));
    const seededOnly = posts.filter((p) => p.kind === "session" && p.id.startsWith("p-세션-")); // 처음 모습의 세션만 바꿔요
    const sessions = seedSessions(seededOnly, x.files);
    const add = sessions.posts.filter((p) => !posts.some((q) => q.id === p.id));
    x = { ...x, v: 14, boards, posts: [...posts, ...add], files: [...x.files, ...sessions.files] };
  }
  // 14 → 15 (F14): TRPG 백업 로그 — 로그 줄 · 화자 표 · 처음 모습의 세션에 로그(직접 쓴 세션 · 로그는 그대로)
  if (x.v === 14) {
    const posts = x.posts.map((p) => ({ ...p }));
    const logs = seedLogs(posts, x.log_speakers ?? []);
    x = { ...x, v: 15, posts, log_lines: [...(x.log_lines ?? []), ...logs.lines], log_speakers: [...(x.log_speakers ?? []), ...logs.speakers], files: [...x.files, ...logs.files] };
  }
  // 15 → 16 (F14 고침): 기억한 로그 글 모양 표(비어 있음 · 세션 · 로그는 그대로 — 글 모양 칸은 없으면 기본으로 읽어요)
  if (x.v === 15) x = { ...x, v: 16, log_styles: x.log_styles ?? [] };
  // 16 → 17 (F15): 리플레이북 설정 묶음 표(비어 있음 — 본인만 읽고 써요)
  if (x.v === 16) x = { ...x, v: 17, book_presets: x.book_presets ?? [] };
  // 17 → 18 (F15 고침 · 요청 2026-12-04): 글 모양의 gap이 "다섯 걸음(0 ~ 4)"에서 "다른 종류 줄 사이 숫자"로 바뀜 —
  // 옛 걸음 값은 숫자로 잘못 읽히지 않게 기본(null)으로 돌려요(세션의 처음 모습 · 기억한 글 모양 둘 다)
  if (x.v === 17) {
    const noGap = (o: unknown) => (o && typeof o === "object" && "gap" in o ? { ...(o as Record<string, unknown>), gap: null } : o);
    const posts = x.posts.map((p) => {
      const d = p.data as Record<string, unknown> | undefined;
      return d && typeof d === "object" && d.log_view ? { ...p, data: { ...d, log_view: noGap(d.log_view) } } : p;
    }) as typeof x.posts;
    const log_styles = (x.log_styles ?? []).map((r) => ({ ...r, type: noGap(r.type) as typeof r.type }));
    x = { ...x, v: 18, posts, log_styles };
  }
  // 18 → 19 (F16): 위젯 · 지난 배치 · 컬러 세트 표(테마마다 예시 위젯 · 시안의 컬러 세트 셋 — 직접 쓴 글 · 테마는 그대로)
  if (x.v === 18) {
    const themes = x.themes.map((t) => t.id);
    const widgets = (x.widgets ?? []).length ? x.widgets : seedWidgets(THEMES).filter((w) => themes.includes(w.theme_id));
    x = { ...x, v: 19, widgets, layout_history: x.layout_history ?? [], color_sets: x.color_sets ?? seedColorSets() };
  }
  // 19 → 20 (F17): 배너 · 미니갤러리 · D-day 위젯의 예시 내용 · 디데이 셋 · 위젯 사진 파일(무늬) —
  // 처음 모습의 위젯 가운데 안 설정이 빈 것만(직접 고친 위젯 · 쓴 디데이는 그대로)
  if (x.v === 19) {
    const has = (id: string) => (x.posts.some((p) => p.id === id && p.deleted_at === null) ? id : null);
    const wc = seedWidgetContent(x.widgets ?? [], PEOPLE.owner, { member: has("p-album-extra-1"), privateOther: has("p-사진-private") });
    const before = new Map((x.widgets ?? []).map((w) => [w.id, w]));
    const widgets = wc.widgets.map((w) => (Object.keys(before.get(w.id)?.cfg ?? {}).length ? before.get(w.id)! : w));
    const used = new Set(widgets.flatMap((w) => JSON.stringify(w.cfg).match(/f-w-[a-z]+-\d+/g) ?? []));
    const ids = new Set(x.ddays.map((d) => d.id));
    x = { ...x, v: 20, widgets, files: [...x.files, ...wc.files.filter((f) => used.has(f.id) && !x.files.some((g) => g.id === f.id))], ddays: [...x.ddays, ...wc.ddays.filter((d) => !ids.has(d.id))] };
  }
  // 20 → 21 (F17 ②): 일정에 알림 칸(옛 일정은 "끔") · 일정 색 넷과 이름 · 날짜 스티커 · 이달 메모 · 스티커 보관함 표가 생김 —
  // 처음 모습의 예시 일정 · 스티커 · 메모는 없는 번호 · 날짜 · 달만 더해요(직접 넣은 일정은 그대로)
  if (x.v === 20) {
    let k = 900;
    const cal = seedCalendar({ owner: PEOPLE.owner, co: PEOPLE.co }, () => `CANARY-${++k}`);
    const old = (x.calendar_events ?? []).map((e) => ({ ...e, alarm: (e as { alarm?: unknown }).alarm === "me" || (e as { alarm?: unknown }).alarm === "all" ? (e as { alarm: "me" | "all" }).alarm : ("off" as const) }));
    const ids = new Set(old.map((e) => e.id));
    x = {
      ...x,
      v: 21,
      calendar_events: [...old, ...cal.events.filter((e) => !ids.has(e.id))],
      calendar_colors: CAL_COLORS_0.map((c) => ({ ...c })),
      calendar_stickers: cal.stickers,
      calendar_memos: cal.memos,
      stickers: [],
      // 캘린더 안이 생겨 키가 커졌어요 — 처음 자리 그대로인 종이 테마의 할 일 위젯은 오른쪽 아래로 비켜요(직접 옮긴 자리는 그대로)
      widgets: (x.widgets ?? []).map((w) => (w.theme_id === "t-paper" && w.kind === "todo" && w.x === 740 && w.y === 400 ? { ...w, x: 1050, y: 560 } : w)),
    };
  }
  // 21 → 22 (F17 ② 확인): 날짜 스티커에 크기 · 자리(처음 크기 · 처음 자리) · 캘린더 "달마다 직접 넣기" 예시 사진
  // (종이 테마 캘린더에 달마다 사진이 하나도 없을 때만 — 직접 넣은 사진은 그대로)
  if (x.v === 21) {
    const wc = seedWidgetContent(seedWidgets(THEMES), PEOPLE.owner, { member: null, privateOther: null });
    const sample = wc.widgets.find((w) => w.theme_id === "t-paper" && w.kind === "calendar");
    const sampleMonths = (sample?.cfg as { months?: Record<string, unknown> } | undefined)?.months ?? {};
    let added = false;
    const widgets = (x.widgets ?? []).map((w) => {
      if (w.theme_id !== "t-paper" || w.kind !== "calendar" || !sample) return w;
      const months = (w.cfg as { months?: Record<string, unknown> }).months;
      if (months && Object.keys(months).length) return w;
      added = true;
      const base = Object.keys(w.cfg).length ? w.cfg : sample.cfg;
      const fixed = JSON.parse(JSON.stringify(sampleMonths).replaceAll(sample.id, w.id)) as Record<string, unknown>;
      return { ...w, cfg: { ...base, months: fixed } };
    });
    const target = widgets.find((w) => w.theme_id === "t-paper" && w.kind === "calendar");
    const files = added && target ? wc.files.filter((f) => f.id.startsWith("f-w-cal-") && !x.files.some((g) => g.id === f.id)).map((f) => ({ ...f, widget_id: target.id })) : [];
    x = {
      ...x,
      v: 22,
      widgets,
      files: [...x.files, ...files],
      calendar_stickers: (x.calendar_stickers ?? []).map((st) => ({ ...st, size: typeof st.size === "number" ? st.size : 100, x: typeof st.x === "number" ? st.x : 50, y: typeof st.y === "number" ? st.y : 50 })),
    };
  }
  // 22 → 23 (F18 ②): 배너창의 배너 목록 표 · 내 배너 칸 · 흐르는 공지 예시(봄 나들이의 띠 · 테이프 공지가 없을 때만 더하고,
  // 비어 있는 공지 위젯에만 문구를 채워요 — 직접 쓴 공지 · 배너는 그대로)
  if (x.v === 22) {
    const all = seedWidgets(THEMES);
    const have = new Set((x.widgets ?? []).map((w) => w.id));
    const themes = new Set((x.themes ?? []).map((t) => t.id));
    const add = all.filter((w) => w.kind === "notice" && w.theme_id === THEMES.spring && !have.has(w.id) && themes.has(w.theme_id));
    const nl = seedNoticeLinks([...(x.widgets ?? []), ...add], PEOPLE.owner);
    const hadBanners = Array.isArray(x.link_banners);
    const fileIds = new Set(x.files.map((f) => f.id));
    const files = nl.files.filter((f) => !fileIds.has(f.id) && (!hadBanners || f.link_banner_id === "my") && (x.home_public.my_banner === undefined || f.link_banner_id !== "my"));
    x = {
      ...x,
      v: 23,
      widgets: nl.widgets,
      link_banners: hadBanners ? x.link_banners : nl.banners,
      home_public: { ...x.home_public, my_banner: x.home_public.my_banner ?? nl.my },
      files: [...x.files, ...files],
    };
  }
  // 23 → 24 (F19): 붙인 스티커 표가 생김 · 대사 이미지 · 꾸밈 창 · 스티커 예시 —
  // 봄 나들이에 스티커 보관함 위젯이 없을 때만 더하고, 스티커 보관함이 비어 있을 때만 예시 스티커 · 붙인 스티커를 넣고,
  // 비어 있는 대사 · 꾸밈 창 위젯에만 예시를 채워요(직접 올린 스티커 · 고친 위젯은 그대로)
  if (x.v === 23) {
    const all = seedWidgets(THEMES);
    const have = new Set((x.widgets ?? []).map((w) => w.id));
    const themes = new Set((x.themes ?? []).map((t) => t.id));
    const add = all.filter((w) => w.kind === "stickers" && w.theme_id === THEMES.spring && !have.has(w.id) && themes.has(w.theme_id));
    const deco = seedDeco([...(x.widgets ?? []), ...add], PEOPLE.owner);
    const emptyBox = (x.stickers ?? []).length === 0;
    const fileIds = new Set(x.files.map((f) => f.id));
    const files = deco.files.filter((f) => !fileIds.has(f.id) && (f.sticker_id ? emptyBox : true) && (!f.widget_id || deco.widgets.some((w) => w.id === f.widget_id && JSON.stringify(w.cfg).includes(f.id))));
    x = {
      ...x,
      v: 24,
      widgets: deco.widgets,
      stickers: emptyBox ? deco.stickers : x.stickers,
      placed_stickers: emptyBox ? deco.placed.filter((p) => themes.has(p.theme_id)) : [],
      files: [...x.files, ...files],
    };
  }
  // 24 → 25 (F19 ②): 테마의 화면 효과가 `{ p, f }`에서 설정 전부로 · 커서 칸이 생김 —
  // 옛 칸은 처음 값을 채워 읽고(직접 고른 입자 · 필터는 그대로), 처음 모습의 테마 셋 가운데
  // 화면 효과가 아직 처음 그대로(입자 · 필터 없음)인 것과 커서 칸이 없는 것에만 예시를 넣어요
  if (x.v === 24) {
    const seedIds = new Set<string>(Object.values(THEMES));
    x = {
      ...x,
      v: 25,
      themes: x.themes.map((t) => {
        const fx = readScreenFx(t.fx);
        const untouched = fx.p === "none" && fx.f === "none";
        return {
          ...t,
          fx: seedIds.has(t.id) && untouched ? seedScreenFx(t.id) : fx,
          cursor: t.cursor ? readCursor(t.cursor) : seedIds.has(t.id) ? seedCursor(t.id) : readCursor(null),
        };
      }),
    };
  }
  // 25 → 26 (F21 ①): 멤버 탭 · 가입 승인 탭을 눌러 볼 사람 다섯(멤버 셋 · 승인 대기 둘 — 같은 아이디 · 닉네임이 이미 있으면 안 더함) ·
  // 처음 모습의 사람에게 "마지막 접속" · 승인 대기 새싹의 "연령 안내 확인함" · 초대 코드의 "만든 때"(직접 만든 코드 · 고친 값은 그대로)
  if (x.v === 25) {
    const seen: Record<string, string> = { [PEOPLE.owner]: day(36, 9), [PEOPLE.co]: day(36, 8), [PEOPLE.member1]: day(35), [PEOPLE.member2]: day(33), [PEOPLE.world]: day(30) };
    const members = x.members.map((m) => ({
      ...m,
      ...(m.last_seen_at === undefined && seen[m.id] ? { last_seen_at: seen[m.id] } : {}),
      ...(m.id === PEOPLE.pending && m.role === "pending" && m.age_ok === undefined ? { age_ok: true } : {}),
    }));
    const add = extraMembers().filter((e) => !members.some((m) => m.id === e.id || m.login_id === e.login_id || m.nickname === e.nickname));
    x = {
      ...x,
      v: 26,
      members: [...members, ...add],
      member_secrets: [...x.member_secrets, ...add.map((m) => ({ member_id: m.id, pw: FAKE_LOGIN_PASSWORD }))],
      invite_codes: x.invite_codes.map((c) => (c.made_at ? c : { ...c, made_at: c.expires_at ?? new Date().toISOString() })),
    };
  }
  // 26 → 27 (F21 ②): 백업 기록 · 자동 백업 목록 · 공지 읽은 표시 · 백업 알림 스위치 · 백업 도장 열쇠(직접 쓴 것은 그대로)
  if (x.v === 26) {
    const bits = seedBackupBits();
    x = {
      ...x,
      v: 27,
      home_private: { ...x.home_private, backup_remind: x.home_private.backup_remind ?? true, backup_key: x.home_private.backup_key ?? FAKE_BACKUP_KEY },
      backup_log: x.backup_log ?? bits.backup_log,
      auto_backups: x.auto_backups ?? [],
      notice_reads: x.notice_reads ?? [],
    };
  }
  // 27 → 28 (F22): 알림 · 알림 설정 · 기기 알림 기기 · 날마다 도는 일의 자리 — 처음 모습의 예시 알림은
  // 가리키는 글 · 받는 사람이 남아 있을 때만 더해요(직접 쓴 글 · 바꾼 값은 그대로)
  if (x.v === 27) {
    const bits = seedNotifyBits();
    const posts = new Set(x.posts.map((p) => p.id));
    const people = new Set(x.members.map((m) => m.id));
    x = {
      ...x,
      v: 28,
      notifications: x.notifications ?? bits.notifications.filter((n) => people.has(n.to_id) && (n.ref_kind !== "post" || (n.ref_id !== null && posts.has(n.ref_id)))),
      notify_prefs: x.notify_prefs ?? [],
      push_devices: x.push_devices ?? [],
      job_state: x.job_state ?? { daily_on: null },
    };
  }
  // 28 → 29 (백엔드 B3): 관리 기록의 자리(빈 목록 — 이 브라우저에서 그 전에 한 일은 기록이 없어요)
  if (x.v === 28) x = { ...x, v: 29, audit_log: x.audit_log ?? [] };
  // 29 → 30 (백엔드 B7): 메모 타래의 본 곳을 사람마다(빈 목록 — 본 적이 없는 타래는 승인한 때 · 이 기기에 둔 옛 본 곳은 손님일 때만 써요)
  if (x.v === 29) x = { ...x, v: 30, memo_seen: x.memo_seen ?? [] };
  // 30 → 31 (B12 확인 뒤 고침): 스티커 보관함을 테마마다 · 테마 위젯 사진을 모든 테마 위젯이 같이(DB 변경 0012와 같은 일 — upgrade31.ts)
  if (x.v === 30) x = upgradeTo31(x);
  return x.v === FAKE_DB_VERSION ? x : null;
}

/** 자료를 읽어요. 처음이거나 모르는 모양이면 처음 모습을 깔아요 */
export function getDb(): FakeDb {
  const raw = readRaw("local", LOCAL_KEYS.fakeDb.name);
  if (db && raw === lastRaw) return db;
  if (raw) {
    try {
      const stored = JSON.parse(raw) as FakeDb;
      const parsed = upgrade(stored);
      if (parsed) {
        db = parsed;
        if (parsed !== stored) saveDb(); // 옛 모양을 새 모양으로 바꿨으면 바로 저장
        else lastRaw = raw;
        return db;
      }
    } catch {
      /* 깨진 자료는 버리고 처음 모습으로 */
    }
  }
  db = buildSeed();
  saveDb();
  return db;
}

export function saveDb(): void {
  if (!db) return;
  const raw = JSON.stringify(db);
  writeRaw("local", LOCAL_KEYS.fakeDb.name, raw);
  lastRaw = readRaw("local", LOCAL_KEYS.fakeDb.name) === raw ? raw : null;
}

/** 자료를 바꾸는 일은 이 함수 하나로 — 바꾼 뒤 저장해요 */
export function mutate<T>(fn: (d: FakeDb) => T): T {
  const d = getDb();
  const out = fn(d);
  saveDb();
  return out;
}

/** [가짜 자료 처음으로] */
export function resetDb(): void {
  db = buildSeed();
  saveDb();
  clearPasses();
  counters.clear();
  void clearBlobs(); // 올린 사진의 내용도
}

/* ── 가짜 로그인(지금 보는 사람) ────────────────────────── */

export type FakeSession = { id: string | null; keepLogin: boolean };

export function getSession(): FakeSession {
  const raw = readRaw("local", LOCAL_KEYS.fakeSession.name);
  if (!raw) return { id: null, keepLogin: false };
  try {
    const s = JSON.parse(raw) as FakeSession;
    return { id: typeof s.id === "string" ? s.id : null, keepLogin: s.keepLogin === true };
  } catch {
    return { id: null, keepLogin: false };
  }
}

export function setSession(s: FakeSession): void {
  writeRaw("local", LOCAL_KEYS.fakeSession.name, s.id === null ? null : JSON.stringify(s));
}

/* ── 비밀번호 글의 통과표 (X1-13: 글 번호 · 비밀번호 판 · 끝나는 때) ── */

type Pass = { post_id: string; rev: number; exp: number };

/** 통과표는 늘 저장소에서 새로 읽어요(로그아웃 때 저장소를 지우면 바로 사라지게 — X1-80) */
function loadPasses(): Pass[] {
  try {
    const list = JSON.parse(readRaw("session", LOCAL_KEYS.postPass.name) ?? "[]") as Pass[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function hasPass(postId: string, rev: number, now = Date.now()): boolean {
  return loadPasses().some((p) => p.post_id === postId && p.rev === rev && p.exp > now);
}

export function addPass(postId: string, rev: number, now = Date.now()): void {
  const list = loadPasses().filter((p) => p.post_id !== postId && p.exp > now);
  list.push({ post_id: postId, rev, exp: now + POSTPW_OPEN.maxHours * 3600_000 });
  writeRaw("session", LOCAL_KEYS.postPass.name, JSON.stringify(list));
}

export function clearPasses(): void {
  writeRaw("session", LOCAL_KEYS.postPass.name, null);
}

/* ── 세는 표(잠금 · 도배 막기) — 가짜는 메모리에만 ─────────── */

const counters = new Map<string, number[]>();

/** 지난 windowMs 안에 센 횟수를 돌려주고, add면 지금 한 번을 더해요 */
export function countHits(key: string, windowMs: number, add: boolean, now = Date.now()): number {
  const list = (counters.get(key) ?? []).filter((t) => t > now - windowMs);
  if (add) list.push(now);
  counters.set(key, list);
  return list.length;
}

export function clearCount(key: string): void {
  counters.delete(key);
}

/** 시험용: 메모리에 든 것을 모두 비워요 */
export function _resetAllForTests(): void {
  db = null;
  lastRaw = null;
  memory.clear();
  counters.clear();
}
