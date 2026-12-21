"use client";

/**
 * 제어판의 "고치는 중" 값(F20 · D4 8장 저장 규칙 · 시안 12-1 dirty() · errs()).
 *
 * - 고친 값은 [저장]을 눌러야 홈에 적용돼요. 그전까지는 이 안에만 있어요(구역 · 탭을 옮겨도 남아요 — app/admin/layout.tsx에 하나).
 * - 만들기 · 복제 · 지우기는 확인 뒤 바로(문을 바로 불러요) — 이 안의 고친 값은 그대로 둬요.
 * - "바뀐 곳" 수: 홈 정보는 칸마다 하나 · 테마는 테마마다 하나 · 대표 테마 하나(시안 dirty()와 같은 셈).
 * - 고칠 곳(빈 홈 이름 · 영어 표기에 다른 글자 · 빈 아이콘 이름 · 빈 테마 이름 · 잘못된 색 코드)이 있으면 저장을 막아요.
 * - 저장하지 않고 제어판 밖으로 나가려 하면 한 번 물어요(D4 8장 · 11장 10번 — LeaveGuard).
 * 누가 무엇을 고치나: 홈 정보 = home.info · 테마 = theme.manage(문이 한 번 더 봐요 — 화면에서 숨기는 것은 권한이 아니에요).
 */

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useTheme } from "@/components/shell/ThemeProvider";
import { isOk } from "@/lib/auth/can";
import { THEME_COLOR_KEYS, type Background, type BgmRepeat, type BgmStart, type SfxKey, type Shadow } from "@/lib/config/keys";
import { THEME_NAME_MAX } from "@/lib/config/limits";
import { home_update, theme_set_main, theme_update } from "@/lib/data";
import type { HomeInfo, ThemeRow } from "@/lib/data/types";
import { useCan, useRefreshDoors } from "@/lib/data/useDoor";
import type { ImageRef } from "@/lib/media/refs";
import { bgmSource } from "@/lib/media/youtube";
import { readIconSize } from "@/lib/shell/iconSize";
import { pruneWallLook, readWallLook, type WallLookItem } from "@/lib/shell/wallLook";
import { appNameOk, homeEnOk, homeNameOk, readHomeLook, type HomeLook } from "@/lib/shell/homeLook";
import { ADMIN } from "@/lib/text/admin";

export type HomeEdit = { name: string; name_en: string; intro: string; motion_off: boolean; search_open: boolean } & HomeLook;
export type ThemeEdit = {
  name: string;
  colors: ThemeRow["colors"];
  font: ThemeRow["font"];
  shadow: Shadow;
  wallKind: Background;
  wallPhotos: ImageRef[];
  /** 바탕 사진마다 PC · 폰 맞춤(F20 ② 고침) */
  wallLook: WallLookItem[];
  /** 바탕화면 아이콘 크기 %(F20 ② 고침) */
  iconSize: number;
  sfx: SfxKey;
  sfx_file: ImageRef | null;
  /** 홈 브금 — 주소 · 반복 · 처음 곡 · 소리 크기(F20 ② 고침 · 브금 플레이어 위젯과 같은 테마 칸) */
  bgmUrl: string;
  bgmRep: BgmRepeat;
  bgmStart: BgmStart;
  bgmVol: number;
};

export type AdminTab = "info" | "themes" | "look" | "wall";
export type Fix = { label: string; tab: AdminTab; themeId?: string };

const HEX = /^#[0-9a-fA-F]{6}$/;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function homeEditOf(h: HomeInfo): HomeEdit {
  return { name: h.name, name_en: h.name_en, intro: h.intro, motion_off: h.motion_off, search_open: h.search_open === true, ...readHomeLook(h) };
}

export function themeEditOf(t: ThemeRow): ThemeEdit {
  return {
    name: t.name,
    colors: t.colors,
    font: t.font,
    shadow: t.shadow,
    wallKind: t.wall.kind,
    wallPhotos: t.wall.photos,
    wallLook: readWallLook(t.wall.look, t.wall.photos),
    iconSize: readIconSize(t.icon_size),
    sfx: t.sfx,
    sfx_file: t.sfx_file,
    bgmUrl: t.bgm.url,
    bgmRep: t.bgm.rep,
    bgmStart: t.bgm.start,
    bgmVol: t.bgm.vol,
  };
}

type Api = {
  ready: boolean;
  canHome: boolean;
  canTheme: boolean;
  home: HomeEdit | null;
  setHome(patch: Partial<HomeEdit>): void;
  /** 고치는 테마(시안 "고치는 테마" 고르기 — 처음은 대표) */
  edId: string;
  setEdId(id: string): void;
  themes: ThemeRow[];
  theme(id: string): ThemeEdit | null;
  setTheme(id: string, patch: Partial<ThemeEdit>): void;
  /** 대표 테마(고치는 중이면 그 값) */
  main: string;
  setMain(id: string): void;
  changed: number;
  fixes: Fix[];
  save(): Promise<boolean>;
  revert(): void;
  /** 지운 테마의 고친 값을 버려요(지우기는 바로 일어나서) */
  dropTheme(id: string): void;
};

const Ctx = createContext<Api | null>(null);

export function useAdminDraft(): Api {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAdminDraft는 AdminDraftProvider 안에서만 써요");
  return v;
}

export function AdminDraftProvider({ children }: { children: ReactNode }) {
  const t = useTheme();
  const ask = useCan();
  const refresh = useRefreshDoors();
  const canHome = isOk(ask("home.info"));
  const canTheme = isOk(ask("theme.manage"));
  const [homeEdits, setHomeEdits] = useState<Partial<HomeEdit>>({});
  const [themeEdits, setThemeEdits] = useState<Record<string, Partial<ThemeEdit>>>({});
  const [mainEdit, setMainEdit] = useState<string | null>(null);
  const [edPick, setEdId] = useState<string | null>(null);

  const serverHome = useMemo(() => (t.home ? homeEditOf(t.home) : null), [t.home]);
  const serverThemes = t.themes;
  const home = useMemo(() => (serverHome ? { ...serverHome, ...homeEdits } : null), [serverHome, homeEdits]);

  const theme = useCallback(
    (id: string): ThemeEdit | null => {
      const row = serverThemes.find((x) => x.id === id);
      return row ? { ...themeEditOf(row), ...(themeEdits[id] ?? {}) } : null;
    },
    [serverThemes, themeEdits],
  );

  const main = mainEdit && serverThemes.some((x) => x.id === mainEdit) ? mainEdit : t.mainId;
  const edId = edPick && serverThemes.some((x) => x.id === edPick) ? edPick : main;

  const setHome = useCallback((patch: Partial<HomeEdit>) => setHomeEdits((e) => ({ ...e, ...patch })), []);
  const setTheme = useCallback((id: string, patch: Partial<ThemeEdit>) => setThemeEdits((e) => ({ ...e, [id]: { ...(e[id] ?? {}), ...patch } })), []);
  const setMain = useCallback((id: string) => setMainEdit(id), []);
  const dropTheme = useCallback((id: string) => {
    setThemeEdits((e) => {
      const n = { ...e };
      delete n[id];
      return n;
    });
    setMainEdit((m) => (m === id ? null : m));
  }, []);

  // 바뀐 칸만 골라요(서버 값과 같으면 안 셈)
  const homeChanged = useMemo(() => {
    if (!serverHome) return {} as Partial<HomeEdit>;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(homeEdits)) if (!same(v, serverHome[k as keyof HomeEdit])) out[k] = v;
    return out as Partial<HomeEdit>;
  }, [homeEdits, serverHome]);

  const themeChanged = useMemo(() => {
    const out: Record<string, Partial<ThemeEdit>> = {};
    for (const [id, edits] of Object.entries(themeEdits)) {
      const row = serverThemes.find((x) => x.id === id);
      if (!row) continue;
      const base = themeEditOf(row);
      const diff: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(edits)) if (!same(v, base[k as keyof ThemeEdit])) diff[k] = v;
      if (Object.keys(diff).length) out[id] = diff as Partial<ThemeEdit>;
    }
    return out;
  }, [themeEdits, serverThemes]);

  const mainChanged = mainEdit !== null && mainEdit !== t.mainId && serverThemes.some((x) => x.id === mainEdit);
  const changed = Object.keys(homeChanged).length + Object.keys(themeChanged).length + (mainChanged ? 1 : 0);

  const fixes = useMemo<Fix[]>(() => {
    const f: Fix[] = [];
    if (home && canHome) {
      if (!homeNameOk(home.name)) f.push({ label: ADMIN.fix.homeName, tab: "info" });
      if (!homeEnOk(home.name_en.trim())) f.push({ label: ADMIN.fix.homeEn, tab: "info" });
      if (!appNameOk(home.app_name)) f.push({ label: ADMIN.fix.appName, tab: "info" });
    }
    if (canTheme) {
      for (const id of Object.keys(themeEdits)) {
        const th = theme(id);
        if (!th) continue;
        if (!th.name.trim() || [...th.name.trim()].length > THEME_NAME_MAX) f.push({ label: ADMIN.fix.themeName(""), tab: "look", themeId: id });
        if (THEME_COLOR_KEYS.some((k) => !HEX.test(th.colors[k]))) f.push({ label: ADMIN.fix.themeHex(th.name.trim() || "?"), tab: "look", themeId: id });
        if (th.bgmUrl.trim() && !bgmSource(th.bgmUrl.trim())) f.push({ label: ADMIN.fix.bgmUrl(th.name.trim() || "?"), tab: "wall", themeId: id });
      }
    }
    return f;
  }, [home, canHome, canTheme, themeEdits, theme]);

  const revert = useCallback(() => {
    setHomeEdits({});
    setThemeEdits({});
    setMainEdit(null);
  }, []);

  const save = useCallback(async (): Promise<boolean> => {
    if (fixes.length) return false;
    let ok = true;
    if (canHome && Object.keys(homeChanged).length) {
      const p = homeChanged;
      const res = await home_update({
        ...(p.name !== undefined ? { name: p.name.trim() } : {}),
        ...(p.name_en !== undefined ? { name_en: p.name_en.trim() } : {}),
        ...(p.intro !== undefined ? { intro: p.intro } : {}),
        ...(p.motion_off !== undefined ? { motion_off: p.motion_off } : {}),
        ...(p.search_open !== undefined ? { search_open: p.search_open } : {}),
        ...(p.logo !== undefined ? { logo: p.logo } : {}),
        ...(p.tab_icon !== undefined ? { tab_icon: p.tab_icon } : {}),
        ...(p.app_name !== undefined ? { app_name: p.app_name.trim() } : {}),
        ...(p.app_icon !== undefined ? { app_icon: p.app_icon } : {}),
      });
      if (res.ok) setHomeEdits({});
      else ok = false;
    }
    if (ok && canTheme) {
      for (const [id, p] of Object.entries(themeChanged)) {
        const res = await theme_update(id, {
          ...(p.name !== undefined ? { name: p.name.trim() } : {}),
          ...(p.colors !== undefined ? { colors: p.colors } : {}),
          ...(p.font !== undefined ? { font: p.font } : {}),
          ...(p.shadow !== undefined ? { shadow: p.shadow } : {}),
          ...(p.wallKind !== undefined ? { wall: p.wallKind } : {}),
          ...(p.wallPhotos !== undefined ? { wall_photos: p.wallPhotos } : {}),
          // 맞춤은 바탕 사진과 같이 보내요(뺀 사진의 줄은 빼고)
          ...(p.wallLook !== undefined || p.wallPhotos !== undefined
            ? { wall_look: pruneWallLook(p.wallLook ?? theme(id)?.wallLook, p.wallPhotos ?? theme(id)?.wallPhotos ?? []) }
            : {}),
          ...(p.iconSize !== undefined ? { icon_size: p.iconSize } : {}),
          ...(p.bgmUrl !== undefined ? { bgm_url: p.bgmUrl.trim() } : {}),
          ...(p.bgmRep !== undefined ? { bgm_rep: p.bgmRep } : {}),
          ...(p.bgmStart !== undefined ? { bgm_start: p.bgmStart } : {}),
          ...(p.bgmVol !== undefined ? { bgm_vol: p.bgmVol } : {}),
          ...(p.sfx_file !== undefined ? { sfx_file: p.sfx_file } : {}),
          ...(p.sfx !== undefined ? { sfx: p.sfx } : {}),
        });
        if (!res.ok) {
          ok = false;
          break;
        }
        setThemeEdits((e) => {
          const n = { ...e };
          delete n[id];
          return n;
        });
      }
      if (ok && mainChanged && mainEdit) {
        const res = await theme_set_main(mainEdit);
        if (res.ok) setMainEdit(null);
        else ok = false;
      }
    }
    await refresh();
    return ok;
  }, [fixes, canHome, canTheme, homeChanged, themeChanged, mainChanged, mainEdit, refresh, theme]);

  const api = useMemo<Api>(
    () => ({
      ready: !!t.home && t.ready,
      canHome,
      canTheme,
      home,
      setHome,
      edId,
      setEdId,
      themes: serverThemes,
      theme,
      setTheme,
      main,
      setMain,
      changed,
      fixes,
      save,
      revert,
      dropTheme,
    }),
    [t.home, t.ready, canHome, canTheme, home, setHome, edId, serverThemes, theme, setTheme, main, setMain, changed, fixes, save, revert, dropTheme],
  );

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}
