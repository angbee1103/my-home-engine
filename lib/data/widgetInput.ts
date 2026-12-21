/**
 * 위젯 서랍 · 컬러 세트의 값 검사와 계산 — 가짜 문(lib/data/fake/widgets.ts)과 서버 문(lib/server/doors/widgets.ts)이 같이 써요
 * (25 문서 7장 1번 "규칙을 두 번 쓰지 않아요" · D10-B10). 두 문은 "줄을 어디서 읽고 어디에 쓰나"만 달라요.
 */

import { COLOR_SETS, WIDGET_NAME_MAX } from "@/lib/config/limits";
import { cleanName } from "@/lib/text/names";
import { checkColors, type WidgetColors } from "@/lib/widgets/colors";
import { cfgImages } from "@/lib/widgets/content";
import { guestCfg } from "@/lib/widgets/guestCfg";
import { clampWidth, isKind, KINDS, mobileDefault, safeLayout } from "@/lib/widgets/kinds";
import type { Fail, WidgetItem, WidgetPlace, WidgetRow, WidgetView } from "./types";

/** 바탕화면 자리의 끝(px) — 터무니없는 값을 막아요(화면 밖으로 영영 사라지지 않게) */
export const POS_MAX = 6000;

const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", fields });

/** 화면에 주는 위젯 한 줄 — 주인 쪽(full)이 아니면 안 설정을 GUEST_CFG 표의 칸만(X1-07 · D9 5-1 3번) */
export function widgetItem(w: WidgetRow, full: boolean, view?: WidgetView): WidgetItem {
  const { deleted_at: _a, deleted_by: _b, ...rest } = w;
  void _a;
  void _b;
  const out: WidgetItem = { ...rest, cfg: full ? w.cfg : guestCfg(w.kind, w.cfg) };
  if (view) out.view = view;
  return out;
}

export function cleanWidgetName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const n = cleanName(raw);
  if (!n || [...n].length > WIDGET_NAME_MAX) return null;
  return n;
}

/** 새 위젯 꺼내기의 값 — 종류 · 레이아웃(넣어 둔 채로 만들어요) */
export function checkNewWidget(input: unknown): { ok: true; kind: WidgetRow["kind"]; layout: string } | Fail {
  const o = input as { kind?: unknown; layout?: unknown } | null;
  if (!o || !isKind(o.kind)) return invalid("kind");
  const layouts = KINDS[o.kind].layouts;
  if (o.layout !== undefined && layouts.length > 0 && !layouts.some((l) => l.key === o.layout)) return invalid("layout");
  return { ok: true, kind: o.kind, layout: safeLayout(o.kind, o.layout) };
}

/** 새 위젯 한 줄(넣어 둔 채로 · 처음 이름 = 종류 이름 · 처음 폭 = 종류의 폭) */
export function newWidgetRow(id: string, theme: string, kind: WidgetRow["kind"], layout: string, ord: { z: number; mobile: number }, now: string): WidgetRow {
  return {
    id,
    theme_id: theme,
    kind,
    layout,
    name: KINDS[kind].label,
    out: false,
    x: 0,
    y: 0,
    w: KINDS[kind].width,
    z: ord.z,
    color_mode: "follow",
    colors: null,
    on_mobile: mobileDefault(kind),
    mobile_ord: ord.mobile,
    cfg: {},
    cfg_v: 1,
    created_at: now,
    deleted_at: null,
    deleted_by: null,
  };
}

/** 다음 겹침 차례 · 모바일 차례(그 테마의 지우지 않은 위젯 가운데 가장 큰 값 + 1) */
export function nextOrd(rows: readonly Pick<WidgetRow, "z" | "mobile_ord">[]): { z: number; mobile: number } {
  return { z: Math.max(0, ...rows.map((w) => w.z)) + 1, mobile: Math.max(0, ...rows.map((w) => w.mobile_ord)) + 1 };
}

/** 복제 이름 — 같은 테마면 "○○ 복사" · 다른 테마에서 가져오면 그 이름 그대로(WIDGET_NAME_MAX에서 자름) */
export function copiedName(src: string, sameTheme: boolean): string {
  const base = sameTheme ? `${src} 복사` : src;
  return [...base].length > WIDGET_NAME_MAX ? [...base].slice(0, WIDGET_NAME_MAX).join("") : base;
}

export type WidgetPatch = { name?: unknown; layout?: unknown; color_mode?: unknown; colors?: unknown };

/** 이름 · 레이아웃 · 색(서랍을 연 동안 · 누르는 때 바로 저장) — 바뀔 칸만 돌려줘요 */
export function checkWidgetPatch(w: WidgetRow, patch: WidgetPatch | null | undefined): { ok: true; next: Partial<WidgetRow> } | Fail {
  if (!patch || typeof patch !== "object") return invalid("patch");
  if (!isKind(w.kind)) return invalid("patch");
  const next: Partial<WidgetRow> = {};
  if (patch.name !== undefined) {
    const n = cleanWidgetName(patch.name);
    if (!n) return invalid("name");
    next.name = n;
  }
  if (patch.layout !== undefined) {
    const list = KINDS[w.kind].layouts;
    if (list.length === 0 || typeof patch.layout !== "string" || !list.some((l) => l.key === patch.layout)) return invalid("layout");
    next.layout = patch.layout;
    // 흐르는 공지: 모양을 바꾸면 글자 크기 · 글꼴 · 기울기는 그 모양의 처음 값으로(시안 8-13 — 모양마다 처음 값이 달라요 · F18 ②)
    if (w.kind === "notice" && patch.layout !== w.layout && Object.keys(w.cfg).length) next.cfg = { ...w.cfg, rot: null, fs: null, font: null };
  }
  if (patch.color_mode !== undefined) {
    if (patch.color_mode !== "follow" && patch.color_mode !== "custom") return invalid("color_mode");
    next.color_mode = patch.color_mode;
  }
  if (patch.colors !== undefined) {
    const c = patch.colors === null ? null : checkColors(patch.colors);
    if (patch.colors !== null && !c) return invalid("colors");
    next.colors = c;
  }
  const mode = next.color_mode ?? w.color_mode;
  const colors = next.colors !== undefined ? next.colors : w.colors;
  if (mode === "custom" && !colors) return invalid("colors");
  return { ok: true, next };
}

export function placeOf(w: WidgetRow): WidgetPlace {
  return { id: w.id, out: w.out, x: w.x, y: w.y, w: w.w, z: w.z, on_mobile: w.on_mobile, mobile_ord: w.mobile_ord };
}

function int(v: unknown, lo: number, hi: number): number | null {
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  return Math.round(Math.max(lo, Math.min(hi, v)));
}

/**
 * 배치 저장의 값 — 이 테마 위젯(mine — 지우지 않은 것)의 자리만 받아요.
 * 모르는 위젯 번호 · 다른 테마의 위젯 · 같은 번호 두 번 · 모양이 틀린 칸이 하나라도 있으면 통째로 null(거절).
 * changed = 저장 전 배치와 다른 칸이 있나(없으면 저장 · 지난 배치 쌓기를 안 해요)
 */
export function checkPlaces(mine: readonly WidgetRow[], places: unknown): { clean: WidgetPlace[]; before: WidgetPlace[]; changed: boolean } | null {
  if (!Array.isArray(places)) return null;
  const clean: WidgetPlace[] = [];
  const seen = new Set<string>();
  for (const raw of places) {
    if (!raw || typeof raw !== "object") return null;
    const p = raw as Record<string, unknown>;
    const w = mine.find((x) => x.id === p.id);
    if (!w || seen.has(w.id) || !isKind(w.kind)) return null;
    seen.add(w.id);
    const x = int(p.x, 0, POS_MAX);
    const y = int(p.y, 0, POS_MAX);
    const wd = int(p.w, 0, POS_MAX);
    const z = int(p.z, 0, 100000);
    const mo = int(p.mobile_ord, 0, 100000);
    if (x === null || y === null || wd === null || z === null || mo === null || typeof p.out !== "boolean" || typeof p.on_mobile !== "boolean") return null;
    clean.push({ id: w.id, out: p.out, x, y, w: clampWidth(w.kind, wd), z, on_mobile: KINDS[w.kind].mobileNever ? false : p.on_mobile, mobile_ord: mo });
  }
  const before = mine.map(placeOf);
  const changed = clean.some((c) => {
    const b = before.find((x) => x.id === c.id)!;
    return JSON.stringify(b) !== JSON.stringify(c);
  });
  return { clean, before, changed };
}

/**
 * [지금 색 저장]의 이름 — 이름을 안 주면 "내 세트 N"(시안 8-27 · 비어 있는 가장 작은 N) · 같은 이름이면 덮어써요.
 * 돌려주는 값: 이름 · 틀리면 null
 */
export function colorSetName(raw: unknown, taken: readonly string[]): string | null {
  if (raw === undefined || raw === "") {
    let n = taken.length + 1;
    while (taken.includes(`내 세트 ${n}`)) n++;
    return `내 세트 ${n}`;
  }
  const name = typeof raw === "string" ? cleanName(raw) : "";
  if (!name || [...name].length > COLOR_SETS.name) return null;
  return name;
}

export function checkSetColors(raw: unknown): WidgetColors | null {
  return checkColors(raw);
}

/**
 * 위젯을 영구 삭제할 때 그 위젯에 붙은 그림(files.widget_id)을 어떻게 할지(B11 · Z32) — 가짜 문 · 서버 문이 같이 써요.
 * 복제한 위젯 · 다른 테마에서 가져온 위젯은 같은 그림을 같이 가리켜요(D10-B10 153). 그래서 남은 위젯(다른 테마 · 휴지통의 위젯 포함)이
 * 그 그림을 쓰면 그 위젯으로 옮겨 적고(keep → 그 위젯 번호), 아무도 안 쓰면 지워요(drop).
 */
export function widgetFilesAfterPurge(fileIds: readonly string[], others: readonly Pick<WidgetRow, "id" | "kind" | "cfg">[]): { keep: Map<string, string>; drop: string[] } {
  const users = new Map<string, string>();
  for (const w of others) for (const ref of cfgImages(w.kind, w.cfg)) if ("file" in ref && !users.has(ref.file)) users.set(ref.file, w.id);
  const keep = new Map<string, string>();
  const drop: string[] = [];
  for (const id of fileIds) {
    const u = users.get(id);
    if (u) keep.set(id, u);
    else drop.push(id);
  }
  return { keep, drop };
}
