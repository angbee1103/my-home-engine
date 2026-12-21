/**
 * 홈 정보의 로고 · 탭 아이콘 · 홈 화면 아이콘(F20 · 시안 12-1 홈 정보 · D3 4장 "홈 공개 설정").
 *
 * - 읽기는 너그럽게: 칸이 없거나 모르는 값이면 처음 값(로고 = 홈 이름 글자 · 탭 아이콘 = 로고에서 · 아이콘 이름 = 홈 이름 · 아이콘 = 첫 글자).
 * - 검사는 엄하게(문이 씀): 영어 표기는 영어 글자 · 숫자 · 띄어쓰기만(시안 12-1 "영문 · 숫자 · 띄어쓰기만 돼요") · 글자 수 끝.
 * - 그림을 써야 하는 모양인데 그림이 없으면 화면은 처음 값으로 보여요(로고 그림 없음 → 홈 이름 글자).
 * 홈 공개 설정은 홈을 보는 누구나 읽어요(로그인 화면도 써야 해서 — D3 4장). 그래서 그림은 꾸밈 그림(공개 통)만 받아요(문 home_update).
 */

import { APP_ICON_MODES, LOGO_MODES, TAB_ICON_MODES, type AppIconMode, type LogoMode, type TabIconMode } from "@/lib/config/keys";
import { APP_NAME_MAX, HOME_EN_MAX, HOME_INTRO_MAX, HOME_NAME_MAX } from "@/lib/config/limits";
import { toImageRef, type ImageRef } from "@/lib/media/refs";

export type HomeLook = {
  logo: { mode: LogoMode; img: ImageRef | null };
  tab_icon: { mode: TabIconMode; img: ImageRef | null };
  app_name: string;
  app_icon: { mode: AppIconMode; img: ImageRef | null };
};

const pick = <T extends string>(list: readonly T[], v: unknown, d: T): T => ((list as readonly string[]).includes(v as string) ? (v as T) : d);
/** 홈 공개 설정의 그림은 직접 올린 꾸밈 그림({ file })만 — 앨범 글 그림 같은 다른 모양은 읽을 때도 버려요(손님도 읽는 칸이라서) */
const imgOf = (v: unknown): ImageRef | null => {
  const r = v === null || v === undefined ? null : toImageRef(v);
  return r && "file" in r ? r : null;
};

function part<T extends string>(raw: unknown, list: readonly T[], d: T): { mode: T; img: ImageRef | null } {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return { mode: pick(list, o.mode, d), img: imgOf(o.img) };
}

/** 홈 공개 설정 → 로고 · 아이콘(칸이 없으면 처음 값) */
export function readHomeLook(h: { name: string; logo?: unknown; tab_icon?: unknown; app_name?: unknown; app_icon?: unknown }): HomeLook {
  const appName = typeof h.app_name === "string" ? h.app_name.trim() : "";
  return {
    logo: part(h.logo, LOGO_MODES, "text"),
    tab_icon: part(h.tab_icon, TAB_ICON_MODES, "logo"),
    app_name: appName ? [...appName].slice(0, APP_NAME_MAX).join("") : [...h.name].slice(0, APP_NAME_MAX).join(""),
    app_icon: part(h.app_icon, APP_ICON_MODES, "letter"),
  };
}

/** 메뉴줄에 그림 로고를 쓰나(그림 모양 + 그림이 있을 때) */
export const logoImage = (l: HomeLook): ImageRef | null => (l.logo.mode === "image" ? l.logo.img : null);

/** 탭 아이콘으로 쓸 그림(따로 올림 → 그 그림 · 로고에서 → 로고 그림 · 없으면 엔진 기본 아이콘) */
export function tabIconImage(l: HomeLook): ImageRef | null {
  if (l.tab_icon.mode === "own") return l.tab_icon.img;
  return logoImage(l);
}

/** 홈 화면 아이콘 그림(없으면 첫 글자 — 로고 그림은 로고를 그림으로 했을 때만) */
export function appIconImage(l: HomeLook): ImageRef | null {
  if (l.app_icon.mode === "own") return l.app_icon.img;
  if (l.app_icon.mode === "logo") return logoImage(l);
  return null;
}

/** 첫 글자 아이콘의 글자(아이콘 이름 → 홈 이름 → "홈") */
export function appLetter(appName: string, homeName: string): string {
  return [...(appName.trim() || homeName.trim() || "홈")][0] ?? "홈";
}

/* ── 검사(문이 써요 · 제어판의 "고칠 곳"도 같은 셈) ─────────── */

const EN = /^[A-Za-z0-9 ]*$/;

export const homeNameOk = (v: string) => v.trim().length > 0 && [...v.trim()].length <= HOME_NAME_MAX;
export const homeEnOk = (v: string) => EN.test(v) && [...v].length <= HOME_EN_MAX;
export const homeIntroOk = (v: string) => [...v].length <= HOME_INTRO_MAX;
export const appNameOk = (v: string) => v.trim().length > 0 && [...v.trim()].length <= APP_NAME_MAX;

/** 영어 표기는 대문자로(시안 12-1 — 페어 영수증형 머리글 "HOME PAIR"처럼 쓰여서) · 앞뒤 빈칸은 저장할 때 뺌 */
export const cleanEn = (v: string) => v.toUpperCase();
