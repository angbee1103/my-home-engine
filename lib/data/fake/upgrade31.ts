import type { FakeDb } from "../types";
import { readThemePics } from "@/lib/widgets/f18Cfg";
import { withPics, type ThemePics } from "../themePics";

/**
 * 가짜 자료 30 → 31(B12 확인 뒤 고침 · D10-B12 190 · 193 — DB 변경 0012와 같은 일).
 *
 * ① 스티커 보관함을 테마마다: 있던 보관함(하나)을 **모든 테마에 한 벌씩** — 대표 테마는 원래 줄(번호 그대로 · 캘린더 날짜 스티커가 가리킴),
 *    다른 테마는 같은 그림 파일을 가리키는 새 줄(번호 = 원래 번호 + "-" + 테마 번호). 다른 테마에 붙인 스티커는 그 테마의 새 줄로 옮겨요.
 * ② 테마 위젯 사진을 모든 테마 위젯이 같이: 위젯마다 다르던 사진을 하나로 모아요(테마 칸마다 뒤에 있는 위젯의 것 · 있는 테마의 칸만).
 */
export function upgradeTo31(x: FakeDb): FakeDb {
  const themes = [...x.themes].sort((a, b) => a.ord - b.ord || (a.id < b.id ? -1 : 1));
  const main = themes.some((t) => t.id === x.home_public.main_theme) ? x.home_public.main_theme : themes[0]?.id;
  type Old = Omit<FakeDb["stickers"][number], "theme_id"> & { theme_id?: string };
  const old = x.stickers as Old[];
  let stickers: FakeDb["stickers"] = [];
  let placed = x.placed_stickers;
  if (main) {
    // 테마 칸이 없는 줄만 옛 보관함이에요(그 앞 걸음이 이번 모양으로 넣은 예시 스티커는 이미 테마가 있어요)
    const isOld = (s: Old) => s.theme_id === undefined;
    const base = old.map((s) => ({ ...s, theme_id: s.theme_id ?? main }));
    const oldIds = new Set(old.filter(isOld).map((s) => s.id));
    const copyId = (sid: string, tid: string) => `${sid}-${tid}`;
    const copies = themes
      .filter((t) => t.id !== main)
      .flatMap((t) => base.filter((s) => oldIds.has(s.id) && !old.some((o) => o.id === copyId(s.id, t.id))).map((s) => ({ ...s, id: copyId(s.id, t.id), theme_id: t.id })));
    stickers = [...base, ...copies];
    placed = placed.map((p) => (p.theme_id !== main && oldIds.has(p.sticker_id) ? { ...p, sticker_id: copyId(p.sticker_id, p.theme_id) } : p));
  } else {
    stickers = [];
    placed = [];
  }
  const live = new Set(themes.map((t) => t.id));
  const merged: ThemePics = {};
  for (const w of x.widgets) {
    if (w.kind !== "theme" || !w.cfg || typeof w.cfg !== "object") continue;
    for (const [k, v] of Object.entries(readThemePics((w.cfg as { pics?: unknown }).pics))) if (live.has(k)) merged[k] = v;
  }
  const has = Object.keys(merged).length > 0;
  const widgets = x.widgets.map((w) => (w.kind === "theme" && (has || (w.cfg && "pics" in w.cfg)) ? { ...w, cfg: withPics(w.cfg ?? {}, merged) } : w));
  return { ...x, v: 31, stickers, placed_stickers: placed, widgets };
}
