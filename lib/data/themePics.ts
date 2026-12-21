import { readThemePics, type PicCfg } from "@/lib/widgets/f18Cfg";
import type { WidgetRow } from "./types";

/**
 * 테마 위젯의 미리보기 카드 · 동그라미 사진 — **모든 테마의 테마 위젯이 같이 써요**(확정 2026-12-13 · D10-B12 193).
 *
 * 사진은 지금처럼 위젯 안 설정(cfg.pics = { 테마 번호: 사진 + 보이는 모양 })에 두되, 바꾸는 문(widget_cfg · 위젯 만들기 · 테마 팩 가져오기)이
 * **모든 테마 위젯(휴지통에 간 것까지)에 같은 묶음**을 적어요. 그래서 어느 테마의 테마 위젯에서 바꿔도 다른 테마의 테마 위젯에 같이 보여요.
 * 사진 파일은 처음 넣은 위젯에 붙어 있고, 그 위젯을 영구 삭제하면 같은 사진을 쓰는 다른 위젯으로 옮겨 적어요(widgetFilesAfterPurge — 전과 같음).
 * 손님 쪽에게는 전과 같이 view.theme_pics(읽을 수 있는 사진만)로만 가요.
 */
export type ThemePics = Record<string, PicCfg>;

/**
 * 지금 같이 쓰는 사진 묶음 — 사진 칸이 있는 테마 위젯 하나(번호 차례 첫째)의 것. 바꾸는 문이 늘 모두에 같이 적어서 어느 것이든 같아요
 * (옛 자료가 섞인 경우는 0012 · 가짜 자료 31판이 한 번 모아 둬요).
 */
export function sharedThemePics(widgets: readonly Pick<WidgetRow, "id" | "kind" | "cfg">[]): ThemePics {
  const top = widgets
    .filter((w) => w.kind === "theme" && w.cfg && typeof w.cfg === "object" && "pics" in w.cfg)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[0];
  return top ? readThemePics((top.cfg as { pics?: unknown }).pics) : {};
}

/** 테마 위젯 설정에 같이 쓰는 사진 묶음을 넣은 것(다른 칸은 그대로) */
export function withPics(cfg: Record<string, unknown>, pics: ThemePics): Record<string, unknown> {
  return { ...cfg, pics: structuredClone(pics) };
}

/** 있는 테마의 칸만 남긴 사진 묶음(지운 테마의 사진은 버려요) */
export function livePics(pics: ThemePics, themeIds: ReadonlySet<string>): ThemePics {
  const out: ThemePics = {};
  for (const [k, v] of Object.entries(pics)) if (themeIds.has(k)) out[k] = v;
  return out;
}
