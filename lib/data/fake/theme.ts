/**
 * 가짜 문 — 테마 · 홈 설정(F5).
 *
 * 누가:
 * - 테마 목록은 홈을 보는 누구나 읽어요(손님도 테마를 구경해요 — 00 문서 10-19). 테마에는 숨길 것을 두지 않아요.
 * - 대표 테마 바꾸기 · 테마 고치기 = 주인 · "테마 · 꾸미기"를 맡은 공동 작성자(can "theme.manage").
 * - 홈 설정(모션 끄기 · 홈 이름) = 주인 · "홈 정보"를 맡은 공동 작성자(can "home.info").
 * 그 밖의 사람이 부르면 "권한 없음"이에요(화면에서 숨기는 것은 권한이 아니에요 — 문이 한 번 더 봐요).
 *
 * 제어판(F20)이 같은 길에 칸을 더 붙여요. 지금은 F5 화면 · 확인용 화면 · 위젯(F18) · 효과 화면(F19 ② — fx · cursor)이 쓰는 칸만 받아요.
 */

import { can, isOk } from "@/lib/auth/can";
import { checkHomePatch, checkThemePatch, type FileFacts, type HomePatch, type ThemePatch } from "../themeInput";
import type { Fail, HomeInfo, Result, ThemeRow, ThemesResult } from "../types";
import { noteAudit } from "./audit";
import { FORBIDDEN, NOT_FOUND, get_home } from "./read";
import { getDb, mutate } from "./store";
import { currentViewer } from "./targets";

export type { HomePatch, ThemePatch } from "../themeInput";

const ok = <T>(data: T): Result<T> => ({ ok: true, data: structuredClone(data) });
const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", fields });

/** 테마 목록 — 메뉴 순서대로. 대표 테마 번호가 목록에 없으면(지워진 경우) 첫 테마를 대표로 봐요 */
export async function list_themes(): Promise<Result<ThemesResult>> {
  const d = getDb();
  const themes = [...d.themes].sort((a, b) => a.ord - b.ord);
  const main = themes.some((t) => t.id === d.home_public.main_theme) ? d.home_public.main_theme : (themes[0]?.id ?? "");
  return ok({ main, themes });
}

/** 대표 테마 바꾸기(D4 5-1 테마 ▾ — 주인 · 맡은 공동 작성자) */
export async function theme_set_main(id: unknown): Promise<Result<{ main: string }>> {
  const d = getDb();
  if (!isOk(can(currentViewer(d), "theme.manage"))) return FORBIDDEN;
  if (typeof id !== "string" || !d.themes.some((t) => t.id === id)) return NOT_FOUND;
  mutate((db) => {
    db.home_public.main_theme = id;
  });
  return ok({ main: id });
}

type FakeDbLike = ReturnType<typeof getDb>;

/** 가짜 자료의 파일 찾기(값 검사 함수가 불러요 — 서버는 같은 자리에서 파일 표를 잠그고 읽어요) */
const lookup =
  (d: FakeDbLike) =>
  async (id: string): Promise<FileFacts | null> => {
    const f = d.files.find((x) => x.id === id);
    return f ? { id: f.id, type: f.type, state: f.state, owner_id: f.owner_id } : null;
  };

const toDecor = (db: FakeDbLike, ids: string[]) => {
  for (const fid of ids) {
    const f = db.files.find((x) => x.id === fid);
    if (f) Object.assign(f, { state: "decor", post_id: null, draft_id: null, widget_id: null });
  }
};

/** 테마 고치기 — F5 칸 + F18 ①(이름 · 플레이리스트 칸) · 제어판 F20이 더해요. 값 검사는 lib/data/themeInput.ts(서버 문과 같은 함수) */
export async function theme_update(id: unknown, patch: ThemePatch): Promise<Result<ThemeRow>> {
  const d = getDb();
  if (!isOk(can(currentViewer(d), "theme.manage"))) return FORBIDDEN;
  const t = typeof id === "string" ? d.themes.find((x) => x.id === id) : undefined;
  if (!t) return NOT_FOUND;
  if (!patch || typeof patch !== "object") return invalid("patch");
  const got = await checkThemePatch(t, patch, currentViewer(d).id, lookup(d));
  if (!got.ok) return invalid(...got.fields);
  const saved = mutate((db) => {
    const i = db.themes.findIndex((x) => x.id === t.id);
    db.themes[i] = got.apply(db.themes[i]!);
    toDecor(db, got.adopt);
    return db.themes[i]!;
  });
  return ok(saved);
}

/** 홈 설정 고치기(제어판 › 홈 정보 — F5 모션 끄기 · 홈 이름 + F20 영어 표기 · 소개 · 로고 · 아이콘) */
export async function home_update(patch: HomePatch): Promise<Result<HomeInfo>> {
  const d = getDb();
  if (!isOk(can(currentViewer(d), "home.info"))) return FORBIDDEN;
  if (!patch || typeof patch !== "object") return invalid("patch");
  const got = await checkHomePatch(d.home_public, patch, currentViewer(d).id, lookup(d));
  if (!got.ok) return invalid(...got.fields);
  mutate((db) => {
    const was = db.home_public.search_open === true;
    Object.assign(db.home_public, got.apply(db.home_public));
    toDecor(db, got.adopt);
    // 검색 로봇 스위치를 바꾸면 관리 기록 한 줄(B14 — 서버 문과 같음)
    if ((db.home_public.search_open === true) !== was) noteAudit(db, currentViewer(db).id, "home.search", null, { open: db.home_public.search_open === true });
  });
  return get_home();
}
