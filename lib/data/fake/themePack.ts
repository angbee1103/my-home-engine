/**
 * 가짜 문 — 테마 팩 내보내기 · 가져오기(F20 ② · D5 5장 · 9장 · 15장 G · D7 K1 · K2).
 *
 * 누가: 주인 · "테마 · 꾸미기"를 맡은 공동 작성자(theme.manage) — 그 밖은 거절(시험 door-f20b).
 *
 * theme_export(테마) → 팩 자료(lib/pack/themePack exportPack) + 넣을 파일 목록. 화면이 파일을 받아 zip으로 묶어요
 *   (진짜 서버는 서버가 묶어 내려줘요 — 백엔드). 넣는 파일은 **꾸밈 파일(공개 통)만**: 앨범 글 사진 · 글 사진 · 영상은 빠져요.
 *   주소(배너 · 공지 링크) · 게시판 연결 · 디데이 · 모든 테마가 같이 쓰는 기록은 빠져요(D5 5-2 · 시험).
 *
 * theme_import({ data, title, files }) — files = { 팩 안 번호: 내가 막 올린 임시 파일 번호 }.
 *   화면은 팩을 열어 겉봉 · 크기 · 지문 · 진짜 내용을 먼저 보고(lib/media/zipRead · sniff) 파일을 하나씩 올린 뒤 이 문을 불러요.
 *   문은 다시 봐요: 권한 · 테마 수 끝 · 파일은 **내가 올린 아직 안 붙은 것만**(남의 파일 · 글 사진 번호를 끼우면 그 칸이 빠짐) ·
 *   종류(그림 / 글꼴 / 소리)가 맞는 것만 · 모든 칸은 readPackData가 다시 다듬음. 사람 쪽 칸(역할 · 맡기기 · 가입 · 손님에게 보이기)은
 *   읽는 함수에 없어서 떨어져 나가요(D5 2장 4번).
 *   **늘 새 테마 하나로 더해요** — 있던 테마 · 대표 테마는 그대로(D5 5-1 · 11장 1번). 같은 이름이면 뒤에 2.
 *   쓴 파일은 꾸밈 파일로 · 스티커 그림은 보관함에(보관함이 꽉 차면 그 스티커와 붙인 자리는 빼고 알림).
 */

import { can, isOk } from "@/lib/auth/can";
import { CAL_LIMITS, IMG_TYPES, SFX_FILE, THEMES_MAX } from "@/lib/config/limits";
import { exportPack, freeName, readPackData, type PackFileKind, type ThemeExport, type ThemeImported } from "@/lib/pack/themePack";
import type { Fail, PlacedStickerRow, Result, StickerRow, ThemeRow, WidgetRow } from "../types";
import { FORBIDDEN, NOT_FOUND } from "./read";
import { getDb, mutate } from "./store";
import { stickerName } from "../stickerInput";
import { sharedThemePics, withPics } from "../themePics";
import { readThemePics } from "@/lib/widgets/f18Cfg";
import { currentViewer } from "./targets";

const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", fields });
const IMAGE: readonly string[] = IMG_TYPES;
const FONT: readonly string[] = ["font/woff2", "font/ttf"];
const SFX: readonly string[] = SFX_FILE.types;
const kindOfType = (t: string): PackFileKind | null => (IMAGE.includes(t) ? "image" : FONT.includes(t) ? "font" : SFX.includes(t) ? "sfx" : null);

function newId(prefix: string): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return `${prefix}-${crypto.randomUUID()}`;
  } catch {
    /* 예비 길로 */
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}


export async function theme_export(themeId: unknown): Promise<Result<ThemeExport>> {
  const d = getDb();
  if (!isOk(can(currentViewer(d), "theme.manage"))) return FORBIDDEN;
  const t = typeof themeId === "string" ? d.themes.find((x) => x.id === themeId) : undefined;
  if (!t) return NOT_FOUND;
  const fileOk = (id: string) => {
    const f = d.files.find((x) => x.id === id);
    return f && f.state === "decor" ? kindOfType(f.type) : null;
  };
  const out = exportPack({ theme: t, widgets: d.widgets, placed: d.placed_stickers, stickers: d.stickers, fileOk });
  const files = out.files.map((x) => {
    const f = d.files.find((y) => y.id === x.fileId)!;
    return { ...x, type: f.type, name: f.name };
  });
  return { ok: true, data: structuredClone({ data: out.data, title: t.name, files, dropped: out.dropped }) };
}

export type ThemeImportInput = { data: unknown; title?: unknown; files?: unknown };

export async function theme_import(input: ThemeImportInput): Promise<Result<ThemeImported>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!isOk(can(v, "theme.manage")) || v.id === null) return FORBIDDEN;
  if (d.themes.length >= THEMES_MAX) return { ok: false, error: "blocked", reason: "theme_full" };
  const map = input.files && typeof input.files === "object" && !Array.isArray(input.files) ? (input.files as Record<string, unknown>) : {};
  // 팩 번호 → 이 홈의 파일: 내가 올린 아직 안 붙은 파일만 · 종류가 그림 / 글꼴 / 소리인 것만
  const resolve = (packId: string) => {
    const fid = map[packId];
    if (typeof fid !== "string") return null;
    const f = d.files.find((x) => x.id === fid);
    if (!f || f.state !== "temp" || f.owner_id !== v.id) return null;
    const kind = kindOfType(f.type);
    return kind ? { id: f.id, kind } : null;
  };
  const title = typeof input.title === "string" ? input.title : "";
  const r = readPackData(input.data, resolve, title);
  if (!r) return invalid("data");
  const notes = [...r.notes];
  const now = new Date().toISOString();
  const themeId = newId("t");
  const used = new Set<string>();
  const collect = (x: unknown) => {
    if (Array.isArray(x)) x.forEach(collect);
    else if (x && typeof x === "object") {
      const o = x as Record<string, unknown>;
      if (typeof o.file === "string") used.add(o.file);
      Object.values(o).forEach(collect);
    }
  };
  const saved = mutate((db) => {
    const theme: ThemeRow = { ...structuredClone(r.theme), id: themeId, name: freeName(r.theme.name, db.themes.map((x) => x.name)), ord: Math.max(0, ...db.themes.map((x) => x.ord)) + 1 };
    db.themes.push(theme);
    collect(theme);
    // 테마 위젯 사진은 모든 테마 위젯이 같이(D10-B12 193) — 팩의 "이 테마" 사진을 같이 쓰는 묶음의 새 테마 칸에 넣어요
    const shared = sharedThemePics(db.widgets);
    let packPic: unknown = undefined;
    for (const w of r.widgets) {
      const cfg = structuredClone(w.cfg);
      if (w.kind === "theme") {
        const pics = cfg.pics && typeof cfg.pics === "object" ? (cfg.pics as Record<string, unknown>) : {};
        if (pics.self && packPic === undefined) packPic = pics.self;
        cfg.pics = {};
      }
      const row: WidgetRow = { ...structuredClone(w), cfg, id: newId("w"), theme_id: themeId, created_at: now, deleted_at: null, deleted_by: null };
      db.widgets.push(row);
      collect(row.cfg);
    }
    if (packPic) collect(packPic);
    const pics = packPic ? { ...shared, ...readThemePics({ [themeId]: packPic }) } : shared;
    if (db.widgets.some((w) => w.kind === "theme" && w.theme_id === themeId)) for (const w of db.widgets) if (w.kind === "theme") w.cfg = withPics(w.cfg ?? {}, pics);
    // 스티커 그림 → 새 테마의 보관함(테마마다 — D10-B12 190 · 꽉 차면 빼고 알림)
    const made = new Map<string, string>();
    let lost = 0;
    for (const s of r.stickers) {
      const box = db.stickers.filter((x) => x.theme_id === themeId);
      if (box.length >= CAL_LIMITS.stickers) {
        lost++;
        continue;
      }
      const row: StickerRow = { id: newId("s"), theme_id: themeId, img: s.img, name: s.name || stickerName(box.length), ord: Math.max(0, ...box.map((x) => x.ord)) + 1, created_at: now };
      db.stickers.push(row);
      made.set(s.id, row.id);
      const f = db.files.find((x) => x.id === s.img.file);
      if (f) Object.assign(f, { state: "decor", sticker_id: row.id, post_id: null, draft_id: null });
    }
    for (const p of r.placed) {
      const sid = made.get(p.sticker);
      if (!sid) continue;
      const row: PlacedStickerRow = { id: newId("ps"), theme_id: themeId, sticker_id: sid, x: p.x, y: p.y, w: p.w, rot: p.rot, flip: p.flip, z: p.z, created_at: now };
      db.placed_stickers.push(row);
    }
    if (lost) notes.push({ kind: "stickers", n: lost });
    // 쓴 파일은 꾸밈 파일로(공개 통)
    for (const id of used) {
      const f = db.files.find((x) => x.id === id);
      if (f && f.state === "temp" && f.owner_id === v.id) Object.assign(f, { state: "decor", post_id: null, draft_id: null, widget_id: null });
    }
    return theme;
  });
  return { ok: true, data: structuredClone({ theme: saved, notes }) };
}
