import "server-only";
import { can, isOk } from "@/lib/auth/can";
import { CAL_LIMITS, IMG_TYPES, SFX_FILE, THEMES_MAX } from "@/lib/config/limits";
import { stickerName } from "@/lib/data/stickerInput";
import { sharedThemePics, withPics } from "@/lib/data/themePics";
import type { PlacedStickerRow, StickerRow, ThemeRow, WidgetRow } from "@/lib/data/types";
import type { ImageRef } from "@/lib/media/refs";
import { exportPack, freeName, readPackData, type PackFileKind, type ThemeExport, type ThemeImported } from "@/lib/pack/themePack";
import { readThemePics } from "@/lib/widgets/f18Cfg";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid } from "../door";
import { adoptAsDecor, lockFile, type LooseFile } from "../files/attach";
import { isIdLike, newId } from "../ids";
import { insertWidget, toTheme, toWidget, writeTheme } from "../themeRows";

/**
 * 서버 문 — 테마 팩 내보내기 · 가져오기(백엔드 B15 ① · D5 5장 · 9장 · 15장 G · D7 K1 · K2 · K11 · K12).
 * 가짜 문(lib/data/fake/themePack.ts)과 같은 규칙 · 같은 답의 모양이에요. 팩을 읽고 다듬는 함수(lib/pack/themePack.ts)도 같이 써요.
 *
 * 누가: 주인 · "테마 · 꾸미기"를 맡은 공동 작성자(theme.manage) — 그 밖은 거절.
 *
 * - theme_export(테마): 팩 자료 + 넣을 꾸밈 파일 목록. 화면이 파일 원본을 잠깐 쓰는 주소로 받아 zip(.theme)으로 묶어요(lib/pack/packFile.ts —
 *   묶는 일은 브라우저가 해요: 팩 한도 PACK_MAX 50MB를 서버 함수의 몸 한도(4.5MB) 안으로 보낼 수 없어서 · D10-B15).
 *   넣는 파일은 **꾸밈 파일(공개 통)만** — 앨범 글 사진 · 글 사진 · 디데이 사진 · 영상은 빠져요. 주소 · 게시판 연결 · 디데이는 빠져요(D5 5-2).
 * - theme_import({ data, title, files }): files = { 팩 안 번호: 내가 막 올린 임시 파일 번호 }. 파일은 공통 올리기 세 걸음을 이미 지났어요
 *   (서버가 진짜 내용 · 위치 정보 · 사본을 봄). 이 문은 다시 봐요: 내가 올린 · 아직 안 붙은 파일만 · 종류가 그림 / 글꼴 / 소리만 ·
 *   모든 칸은 readPackData가 다듬음 · 사람 쪽 칸은 떨어져 나감. **늘 새 테마 하나로 더해요**(대표 · 있던 테마 그대로 · K12).
 *   겉봉의 만든 사람 · 이용 조건 · 받은 곳은 이 문에 오지 않아요(화면이 글자로만 보여 줌 — K11).
 *   알림은 안 만들어요(G18-a).
 */

type Raw = Record<string, unknown>;
const done = <T>(data: T) => ({ ok: true as const, data });
const IMAGE: readonly string[] = IMG_TYPES;
const FONT: readonly string[] = ["font/woff2", "font/ttf"];
const SFX: readonly string[] = SFX_FILE.types;
const kindOfType = (t: string): PackFileKind | null => (IMAGE.includes(t) ? "image" : FONT.includes(t) ? "font" : SFX.includes(t) ? "sfx" : null);
const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v));

const toSticker = (r: Raw): StickerRow => ({ id: r.id as string, theme_id: r.theme_id as string, img: r.img as ImageRef, name: r.name as string, ord: Number(r.ord), created_at: iso(r.created_at) });
const toPlaced = (r: Raw): PlacedStickerRow => ({
  id: r.id as string,
  theme_id: r.theme_id as string,
  sticker_id: r.sticker_id as string,
  x: Number(r.x),
  y: Number(r.y),
  w: Number(r.w),
  rot: Number(r.rot),
  flip: r.flip === true,
  z: Number(r.z),
  created_at: iso(r.created_at),
});

export const theme_export = defineDoor<{ theme: unknown }, ThemeExport>({
  name: "theme_export",
  mode: "read",
  open: "anyone",
  input: (args) => ({ ok: true, value: { theme: args[0] } }),
  run: async (ctx, { theme: id }) => {
    if (!isOk(can(ctx.viewer, "theme.manage"))) return FORBIDDEN;
    if (!isIdLike(id)) return NOT_FOUND;
    const [t] = (await ctx.tx`select * from app.themes where id = ${id}`) as unknown as Raw[];
    if (!t) return NOT_FOUND;
    const theme = toTheme(t);
    const widgets = ((await ctx.tx`select * from app.widgets where theme_id = ${id} and deleted_at is null order by z, id`) as unknown as Raw[]).map(toWidget);
    const stickers = ((await ctx.tx`select id, theme_id, img, name, ord, created_at from app.stickers where theme_id = ${id} order by ord, id`) as unknown as Raw[]).map(toSticker);
    const placed = ((await ctx.tx`select * from app.placed_stickers where theme_id = ${id} order by z, id`) as unknown as Raw[]).map(toPlaced);
    // 이 테마가 가리키는 파일 가운데 꾸밈 파일(공개 통)만 — 한 번에 읽어 둬요
    const ids = new Set<string>();
    const collect = (x: unknown): void => {
      if (Array.isArray(x)) x.forEach(collect);
      else if (x && typeof x === "object") {
        const o = x as Raw;
        if (typeof o.file === "string") ids.add(o.file);
        Object.values(o).forEach(collect);
      }
    };
    collect([theme, widgets.map((w) => w.cfg), stickers.map((s) => s.img)]);
    const files = new Map<string, { type: string; name: string }>();
    if (ids.size) for (const f of (await ctx.tx`select id, type, name from app.files where id = any(${[...ids]}) and state = 'decor'`) as unknown as Raw[]) files.set(f.id as string, { type: f.type as string, name: f.name as string });
    const fileOk = (fid: string) => {
      const f = files.get(fid);
      return f ? kindOfType(f.type) : null;
    };
    const out = exportPack({ theme, widgets, placed, stickers, fileOk });
    return done<ThemeExport>({
      data: out.data,
      title: theme.name,
      files: out.files.map((x) => ({ ...x, type: files.get(x.fileId)!.type, name: files.get(x.fileId)!.name })),
      dropped: out.dropped,
    });
  },
});

export const theme_import = defineDoor<{ data: unknown; title: unknown; files: unknown }, ThemeImported>({
  name: "theme_import",
  mode: "write",
  open: "anyone",
  input: (args) => {
    const o = args[0] && typeof args[0] === "object" && !Array.isArray(args[0]) ? (args[0] as Raw) : {};
    return { ok: true, value: { data: o.data, title: o.title, files: o.files } };
  },
  run: async (ctx, input) => {
    const v = ctx.viewer;
    if (!isOk(can(v, "theme.manage")) || v.id === null) return FORBIDDEN;
    await ctx.tx`select 1 from app.home_public for update`; // 둘이 동시에 가져와도 THEMES_MAX를 넘지 않게
    const themes = ((await ctx.tx`select id, name, ord from app.themes order by ord, id`) as unknown as Raw[]).map((r) => ({ id: r.id as string, name: r.name as string, ord: Number(r.ord) }));
    if (themes.length >= THEMES_MAX) return { ok: false, error: "blocked", reason: "theme_full" };
    // 팩 번호 → 이 홈의 파일: 내가 올린 아직 안 붙은 파일만 · 종류가 그림 / 글꼴 / 소리인 것만(붙잡아 둬요 — 둘이 같은 파일을 동시에 못 붙이게)
    const map = input.files && typeof input.files === "object" && !Array.isArray(input.files) ? (input.files as Raw) : {};
    const mine = new Map<string, { file: LooseFile; kind: PackFileKind }>();
    for (const [packId, fid] of Object.entries(map).slice(0, 400)) {
      if (!isIdLike(fid) || packId.length > 20) continue;
      const f = await lockFile(ctx.tx, fid);
      const kind = f ? kindOfType(f.type) : null;
      if (f && kind && f.state === "temp" && f.owner_id === v.id) mine.set(packId, { file: f, kind });
    }
    const resolve = (packId: string) => {
      const m = mine.get(packId);
      return m ? { id: m.file.id, kind: m.kind } : null;
    };
    const title = typeof input.title === "string" ? input.title : "";
    const r = readPackData(input.data, resolve, title);
    if (!r) return invalid("data");
    const notes = [...r.notes];
    const at = ctx.now.toISOString();
    const themeId = newId();
    const used = new Set<string>();
    const collect = (x: unknown): void => {
      if (Array.isArray(x)) x.forEach(collect);
      else if (x && typeof x === "object") {
        const o = x as Raw;
        if (typeof o.file === "string") used.add(o.file);
        Object.values(o).forEach(collect);
      }
    };
    const theme: ThemeRow = {
      ...structuredClone(r.theme),
      id: themeId,
      name: freeName(
        r.theme.name,
        themes.map((x) => x.name),
      ),
      ord: Math.max(0, ...themes.map((x) => x.ord)) + 1,
    };
    collect(theme);
    await writeTheme(ctx.tx, theme, ctx.now);
    // 테마 위젯 사진은 모든 테마 위젯이 같이(D10-B12 193) — 팩의 "이 테마" 사진을 같이 쓰는 묶음의 새 테마 칸에 넣어요(가짜 문과 같음)
    const others = ((await ctx.tx`select id, kind, cfg from app.widgets where kind = 'theme' for update`) as unknown as Raw[]).map((x) => ({ id: x.id as string, kind: "theme" as const, cfg: (x.cfg as Raw) ?? {} }));
    const shared = sharedThemePics(others);
    let packPic: unknown = undefined;
    let hasThemeWidget = false;
    for (const w of r.widgets) {
      const cfg = structuredClone(w.cfg);
      if (w.kind === "theme") {
        hasThemeWidget = true;
        const pics = cfg.pics && typeof cfg.pics === "object" ? (cfg.pics as Raw) : {};
        if (pics.self && packPic === undefined) packPic = pics.self;
        cfg.pics = {};
      }
      const row: WidgetRow = { ...structuredClone(w), cfg, id: newId(), theme_id: themeId, created_at: at, deleted_at: null, deleted_by: null };
      collect(row.cfg);
      if (w.kind === "theme") {
        const pics = packPic ? { ...shared, ...readThemePics({ [themeId]: packPic }) } : shared;
        row.cfg = withPics(row.cfg ?? {}, pics);
      }
      await insertWidget(ctx.tx, row, ctx.now);
    }
    if (packPic) {
      collect(packPic);
      if (hasThemeWidget) {
        const pics = { ...shared, ...readThemePics({ [themeId]: packPic }) };
        for (const o of others) await ctx.tx`update app.widgets set cfg = ${ctx.tx.json(withPics(o.cfg, pics) as never)}, updated_at = ${ctx.now}::timestamptz where id = ${o.id}`;
      }
    }
    // 스티커 그림 → 새 테마의 보관함(테마마다 — D10-B12 190 · 꽉 차면 빼고 알림)
    const made = new Map<string, string>();
    let lost = 0;
    let ord = 0;
    const store = () => ctx.store();
    for (const s of r.stickers) {
      if (made.size >= CAL_LIMITS.stickers) {
        lost++;
        continue;
      }
      const sid = newId();
      const name = s.name || stickerName(made.size);
      await ctx.tx`insert into app.stickers (id, theme_id, img, name, ord, created_at) values (${sid}, ${themeId}, ${ctx.tx.json(s.img as never)}, ${name}, ${++ord}, ${ctx.now}::timestamptz)`;
      made.set(s.id, sid);
      const file = s.img && typeof s.img === "object" && "file" in s.img ? (s.img as { file: string }).file : null;
      const m = file ? [...mine.values()].find((x) => x.file.id === file) : undefined;
      if (m && m.file.state === "temp") {
        await adoptAsDecor(ctx.tx, store(), m.file, null, ctx.afterCommit);
        m.file.state = "decor";
      }
      if (file) await ctx.tx`update app.files set sticker_id = ${sid} where id = ${file} and state = 'decor'`;
    }
    for (const p of r.placed) {
      const sid = made.get(p.sticker);
      if (!sid) continue;
      await ctx.tx`
        insert into app.placed_stickers (id, theme_id, sticker_id, x, y, w, rot, flip, z, created_at)
        values (${newId()}, ${themeId}, ${sid}, ${p.x}, ${p.y}, ${p.w}, ${p.rot}, ${p.flip}, ${p.z}, ${ctx.now}::timestamptz)`;
    }
    if (lost) notes.push({ kind: "stickers", n: lost });
    // 쓴 파일은 꾸밈 파일로(공개 통) — 내가 올린 · 아직 안 붙은 것만
    for (const m of mine.values()) {
      if (!used.has(m.file.id) || m.file.state !== "temp") continue;
      await adoptAsDecor(ctx.tx, store(), m.file, null, ctx.afterCommit);
      m.file.state = "decor";
    }
    return done<ThemeImported>({ theme, notes });
  },
});
