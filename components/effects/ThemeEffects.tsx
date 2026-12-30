"use client";

/**
 * 테마의 효과를 화면에 거는 곳(F19 ②).
 *
 * - GlobalCursor: 맨 바깥 틀(AppShell)에 하나 — 지금 보는 테마의 커서 이펙트. "홈만"이면 홈 바탕화면(/)에서만, "어디서나"면 모든 화면.
 *   세계의 안 화면(플레이 · 캐릭터 · 목록 관리 · 장소 · 세계 설정)에서는 쉬어요 — 그 세계가 "홈 커서 그대로"를 골랐을 때만 나와요(lib/shell/cursorRest).
 *   효과 설정 화면(/admin/cursor)의 미리보기 판은 제 커서를 따로 그려요([data-fx-own]).
 * - HomeFx: 홈 바탕화면의 화면 효과(테마의 것).
 * - PageFx: 글 · 프로필 · 페어 화면의 화면 효과 — 글마다 고른 값(lib/fx.ts `{ mode, p, f }`)을 테마에 맞춰 풀어요:
 *   테마 기본 따라가기 = 테마의 화면 효과 그대로 / 끄기 = 없음 /
 *   직접 고르기 = 입자 · 필터 · 양 · 속도 · 색 · 필터 상세(고른 칸만)는 글의 것(2026-12-07 · 12-08), 크기 · 흔들림 · 방향 · 위젯 앞뒤 등 나머지는 테마 것을 빌려요.
 * - 보는 사람이 이 기기에서 끈 것(테마 메뉴 · 모바일 메뉴의 "화면 효과 끄기" · "커서 효과 끄기" — lib/shell/device)은 여기서 빼요.
 *   설정 화면의 미리보기 판은 그대로 보여요(꾸미는 사람이 결과를 봐야 해서).
 */

import { usePathname } from "next/navigation";
import { useMemo, type RefObject } from "react";
import { readCursor, readScreenFx, type CursorCfg, type ScreenFxCfg } from "@/lib/effects/config";
import { normalizeFx, type PostFx } from "@/lib/fx";
import { useTheme } from "@/components/shell/ThemeProvider";
import { useCursorRest } from "@/lib/shell/cursorRest";
import { useDevicePref } from "@/lib/shell/device";
import { CursorFx } from "./CursorFx";
import { ScreenFx, type FxColors } from "./ScreenFx";

/** 고치는 동안 · 그 밖에 효과를 쉬게 할 때 */
export const OFF_FX: PostFx = { mode: "off" };

const FALLBACK: FxColors = { bg: "#ebe6dd", sf: "#fffdf8", tx: "#1d1b18", ac: "#c4553f" };

/** 지금 보는 테마의 화면 효과 · 커서(옛 테마도 처음 값으로 채워 읽음) */
export function useThemeEffects(): { fx: ScreenFxCfg | null; cursor: CursorCfg | null; colors: FxColors } {
  const t = useTheme();
  const raw = t.current;
  const colors = t.colors ?? FALLBACK;
  const fx = useMemo(() => (raw ? readScreenFx(raw.fx) : null), [raw]);
  const cursor = useMemo(() => (raw ? readCursor(raw.cursor) : null), [raw]);
  return { fx, cursor, colors };
}

/** 글마다의 화면 효과 칸 + 테마 → 그릴 설정(없으면 null) */
export function resolvePostFx(post: PostFx | null | undefined, theme: ScreenFxCfg | null): ScreenFxCfg | null {
  if (!theme) return null;
  const v = normalizeFx(post ?? null);
  if (v.mode === "off") return null;
  if (v.mode === "theme") return theme;
  return {
    ...theme,
    p: v.p ?? "none",
    f: v.f ?? "none",
    amt: v.amt ?? theme.amt,
    speed: v.speed ?? theme.speed,
    col: v.col ?? theme.col,
    c1: v.c1 ?? theme.c1,
    c2: v.c2 ?? theme.c2,
    // 필터 상세(2026-12-08): 글에서 고른 칸만 글의 것, 나머지는 테마 것
    crt: v.crt ?? theme.crt,
    crt_mode: v.crt_mode ?? theme.crt_mode,
    crt_len: v.crt_len ?? theme.crt_len,
    crt_gap: v.crt_gap ?? theme.crt_gap,
    sig_amt: v.sig_amt ?? theme.sig_amt,
    sig_len: v.sig_len ?? theme.sig_len,
    sig_gap: v.sig_gap ?? theme.sig_gap,
    tb_n: v.tb_n ?? theme.tb_n,
    tb_mouse: v.tb_mouse ?? theme.tb_mouse,
    tb_col: v.tb_col ?? theme.tb_col,
    tb_c: v.tb_c ?? theme.tb_c,
  };
}

export function GlobalCursor() {
  const pathname = usePathname() ?? "/";
  const { cursor, colors } = useThemeEffects();
  const off = useDevicePref("cursorOff");
  const rest = useCursorRest(pathname);
  const here = !off && !rest && cursor && (cursor.scope === "all" || pathname === "/");
  return <CursorFx cfg={here ? cursor : null} colors={colors} />;
}

export function HomeFx({ host }: { host: RefObject<HTMLElement | null> }) {
  const { fx, colors } = useThemeEffects();
  const off = useDevicePref("fxOff");
  return <ScreenFx cfg={off ? null : fx} colors={colors} where="home" host={host} />;
}

/**
 * 글 화면의 화면 효과. `front` = 늘 글 칸 앞에 그려요 — 페어틀 · 프로필처럼 화면 가득 그림 · 색 판을 까는 화면은
 * 테마의 "뒤에" 층이면 판에 가려 효과가 안 보였어요(2026-12-07 "페어형 · 프로필형은 화면 효과를 넣어도 반영 안 됨").
 * 앞 층도 누르기는 그대로 통과해요(screenFx.module.css — pointer-events 없음).
 * `calm` = 고치는 동안(입자만 · 흔드는 필터는 쉼).
 */
export function PageFx({ fx: post, host, front, calm }: { fx: PostFx | null | undefined; host?: RefObject<HTMLElement | null>; front?: boolean; calm?: boolean }) {
  const { fx, colors } = useThemeEffects();
  const off = useDevicePref("fxOff");
  const cfg = useMemo(() => {
    let c = off ? null : resolvePostFx(post, fx);
    if (c && front) c = { ...c, layer: "front" };
    // calm = 고치는 동안: 입자는 보여 주고(고른 효과를 바로 보게) 화면을 흔드는 필터만 쉬어요
    if (c && calm) c = { ...c, f: "none" };
    return c;
  }, [post, fx, off, front, calm]);
  return <ScreenFx cfg={cfg} colors={colors} where="page" host={host} />;
}
