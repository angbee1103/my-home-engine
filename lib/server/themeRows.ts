import "server-only";
import type { ColorSetRow, LayoutHistoryRow, ThemeRow, WidgetRow } from "@/lib/data/types";
import type { Tx } from "./db";

/**
 * 테마 · 위젯 · 지난 배치 · 컬러 세트의 DB 줄 ↔ 코드의 형(B10 · 0009). 칸 이름은 형 그대로예요.
 * 비어 있는 칸(null)은 형에서 "칸 없음"으로 돌려줘요(가짜 자료의 줄과 같은 모양 — 커서 · 아이콘 크기 · 바탕 맞춤 · 곡 그림).
 */

type Raw = Record<string, unknown>;
const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v));

export function toTheme(r: Raw): ThemeRow {
  const row: ThemeRow = {
    id: r.id as string,
    name: r.name as string,
    ord: Number(r.ord),
    colors: r.colors as ThemeRow["colors"],
    font: r.font as ThemeRow["font"],
    shadow: r.shadow as ThemeRow["shadow"],
    wall: r.wall as ThemeRow["wall"],
    fx: r.fx as ThemeRow["fx"],
    bgm: r.bgm as ThemeRow["bgm"],
    sfx: r.sfx as ThemeRow["sfx"],
    sfx_file: (r.sfx_file as ThemeRow["sfx_file"]) ?? null,
    v: 1,
  };
  if (r.icon_size !== null && r.icon_size !== undefined) row.icon_size = Number(r.icon_size);
  if (r.cursor !== null && r.cursor !== undefined) row.cursor = r.cursor as ThemeRow["cursor"];
  return row;
}

/** 테마 한 줄을 통째로 넣거나(같은 번호면) 바꿔요 — 문이 검사한 값만 와요 */
export async function writeTheme(tx: Tx, t: ThemeRow, now: Date): Promise<void> {
  const j = (v: unknown) => (v === undefined || v === null ? null : tx.json(v as never));
  await tx`
    insert into app.themes (id, name, ord, colors, font, shadow, wall, icon_size, fx, cursor, bgm, sfx, sfx_file, v, updated_at)
    values (${t.id}, ${t.name}, ${t.ord}, ${j(t.colors)}, ${j(t.font)}, ${t.shadow}, ${j(t.wall)}, ${t.icon_size ?? null}, ${j(t.fx)}, ${j(t.cursor)},
            ${j(t.bgm)}, ${t.sfx}, ${j(t.sfx_file)}, ${t.v}, ${now}::timestamptz)
    on conflict (id) do update set
      name = excluded.name, ord = excluded.ord, colors = excluded.colors, font = excluded.font, shadow = excluded.shadow, wall = excluded.wall,
      icon_size = excluded.icon_size, fx = excluded.fx, cursor = excluded.cursor, bgm = excluded.bgm, sfx = excluded.sfx,
      sfx_file = excluded.sfx_file, v = excluded.v, updated_at = excluded.updated_at`;
}

export function toWidget(r: Raw): WidgetRow {
  return {
    id: r.id as string,
    theme_id: r.theme_id as string,
    kind: r.kind as WidgetRow["kind"],
    layout: r.layout as string,
    name: r.name as string,
    out: r.out === true,
    x: Number(r.x),
    y: Number(r.y),
    w: Number(r.w),
    z: Number(r.z),
    color_mode: r.color_mode as WidgetRow["color_mode"],
    colors: (r.colors as WidgetRow["colors"]) ?? null,
    on_mobile: r.on_mobile === true,
    mobile_ord: Number(r.mobile_ord),
    cfg: (r.cfg as WidgetRow["cfg"]) ?? {},
    cfg_v: 1,
    created_at: iso(r.created_at),
    deleted_at: r.deleted_at ? iso(r.deleted_at) : null,
    deleted_by: (r.deleted_by as string | null) ?? null,
  };
}

/** 위젯 한 줄 넣기(새 위젯 · 복제 · 테마 복사) */
export async function insertWidget(tx: Tx, w: WidgetRow, now: Date): Promise<void> {
  await tx`
    insert into app.widgets (id, theme_id, kind, layout, name, out, x, y, w, z, color_mode, colors, on_mobile, mobile_ord, cfg, cfg_v, created_at, updated_at)
    values (${w.id}, ${w.theme_id}, ${w.kind}, ${w.layout}, ${w.name}, ${w.out}, ${w.x}, ${w.y}, ${w.w}, ${w.z}, ${w.color_mode},
            ${w.colors ? tx.json(w.colors as never) : null}, ${w.on_mobile}, ${w.mobile_ord}, ${tx.json(w.cfg as never)}, ${w.cfg_v},
            ${w.created_at}::timestamptz, ${now}::timestamptz)`;
}

export function toLayout(r: Raw): LayoutHistoryRow {
  return { id: r.id as string, theme_id: r.theme_id as string, saved_at: iso(r.saved_at), items: (r.items as LayoutHistoryRow["items"]) ?? [] };
}

export function toColorSet(r: Raw): ColorSetRow {
  return { id: r.id as string, name: r.name as string, colors: r.colors as ColorSetRow["colors"], ord: Number(r.ord) };
}
