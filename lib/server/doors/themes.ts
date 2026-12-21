import "server-only";
import { can, isOk } from "@/lib/auth/can";
import { THEMES_MAX } from "@/lib/config/limits";
import { checkHomePatch, checkThemePatch, copyName, type HomeInfoCols, type HomePatch, type ThemePatch } from "@/lib/data/themeInput";
import type { HomeInfo, ThemeRow, ThemesResult } from "@/lib/data/types";
import { refreshAppManifest } from "../appManifest";
import { writeAudit } from "../audit";
import type { Tx } from "../db";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid, type DoorCtx } from "../door";
import { adoptAsDecor, fileLookup, type LooseFile } from "../files/attach";
import { isIdLike, newId } from "../ids";
import { insertWidget, toTheme, toWidget, writeTheme } from "../themeRows";
import { homeInfoOf, homeRow } from "./home";
import { dropStickerFiles } from "./stickers";

/**
 * 테마 · 홈 정보의 문(F5 · F18 ① · F20 · D4 5-1 · 25 문서 6장 B10) — 가짜 문(lib/data/fake/theme.ts · themeManage.ts)과 같은 이름 · 같은 답.
 *
 * 누가:
 * - 테마 목록 = 홈을 보는 누구나(손님도 테마를 구경해요 — 숨길 칸을 두지 않아요). 그 사람으로 내려가서 읽어요(읽기 규칙 read_themes).
 * - 대표 테마 · 테마 고치기 · 복사 · 지우기 = 주인 · "테마 · 꾸미기"를 맡은 공동 작성자(can "theme.manage" — D7 H8 · H9 · I3-theme).
 * - 홈 정보(이름 · 영어 표기 · 소개 · 로고 · 아이콘 · 모션 끄기) = 주인 · "홈 정보"를 맡은 공동 작성자(can "home.info" — I3-info).
 * - 값 검사는 화면 · 가짜 문과 같은 함수(lib/data/themeInput.ts). 그림 · 글꼴 · 소리는 **내가 올린 떠도는 파일**만 꾸밈 파일로(공개 통 · S23).
 *
 * 테마 목록은 "바뀌지 않았으면 다시 안 받기"(24 문서 R10): 브라우저가 지난번에 받은 판(stamp)을 보내면, 같을 때 테마 줄을 읽지 않고
 * `{ same: true }`만 돌려줘요. 판 = 테마 표가 바뀐 횟수(DB가 저절로 셈 — 0009 themes_bump) + 대표 테마 번호.
 */

type Raw = Record<string, unknown>;
const done = <T>(data: T) => ({ ok: true as const, data });

/** 서버 문의 답 — 화면이 받는 모양(ThemesResult) + 판. 판이 같으면 줄 없이 same */
export type ThemesAnswer = (ThemesResult & { stamp: string }) | { same: true; stamp: string };

async function allThemes(tx: Tx): Promise<ThemeRow[]> {
  return ((await tx`select * from app.themes order by ord, id`) as unknown as Raw[]).map(toTheme);
}

export const list_themes = defineDoor<{ known: string | null }, ThemesAnswer>({
  name: "list_themes",
  mode: "read",
  open: "anyone",
  input: (args) => ({ ok: true, value: { known: typeof args[0] === "string" && args[0].length <= 80 ? args[0] : null } }),
  run: async (ctx, { known }) => {
    const [h] = await ctx.tx`select main_theme, themes_rev from app.home_public limit 1`;
    if (!h) return NOT_FOUND;
    const stamp = `${String(h.themes_rev)}:${(h.main_theme as string | null) ?? ""}`;
    if (known === stamp) return done({ same: true as const, stamp });
    const themes = await allThemes(ctx.tx);
    const want = (h.main_theme as string | null) ?? "";
    // 대표 테마 번호가 목록에 없으면(지워진 경우) 첫 테마를 대표로 봐요(가짜 문과 같음)
    const main = themes.some((t) => t.id === want) ? want : (themes[0]?.id ?? "");
    return done({ main, themes, stamp });
  },
});

/** 대표 테마 바꾸기 — 홈 설정 줄을 붙잡고(지우기 · 복사와 차례로) */
export const theme_set_main = defineDoor<{ id: unknown }, { main: string }>({
  name: "theme_set_main",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, { id }) => {
    if (!isOk(can(ctx.viewer, "theme.manage"))) return FORBIDDEN;
    if (!isIdLike(id)) return NOT_FOUND;
    await ctx.tx`select 1 from app.home_public for update`;
    if (!(await ctx.tx`select 1 from app.themes where id = ${id}`).length) return NOT_FOUND;
    await ctx.tx`update app.home_public set main_theme = ${id}, updated_at = ${ctx.now}::timestamptz`;
    refreshAppManifest(ctx); // 첫 글자 아이콘의 바탕 = 대표 테마의 포인트 색
    return done({ main: id });
  },
});

/** 고칠 테마를 붙잡고 읽어요 */
async function lockTheme(tx: Tx, id: unknown): Promise<ThemeRow | null> {
  if (!isIdLike(id)) return null;
  const [r] = (await tx`select * from app.themes where id = ${id} for update`) as unknown as Raw[];
  return r ? toTheme(r) : null;
}

/** 검사를 거친 떠도는 파일들을 꾸밈 파일로(공개 통) */
async function adoptAll(ctx: DoorCtx, ids: string[], found: Map<string, LooseFile>): Promise<void> {
  for (const id of ids) {
    const f = found.get(id);
    if (f) await adoptAsDecor(ctx.tx, ctx.store(), f, null, ctx.afterCommit);
  }
}

/** 테마 고치기 — 보낸 칸만(값 검사는 lib/data/themeInput.ts) */
export const theme_update = defineDoor<{ id: unknown; patch: unknown }, ThemeRow>({
  name: "theme_update",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0], patch: args[1] } }),
  run: async (ctx, { id, patch }) => {
    if (!isOk(can(ctx.viewer, "theme.manage"))) return FORBIDDEN;
    const t = await lockTheme(ctx.tx, id);
    if (!t) return NOT_FOUND;
    if (!patch || typeof patch !== "object") return invalid("patch");
    const found = new Map<string, LooseFile>();
    const got = await checkThemePatch(t, patch as ThemePatch, ctx.viewer.id, fileLookup(ctx.tx, found));
    if (!got.ok) return invalid(...got.fields);
    const next = got.apply(t);
    await adoptAll(ctx, got.adopt, found);
    await writeTheme(ctx.tx, next, ctx.now);
    if (next.colors.ac !== t.colors.ac) refreshAppManifest(ctx);
    return done(next);
  },
});

/**
 * [+ 지금 홈을 새 테마로] — 고른 테마의 한 벌 + 그 테마의 위젯 전부(꺼낸 것 · 넣어 둔 것)를 그대로 베껴요(가짜 문과 같음).
 * 지난 배치 · 휴지통에 간 위젯은 안 따라가요. 스티커 보관함(테마마다 — D10-B12 190)과 붙인 스티커도 같이 베껴요(B12).
 * 그림 · 글꼴 파일은 같은 파일을 두 테마가 같이 가리켜요(파일을 베끼지 않음 — 안 쓰게 된 꾸밈 파일 정리는 B14).
 * 보관함 스티커는 새 번호로 베끼고(그림은 같은 파일), 붙인 스티커는 새 테마의 그 스티커를 가리키게 옮겨 적어요(가짜 문과 같음).
 */
export const theme_copy = defineDoor<{ from: unknown }, ThemeRow>({
  name: "theme_copy",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { from: args[0] } }),
  run: async (ctx, { from }) => {
    if (!isOk(can(ctx.viewer, "theme.manage"))) return FORBIDDEN;
    if (!isIdLike(from)) return NOT_FOUND;
    await ctx.tx`select 1 from app.home_public for update`; // 둘이 동시에 복사해도 THEMES_MAX를 넘지 않게
    const themes = await allThemes(ctx.tx);
    const src = themes.find((t) => t.id === from);
    if (!src) return NOT_FOUND;
    if (themes.length >= THEMES_MAX) return { ok: false, error: "blocked", reason: "theme_full" };
    const row: ThemeRow = {
      ...structuredClone(src),
      id: newId(),
      name: copyName(
        src.name,
        themes.map((t) => t.name),
      ),
      ord: Math.max(0, ...themes.map((t) => t.ord)) + 1,
    };
    await writeTheme(ctx.tx, row, ctx.now);
    const widgets = ((await ctx.tx`select * from app.widgets where theme_id = ${src.id} and deleted_at is null order by z, id`) as unknown as Raw[]).map(toWidget);
    const at = ctx.now.toISOString();
    for (const w of widgets) await insertWidget(ctx.tx, { ...w, id: newId(), theme_id: row.id, created_at: at }, ctx.now);
    // 스티커 보관함 → 새 번호로(같은 그림 · 이름 · 차례) · 붙인 스티커 → 같은 자리 · 크기 · 차례로, 새 보관함 줄을 가리키게(D10-B12 192)
    const box = (await ctx.tx`select id, img, name, ord from app.stickers where theme_id = ${src.id} order by ord, id`) as unknown as Raw[];
    const map = new Map<string, string>();
    for (const b of box) {
      const sid = newId();
      map.set(b.id as string, sid);
      await ctx.tx`
        insert into app.stickers (id, theme_id, img, name, ord, created_at)
        values (${sid}, ${row.id}, ${ctx.tx.json(b.img as never)}, ${b.name as string}, ${Number(b.ord)}, ${ctx.now}::timestamptz)`;
    }
    const placed = (await ctx.tx`select sticker_id, x, y, w, rot, flip, z from app.placed_stickers where theme_id = ${src.id} order by z, id`) as unknown as Raw[];
    for (const p of placed) {
      const sid = map.get(p.sticker_id as string);
      if (!sid) continue; // 다른 테마의 보관함을 가리키던 옛 줄(0012 전) — 따라가지 않아요
      await ctx.tx`
        insert into app.placed_stickers (id, theme_id, sticker_id, x, y, w, rot, flip, z, created_at)
        values (${newId()}, ${row.id}, ${sid}, ${Number(p.x)}, ${Number(p.y)}, ${Number(p.w)}, ${Number(p.rot)}, ${p.flip === true}, ${Number(p.z)}, ${ctx.now}::timestamptz)`;
    }
    return done(row);
  },
});

/**
 * 테마 지우기 — 대표 테마 · 마지막 하나는 못 지워요. 그 테마의 위젯 · 지난 배치 · 스티커 보관함 · 붙인 스티커도 같이(DB가 지움 — 0009 · 0011 · 0012).
 * 그 보관함의 스티커를 캘린더 날짜에 붙인 것도 떼고, 그림 파일은 다른 테마의 보관함이 같이 쓰지 않으면 지워요(D10-B12 192 — 가짜 문과 같음).
 */
export const theme_delete = defineDoor<{ id: unknown }, { id: string }>({
  name: "theme_delete",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, { id }) => {
    if (!isOk(can(ctx.viewer, "theme.manage"))) return FORBIDDEN;
    if (!isIdLike(id)) return NOT_FOUND;
    const [h] = await ctx.tx`select main_theme from app.home_public for update`;
    const themes = ((await ctx.tx`select id from app.themes order by id for update`) as unknown as Raw[]).map((r) => r.id as string);
    if (!themes.includes(id)) return NOT_FOUND;
    if (h?.main_theme === id) return { ok: false, error: "blocked", reason: "theme_main" };
    if (themes.length <= 1) return { ok: false, error: "blocked", reason: "theme_last" };
    const box = ((await ctx.tx`select id from app.stickers where theme_id = ${id} for update`) as unknown as Raw[]).map((r) => r.id as string);
    if (box.length) await ctx.tx`delete from app.calendar_stickers where sticker = any(${box.map((b) => `u:${b}`)}::text[])`;
    await ctx.tx`delete from app.themes where id = ${id}`;
    await dropStickerFiles(ctx, box);
    // 남은 테마 위젯들이 이 테마에 넣어 둔 사진 칸도 지워요(F18 ① 6장 — 가짜 문과 같음)
    await ctx.tx`
      update app.widgets set cfg = jsonb_set(cfg, '{pics}', (cfg -> 'pics') - ${id}::text), updated_at = ${ctx.now}::timestamptz
      where kind = 'theme' and jsonb_typeof(cfg -> 'pics') = 'object' and (cfg -> 'pics') ? ${id}::text`;
    return done({ id });
  },
});

/** 홈 정보 고치기(제어판 › 홈 정보) — 답은 get_home과 같은 모양 */
export const home_update = defineDoor<{ patch: unknown }, HomeInfo>({
  name: "home_update",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { patch: args[0] } }),
  run: async (ctx, { patch }) => {
    if (!isOk(can(ctx.viewer, "home.info"))) return FORBIDDEN;
    if (!patch || typeof patch !== "object") return invalid("patch");
    await ctx.tx`select 1 from app.home_public for update`;
    const h = await homeRow(ctx.tx);
    if (!h) return NOT_FOUND;
    const now: HomeInfoCols = {
      name: h.name as string,
      name_en: h.name_en as string,
      intro: h.intro as string,
      motion_off: h.motion_off === true,
      search_open: h.search_open === true,
      ...(h.logo ? { logo: h.logo as HomeInfoCols["logo"] } : {}),
      ...(h.tab_icon ? { tab_icon: h.tab_icon as HomeInfoCols["tab_icon"] } : {}),
      ...(typeof h.app_name === "string" ? { app_name: h.app_name } : {}),
      ...(h.app_icon ? { app_icon: h.app_icon as HomeInfoCols["app_icon"] } : {}),
    };
    const found = new Map<string, LooseFile>();
    const got = await checkHomePatch(now, patch as HomePatch, ctx.viewer.id, fileLookup(ctx.tx, found));
    if (!got.ok) return invalid(...got.fields);
    const next = got.apply(now);
    await adoptAll(ctx, got.adopt, found);
    const j = (v: unknown) => (v === undefined || v === null ? null : ctx.tx.json(v as never));
    await ctx.tx`
      update app.home_public
         set name = ${next.name}, name_en = ${next.name_en}, intro = ${next.intro}, motion_off = ${next.motion_off},
             logo = ${j(next.logo)}, tab_icon = ${j(next.tab_icon)}, app_name = ${next.app_name ?? null}, app_icon = ${j(next.app_icon)},
             search_open = ${next.search_open === true}, updated_at = ${ctx.now}::timestamptz`;
    // 검색 로봇 스위치를 바꾸면 관리 기록 한 줄(B14 · 손님에게 보이기 스위치와 같은 무게 — D10-B14)
    if ((next.search_open === true) !== (now.search_open === true)) await writeAudit(ctx.tx, ctx.now, ctx.viewer.id, "home.search", null, { open: next.search_open === true });
    refreshAppManifest(ctx);
    const after = await homeRow(ctx.tx);
    return done(homeInfoOf(after!));
  },
});
