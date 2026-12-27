"use client";

/**
 * 테마 입히기(F5) — 지금 보는 테마 한 벌을 화면 전체에 입혀요.
 *
 * - 처음에는 대표 테마예요. 테마를 누르면 누구든 자기 화면에서만 바뀌어요. 대표 테마는 바꿀 수 있는 사람(주인 · "테마 · 꾸미기"를
 *   맡은 공동 작성자 — can "theme.manage")이 **위젯 서랍을 연 동안** 누르거나 제어판에서 정할 때만 바뀌어요(확정 2026-12-28 — D4 5-1보다 새것).
 * - 색 넷 · 포인트 위 글자 · 경고 색 · 창 그림자 · 본문 / 제목 글꼴을 html의 CSS 변수로 걸어요(lib/shell/theme.ts).
 * - 홈의 "모션 끄기"는 html[data-motion="off"]로 걸어요(app/globals.css — 들어올 때 · 마우스를 올렸을 때의 움직임).
 * - 클릭 효과음 · 브금 플레이어도 지금 테마를 따라가요(이 안에 BgmProvider · SfxListener).
 * - 게시판 안에서는 그 게시판의 색 넷이 있으면 그것으로 덮어요(lib/shell/boardLook.ts · 요청 2026-12-04) — `colors`가 지금 화면에 걸린 색이에요.
 */

import { HomeHead } from "./HomeHead";
import { useFontFaces } from "@/components/common/fonts/useFontFaces";
import { themeFontPick } from "@/lib/media/fonts";
import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from "react";
import { isOk } from "@/lib/auth/can";
import { get_home, list_themes, theme_set_main } from "@/lib/data";
import type { HomeInfo, ThemeRow, ThemesResult } from "@/lib/data/types";
import { useBoardLook } from "@/lib/shell/boardLook";
import { useCan, useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { colorScheme, themeVars } from "@/lib/shell/theme";
import { setThemeView, useThemeView } from "@/lib/shell/themeView";
import { SHELL } from "@/lib/text/shell";
import { useToast } from "@/components/common/toast/ToastProvider";
import { BgmProvider } from "./bgm/BgmProvider";
import { SfxListener } from "./SfxListener";

export type ThemeApi = {
  ready: boolean;
  home: HomeInfo | null;
  themes: ThemeRow[];
  mainId: string;
  current: ThemeRow | null;
  /** 지금 화면에 걸린 색 넷(게시판 꾸밈이 있으면 그것 · 없으면 테마) */
  colors: ThemeRow["colors"] | null;
  /** 대표 테마가 아닌 테마를 내 화면에서만 구경하는 중 */
  viewing: boolean;
  /** 대표 테마를 바꿀 수 있는 사람인가 */
  canManage: boolean;
  /** 테마 ▾ · 테마 위젯에서 누르면 — asMain(서랍을 연 동안 · [대표로])이고 바꿀 수 있는 사람이면 대표 테마로, 아니면 내 화면에서만 */
  choose(id: string, asMain?: boolean): Promise<void>;
  backToMain(): void;
};

const Ctx = createContext<ThemeApi | null>(null);

export function useTheme(): ThemeApi {
  const v = useContext(Ctx);
  if (!v) throw new Error("useTheme은 ThemeProvider 안에서만 써요");
  return v;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const themesQ = useDoor<ThemesResult>("list_themes", [], list_themes);
  const homeQ = useDoor<HomeInfo>("get_home", [], get_home);
  const ask = useCan();
  const toast = useToast();
  const refresh = useRefreshDoors();
  const view = useThemeView();

  const list = themesQ.data?.ok ? themesQ.data.data : null;
  const home = homeQ.data?.ok ? homeQ.data.data : null;
  const themes = useMemo(() => list?.themes ?? [], [list]);
  const mainId = list?.main ?? "";
  const viewed = view ? themes.find((t) => t.id === view) : undefined;
  const current = viewed ?? themes.find((t) => t.id === mainId) ?? themes[0] ?? null;
  const viewing = !!current && current.id !== mainId;
  const canManage = isOk(ask("theme.manage"));
  const boardLook = useBoardLook();
  const boardColors = boardLook?.colors ?? null;
  const shown = useMemo(() => (current && boardColors ? { ...current, colors: { ...current.colors, ...boardColors } } : current), [current, boardColors]);
  // 테마의 구글 폰트 · 올린 글꼴을 불러요(기본 글꼴 넷은 이미 있어요 — F20)
  useFontFaces([themeFontPick(current?.font.body), themeFontPick(current?.font.title)]);

  // html에 테마 변수 · 모션 끄기를 걸어요(게시판 안이면 그 게시판의 색 넷)
  useEffect(() => {
    const root = document.documentElement;
    const vars = themeVars(shown);
    for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
    root.style.colorScheme = colorScheme(shown);
    if (shown) root.dataset.theme = shown.id;
  }, [shown]);

  useEffect(() => {
    const root = document.documentElement;
    if (home?.motion_off) root.dataset.motion = "off";
    else delete root.dataset.motion;
  }, [home?.motion_off]);

  const choose = useCallback(
    async (id: string, asMain = false) => {
      if (canManage && asMain) {
        if (id === mainId) {
          setThemeView(null);
          return;
        }
        const res = await theme_set_main(id);
        if (res.ok) {
          setThemeView(null);
          refresh();
          toast.show(SHELL.themeMainChanged);
        }
        return;
      }
      if (id === mainId) {
        setThemeView(null);
        return;
      }
      setThemeView(id);
      toast.show(SHELL.themeViewChanged);
    },
    [canManage, mainId, refresh, toast],
  );

  const api = useMemo<ThemeApi>(
    () => ({
      ready: !!list,
      home,
      themes,
      mainId,
      current,
      colors: shown?.colors ?? null,
      viewing,
      canManage,
      choose,
      backToMain: () => setThemeView(null),
    }),
    [list, home, themes, mainId, current, shown, viewing, canManage, choose],
  );

  return (
    <Ctx.Provider value={api}>
      <BgmProvider home={current?.bgm ?? null}>
        <SfxListener sfx={current?.sfx ?? null} sfxFile={current?.sfx_file ?? null} />
        <HomeHead home={home} theme={current} />
        {children}
      </BgmProvider>
    </Ctx.Provider>
  );
}
