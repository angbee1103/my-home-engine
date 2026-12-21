/**
 * 가짜 문 — 테마 만들기 · 지우기(F18 ① 테마 위젯 › 테마 탭 · R4-54 ① "둘 다 두고 말 · 규칙만 맞춤" — 제어판 12-1(F20)도 같은 문을 써요).
 *
 * 누가: 주인 · "테마 · 꾸미기"를 맡은 공동 작성자(can "theme.manage"). 그 밖은 "권한 없음".
 * - theme_copy = [+ 지금 홈을 새 테마로] — 고른 테마(지금 보고 있는 것)의 한 벌을 그대로 복사해요:
 *   색 · 글꼴 · 그림자 · 바탕 · 효과 · 브금 · 효과음 + 그 테마의 위젯 전부(꺼낸 것 · 넣어 둔 것 · 자리 · 크기 · 색 · 안 설정).
 *   그 테마에 붙인 스티커(F19)도 같이 베껴요. 지난 배치 · 휴지통에 간 위젯은 안 따라가요(D5 5-2와 같은 생각). 모든 테마가 같이 쓰는 기록(일정 · 디데이 …)은 원래 하나라 복사할 것이 없어요.
 * - theme_delete = 대표 테마는 못 지워요 · 하나만 남으면 못 지워요(시안 8-21 · 12-1 · R4-02). 지우면 그 테마의 위젯 · 지난 배치 · 붙인 스티커도 같이 지워요.
 *   화면은 "묻기 → 숨김 → 알림 + [되돌리기]"(D4 3-1 나 갈래) — 알림이 사라질 때 이 문을 불러요.
 */

import { can, isOk } from "@/lib/auth/can";
import { THEMES_MAX } from "@/lib/config/limits";
import { copyName } from "../themeInput";
import type { Result, ThemeRow, WidgetRow } from "../types";
import { dropStickerFiles } from "./calendar";
import { FORBIDDEN, NOT_FOUND } from "./read";
import { getDb, mutate } from "./store";
import { currentViewer } from "./targets";

function newId(prefix: string): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return `${prefix}-${crypto.randomUUID()}`;
  } catch {
    /* 예비 길로 */
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export { copyName } from "../themeInput";

export async function theme_copy(fromId: unknown): Promise<Result<ThemeRow>> {
  const d = getDb();
  if (!isOk(can(currentViewer(d), "theme.manage"))) return FORBIDDEN;
  const from = typeof fromId === "string" ? d.themes.find((t) => t.id === fromId) : undefined;
  if (!from) return NOT_FOUND;
  if (d.themes.length >= THEMES_MAX) return { ok: false, error: "blocked", reason: "theme_full" };
  const id = newId("t");
  const now = new Date().toISOString();
  const saved = mutate((db) => {
    const row: ThemeRow = {
      ...structuredClone(from),
      id,
      name: copyName(from.name, db.themes.map((t) => t.name)),
      ord: Math.max(0, ...db.themes.map((t) => t.ord)) + 1,
    };
    db.themes.push(row);
    const copies: WidgetRow[] = db.widgets
      .filter((w) => w.theme_id === from.id && w.deleted_at === null)
      .map((w) => ({ ...structuredClone(w), id: newId("w"), theme_id: id, created_at: now }));
    db.widgets.push(...copies);
    // 스티커 보관함(테마마다 — D10-B12 190)은 새 번호로(같은 그림 파일을 같이 가리켜요) · 붙인 스티커는 새 보관함 줄을 가리키게 베껴요(192)
    const map = new Map<string, string>();
    const box = db.stickers
      .filter((s) => s.theme_id === from.id)
      .map((s) => {
        const sid = newId("s");
        map.set(s.id, sid);
        return { ...structuredClone(s), id: sid, theme_id: id, created_at: now };
      });
    db.stickers.push(...box);
    const placed = db.placed_stickers
      .filter((p) => p.theme_id === from.id && map.has(p.sticker_id))
      .map((p) => ({ ...p, id: newId("ps"), theme_id: id, sticker_id: map.get(p.sticker_id)!, created_at: now }));
    db.placed_stickers.push(...placed);
    return row;
  });
  return { ok: true, data: structuredClone(saved) };
}

export async function theme_delete(id: unknown): Promise<Result<{ id: string }>> {
  const d = getDb();
  if (!isOk(can(currentViewer(d), "theme.manage"))) return FORBIDDEN;
  const t = typeof id === "string" ? d.themes.find((x) => x.id === id) : undefined;
  if (!t) return NOT_FOUND;
  if (d.home_public.main_theme === t.id) return { ok: false, error: "blocked", reason: "theme_main" };
  if (d.themes.length <= 1) return { ok: false, error: "blocked", reason: "theme_last" };
  mutate((db) => {
    db.themes = db.themes.filter((x) => x.id !== t.id);
    db.widgets = db.widgets.filter((w) => w.theme_id !== t.id);
    db.layout_history = db.layout_history.filter((h) => h.theme_id !== t.id);
    db.placed_stickers = db.placed_stickers.filter((p) => p.theme_id !== t.id);
    // 그 테마의 스티커 보관함도 같이 — 캘린더 날짜에 붙인 것도 떼고, 그림 파일은 다른 테마가 같이 쓰지 않으면 지워요(D10-B12 192)
    const box = db.stickers.filter((s) => s.theme_id === t.id).map((s) => s.id);
    db.stickers = db.stickers.filter((s) => s.theme_id !== t.id);
    db.calendar_stickers = db.calendar_stickers.filter((c) => !box.some((b) => c.sticker === `u:${b}`));
    dropStickerFiles(db, box);
    // 남은 테마 위젯들이 이 테마에 넣어 둔 사진 칸도 지워요(F18 ① 6장)
    for (const w of db.widgets) {
      const pics = w.kind === "theme" && w.cfg && typeof w.cfg === "object" ? (w.cfg as { pics?: Record<string, unknown> }).pics : undefined;
      if (pics && typeof pics === "object" && t.id in pics) delete pics[t.id];
    }
  });
  return { ok: true, data: { id: t.id } };
}
