import "server-only";
import { can, isOk } from "@/lib/auth/can";
import { CAL_LIMITS, IMG_TYPES, STICKER_PLACE } from "@/lib/config/limits";
import { STICKER_ORDER } from "@/lib/config/keys";
import { byStickerOrd, checkPlacePatch, stickerFilesAfterDelete, stickerName } from "@/lib/data/stickerInput";
import type { PlacedStickerItem, StickerItem } from "@/lib/data/types";
import { toImageRef, type ImageRef } from "@/lib/media/refs";
import type { Tx } from "../db";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid, type DoorCtx } from "../door";
import { adoptAsDecor, lockFile, type LooseFile } from "../files/attach";
import { allKeys, type FileState } from "../files/keys";
import { isIdLike, newId } from "../ids";

/**
 * 스티커 보관함 · 붙인 스티커의 문(F17 ② · F19 · D3 6장 · 8-3 · D4 5-4 · 25 문서 6장 B12) — 가짜 문(lib/data/fake/calendar.ts의
 * sticker_list · sticker_add · sticker_delete · lib/data/fake/stickers.ts)과 같은 이름 · 같은 답. 값 검사는 같은 함수(lib/data/stickerInput.ts).
 *
 * 누가 볼 수 있나 / 못 보나 (D7 G21 · G22 · H8-c · S23)
 * - 보관함 스티커 · 붙인 스티커 = 홈을 보는 **누구나** — 단 앨범 글 사진으로 만든 스티커는 그 글을 읽을 수 있는 사람에게만
 *   (못 읽으면 그 장이 통째로 빠져요 · 번호도 안 감). 읽기 문은 "그 사람으로 내려가서" 읽어요 — 0011의 읽기 규칙
 *   (app.sticker_ok)이 거르고, 붙인 스티커 표의 규칙은 보관함 표를 다시 물어요.
 * - 쓰기 문은 서버 그대로라 **같은 함수**(app.sticker_ok)로 "붙이는 사람이 읽을 수 있는 스티커인가"를 봐요(G22 — 못 읽는 스티커 번호를
 *   끼워 넣지 못하게). 규칙을 두 번 쓰지 않아요.
 * - 넣기 · 빼기 · 붙이기 · 옮기기 · 떼기 = 주인 · "테마 · 꾸미기"를 맡은 공동 작성자(can "sticker.manage" — D7 H8-c).
 * - 보관함에 넣는 그림 = 내가 올린 떠도는 그림(→ 꾸밈 그림 · 공개 통 · files.sticker_id) 또는 내가 읽을 수 있는 앨범 글(S23 꼬리 ·
 *   X1-15). 남이 올린 그림 · 글 사진 · 다른 곳의 꾸밈 그림 · 영상은 거절.
 * - 보관함은 **테마마다 따로**예요(app.stickers.theme_id — 0012 · D10-B12 190). 보관함 문은 테마 번호를 받고, 바탕화면에는 그 테마의
 *   보관함 스티커만 붙여요. 캘린더 날짜 스티커("u:<번호>")는 홈 전체에 하나라 어느 테마의 스티커든 가리킬 수 있어요(191).
 * - 보관함에서 빼면 캘린더 날짜에 붙인 것("u:<번호>") · 바탕화면에 붙인 것 · 올린 그림 파일도 같이 지워요(시안 8-7 · 8-15) —
 *   단 같은 그림 파일을 다른 테마의 보관함이 같이 쓰면(테마 복사) 파일은 남기고 그 스티커로 옮겨 적어요(dropStickerFiles).
 */

type Raw = Record<string, unknown>;
const done = <T>(data: T) => ({ ok: true as const, data });
const IMAGE: readonly string[] = IMG_TYPES;
const P = STICKER_PLACE;
const manager = (v: Parameters<typeof can>[0]) => isOk(can(v, "sticker.manage"));

const toItem = (r: Raw): PlacedStickerItem => ({
  id: r.id as string,
  sticker_id: r.sticker_id as string,
  x: Number(r.x),
  y: Number(r.y),
  w: Number(r.w),
  rot: Number(r.rot),
  flip: r.flip === true,
  z: Number(r.z),
  img: r.img as ImageRef,
});
/** 겹치는 차례(뒤의 것이 위) — 같은 차례면 번호 차례(가짜 문과 같은 비교) */
const byZ = (a: PlacedStickerItem, b: PlacedStickerItem) => a.z - b.z || a.id.localeCompare(b.id);

/** 있는 테마(번호 모양이 아니면 묻지 않아요). lock = 그 테마 줄을 붙잡아 같은 테마의 붙이기를 차례로 */
async function liveTheme(tx: Tx, id: unknown, lock = false): Promise<string | null> {
  if (!isIdLike(id)) return null;
  const r = lock ? await tx`select id from app.themes where id = ${id} for update` : await tx`select id from app.themes where id = ${id}`;
  return r.length ? id : null;
}

/** 붙이는 사람이 읽을 수 있는 그 테마 보관함의 스티커(쓰기 문 — 서버 그대로라 읽기 규칙과 같은 함수로 봐요 · 다른 테마의 보관함 것은 아니요) */
async function readableSticker(tx: Tx, id: unknown, theme: string): Promise<{ id: string; img: ImageRef } | null> {
  if (!isIdLike(id)) return null;
  const [r] = (await tx`select id, img from app.stickers where id = ${id} and theme_id = ${theme} and app.sticker_ok(img)`) as unknown as Raw[];
  return r ? { id: r.id as string, img: r.img as ImageRef } : null;
}

/** 붙인 스티커 한 줄(붙잡고) — 그 스티커를 붙이는 사람이 읽을 수 있을 때만(못 읽으면 없는 것) */
async function readablePlaced(tx: Tx, id: unknown): Promise<(PlacedStickerItem & { theme_id: string }) | null> {
  if (!isIdLike(id)) return null;
  const [r] = (await tx`
    select ps.id, ps.theme_id, ps.sticker_id, ps.x, ps.y, ps.w, ps.rot, ps.flip, ps.z, s.img
      from app.placed_stickers ps join app.stickers s on s.id = ps.sticker_id
     where ps.id = ${id} and app.sticker_ok(s.img)
     for update of ps`) as unknown as Raw[];
  return r ? { ...toItem(r), theme_id: r.theme_id as string } : null;
}

/**
 * 보관함 스티커를 뺀 뒤(보관함에서 빼기 · 테마 지우기 — 줄은 이미 지운 뒤) 그 스티커들이 올린 그림 파일을 정리해요.
 * 같은 파일을 남은 스티커(다른 테마의 보관함 — 테마 복사)가 쓰면 그 스티커로 옮겨 적고 남겨요 · 아무도 안 쓰면 파일 줄과 R2 사본을 지워요.
 */
export async function dropStickerFiles(ctx: Pick<DoorCtx, "tx" | "store" | "afterCommit">, ids: readonly string[]): Promise<void> {
  if (!ids.length) return;
  const files = ((await ctx.tx`select id from app.files where state = 'decor' and sticker_id = any(${ids as string[]}::text[]) for update`) as unknown as Raw[]).map((r) => r.id as string);
  if (!files.length) return;
  const users = (await ctx.tx`select id, img from app.stickers where img ->> 'file' = any(${files}::text[])`) as unknown as Raw[];
  const { keep, drop } = stickerFilesAfterDelete(
    files,
    users.map((r) => ({ id: r.id as string, img: r.img as ImageRef })),
  );
  for (const [file, sticker] of keep) await ctx.tx`update app.files set sticker_id = ${sticker} where id = ${file}`;
  if (!drop.length) return;
  const gone = (await ctx.tx`delete from app.files where id = any(${drop}::text[]) returning id, state, type, variants`) as unknown as Raw[];
  const keys = gone.flatMap((r) => allKeys({ id: r.id as string, state: r.state as FileState, type: r.type as string, variants: (r.variants as string[]) ?? [] }));
  if (keys.length) {
    const store = ctx.store();
    ctx.afterCommit(async () => {
      for (const k of keys) await store.remove(k.bucket, [k.key]);
    });
  }
}

/* ── 스티커 보관함(테마마다) ───────────────────────────────── */

/** 그 테마의 스티커 보관함(누구나 — 앨범 글 스티커는 읽을 수 있는 사람에게만 · 읽기 규칙이 거름) */
export const sticker_list = defineDoor<{ theme: unknown }, StickerItem[]>({
  name: "sticker_list",
  mode: "read",
  open: "anyone",
  input: (args) => ({ ok: true, value: { theme: args[0] } }),
  run: async (ctx, { theme: raw }) => {
    const theme = await liveTheme(ctx.tx, raw);
    if (!theme) return NOT_FOUND;
    const rows = (await ctx.tx`select id, name, img, ord from app.stickers where theme_id = ${theme}`) as unknown as Raw[];
    const list = rows.map((r) => ({ id: r.id as string, ord: Number(r.ord), name: r.name as string, img: r.img as ImageRef })).sort(byStickerOrd);
    return done(list.map((r) => ({ id: r.id, name: r.name, img: r.img })));
  },
});

/**
 * [내 스티커 올리기] · [앨범에서 고르기] — 그 테마의 보관함에 CAL_LIMITS.stickers개까지(테마 줄을 붙잡고 세요 — 둘이 동시에 넣어도 한도 안).
 * 그림 = 내가 올린 떠도는 그림(꾸밈 그림 · 공개 통으로 베낌) 또는 내가 읽을 수 있는 앨범 글(사진이 있는 글).
 */
export const sticker_add = defineDoor<{ theme: unknown; img: unknown }, StickerItem>({
  name: "sticker_add",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { theme: args[0], img: args[1] } }),
  run: async (ctx, { theme: raw, img }) => {
    const v = ctx.viewer;
    if (!manager(v) || v.id === null) return FORBIDDEN;
    const theme = await liveTheme(ctx.tx, raw, true);
    if (!theme) return NOT_FOUND;
    const [n] = (await ctx.tx`select count(*)::int as n, coalesce(max(ord), 0)::int as top from app.stickers where theme_id = ${theme}`) as unknown as Raw[];
    const count = Number(n?.n ?? 0);
    if (count >= CAL_LIMITS.stickers) return { ok: false, error: "blocked", reason: "stickers_full" };
    const ref = toImageRef(img);
    if (!ref) return invalid("image");
    let adopt: LooseFile | null = null;
    if ("file" in ref) {
      const f = isIdLike(ref.file) ? await lockFile(ctx.tx, ref.file) : null;
      if (!f || !IMAGE.includes(f.type) || f.state !== "temp" || f.owner_id !== v.id) return invalid("image");
      adopt = f;
    } else {
      // 앨범 글 — 읽기 규칙과 같은 함수(그 글을 읽을 수 있고 사진이 있는가)
      const [ok] = (await ctx.tx`select app.sticker_ok(${ctx.tx.json(ref as never)}) as ok`) as unknown as Raw[];
      if (ok?.ok !== true) return invalid("image");
    }
    const row = { id: newId(), name: stickerName(count), ord: Math.max(0, Number(n?.top ?? 0)) + 1 };
    if (adopt) await adoptAsDecor(ctx.tx, ctx.store(), adopt, null, ctx.afterCommit);
    await ctx.tx`insert into app.stickers (id, theme_id, img, name, ord, created_at) values (${row.id}, ${theme}, ${ctx.tx.json(ref as never)}, ${row.name}, ${row.ord}, ${ctx.now}::timestamptz)`;
    if (adopt) await ctx.tx`update app.files set sticker_id = ${row.id} where id = ${adopt.id}`;
    return done({ id: row.id, name: row.name, img: ref });
  },
});

/**
 * 보관함에서 빼요 — 캘린더 날짜에 붙인 것 · 바탕화면에 붙인 것도 같이 빠지고 올린 그림 파일도 지워요(다른 테마의 보관함이 같은 그림을 쓰면 파일은 남김).
 * placed = 날짜 스티커 수 · desk = 바탕화면에 붙인 수(가짜 문과 같은 답 — 빼는 사람이 못 읽는 앨범 스티커도 맡은 사람이면 뺄 수 있어요).
 */
export const sticker_delete = defineDoor<{ id: unknown }, { count: number; placed: number; desk: number }>({
  name: "sticker_delete",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, { id }) => {
    if (!manager(ctx.viewer)) return FORBIDDEN;
    if (!isIdLike(id)) return NOT_FOUND;
    const [s] = (await ctx.tx`select id from app.stickers where id = ${id} for update`) as unknown as Raw[];
    if (!s) return NOT_FOUND;
    const key = `u:${id}`;
    const placed = (await ctx.tx`delete from app.calendar_stickers where sticker = ${key} returning day`).length;
    const desk = (await ctx.tx`delete from app.placed_stickers where sticker_id = ${id} returning id`).length;
    await ctx.tx`delete from app.stickers where id = ${id}`;
    await dropStickerFiles(ctx, [id]);
    return done({ count: 1, placed, desk });
  },
});

/* ── 붙인 스티커(테마마다) ───────────────────────────── */

/** 그 테마에 붙인 스티커(겹치는 차례대로 — 뒤의 것이 위) — 누구나 · 못 읽는 스티커를 붙인 줄은 읽기 규칙이 빼요 */
export const placed_sticker_list = defineDoor<{ theme: unknown }, PlacedStickerItem[]>({
  name: "placed_sticker_list",
  mode: "read",
  open: "anyone",
  input: (args) => ({ ok: true, value: { theme: args[0] } }),
  run: async (ctx, { theme: raw }) => {
    const theme = await liveTheme(ctx.tx, raw);
    if (!theme) return NOT_FOUND;
    const rows = (await ctx.tx`
      select ps.id, ps.sticker_id, ps.x, ps.y, ps.w, ps.rot, ps.flip, ps.z, s.img
        from app.placed_stickers ps join app.stickers s on s.id = ps.sticker_id
       where ps.theme_id = ${theme}`) as unknown as Raw[];
    return done(rows.map(toItem).sort(byZ));
  },
});

/** 그 테마 보관함의 스티커를 바탕화면에 붙여요 — 맨 위에 · 한 테마에 STICKER_PLACE.max장까지(테마 줄을 붙잡고 세요) */
export const placed_sticker_add = defineDoor<{ theme: unknown; input: unknown }, PlacedStickerItem>({
  name: "placed_sticker_add",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { theme: args[0], input: args[1] } }),
  run: async (ctx, { theme: raw, input }) => {
    if (!manager(ctx.viewer)) return FORBIDDEN;
    const theme = await liveTheme(ctx.tx, raw, true);
    if (!theme) return NOT_FOUND;
    if (!input || typeof input !== "object" || Array.isArray(input)) return invalid("input");
    const { sticker_id, ...rest } = input as Record<string, unknown>;
    const s = await readableSticker(ctx.tx, sticker_id, theme);
    if (!s) return invalid("sticker");
    const p = checkPlacePatch(rest, ["x", "y", "w", "rot"]);
    if (!p) return invalid("place");
    const [n] = (await ctx.tx`select count(*)::int as n, coalesce(max(z), 0)::int as top from app.placed_stickers where theme_id = ${theme}`) as unknown as Raw[];
    if (Number(n?.n ?? 0) >= P.max) return { ok: false, error: "blocked", reason: "placed_full" };
    const item: PlacedStickerItem = { id: newId(), sticker_id: s.id, x: p.x!, y: p.y!, w: p.w!, rot: p.rot!, flip: p.flip ?? false, z: Math.max(0, Number(n?.top ?? 0)) + 1, img: s.img };
    await ctx.tx`
      insert into app.placed_stickers (id, theme_id, sticker_id, x, y, w, rot, flip, z, created_at)
      values (${item.id}, ${theme}, ${item.sticker_id}, ${item.x}, ${item.y}, ${item.w}, ${item.rot}, ${item.flip}, ${item.z}, ${ctx.now}::timestamptz)`;
    return done(item);
  },
});

/** 옮기기 · 크기 · 돌리기 · 뒤집기(보낸 칸만) */
export const placed_sticker_update = defineDoor<{ id: unknown; patch: unknown }, PlacedStickerItem>({
  name: "placed_sticker_update",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0], patch: args[1] } }),
  run: async (ctx, { id, patch }) => {
    if (!manager(ctx.viewer)) return FORBIDDEN;
    const r = await readablePlaced(ctx.tx, id);
    if (!r) return NOT_FOUND;
    const p = checkPlacePatch(patch);
    if (!p || !Object.keys(p).length) return invalid("place");
    const { theme_id: _t, ...cur } = r;
    void _t;
    const next: PlacedStickerItem = { ...cur, ...p };
    await ctx.tx`update app.placed_stickers set x = ${next.x}, y = ${next.y}, w = ${next.w}, rot = ${next.rot}, flip = ${next.flip} where id = ${next.id}`;
    return done(next);
  },
});

/** 맨 앞 · 맨 뒤(그 테마의 모든 붙인 스티커 가운데 — 붙이는 사람이 못 읽는 장도 세요 · 가짜 문과 같음) */
export const placed_sticker_order = defineDoor<{ id: unknown; to: unknown }, { id: string; z: number }>({
  name: "placed_sticker_order",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0], to: args[1] } }),
  run: async (ctx, { id, to }) => {
    if (!manager(ctx.viewer)) return FORBIDDEN;
    const r = await readablePlaced(ctx.tx, id);
    if (!r) return NOT_FOUND;
    if (typeof to !== "string" || !(STICKER_ORDER as readonly string[]).includes(to)) return invalid("to");
    await liveTheme(ctx.tx, r.theme_id, true); // 같은 테마의 차례 바꾸기를 차례로
    const [m] = (await ctx.tx`select max(z)::int as hi, min(z)::int as lo from app.placed_stickers where theme_id = ${r.theme_id}`) as unknown as Raw[];
    const z = to === "front" ? Math.max(0, Number(m?.hi ?? 0)) + 1 : Math.min(1, Number(m?.lo ?? 1)) - 1;
    await ctx.tx`update app.placed_stickers set z = ${z} where id = ${r.id}`;
    return done({ id: r.id, z });
  },
});

/** 떼기(한 장 · 보관함에는 그대로 — 지우기가 아닌 것 · D4 3-1) */
export const placed_sticker_remove = defineDoor<{ id: unknown }, { id: string }>({
  name: "placed_sticker_remove",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, { id }) => {
    if (!manager(ctx.viewer)) return FORBIDDEN;
    const r = await readablePlaced(ctx.tx, id);
    if (!r) return NOT_FOUND;
    await ctx.tx`delete from app.placed_stickers where id = ${r.id}`;
    return done({ id: r.id });
  },
});

/**
 * [붙인 스티커 모두 떼기] — 그 테마에 붙인 것 전부(보관함에는 그대로).
 * 붙이는 사람이 못 읽는 스티커도 같이 떼어요 — 맡은 공동 작성자의 바탕화면에서 안 보이던 것이 남지 않게(가짜 문과 같음).
 */
export const placed_sticker_clear = defineDoor<{ theme: unknown }, { count: number }>({
  name: "placed_sticker_clear",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { theme: args[0] } }),
  run: async (ctx, { theme: raw }) => {
    if (!manager(ctx.viewer)) return FORBIDDEN;
    const theme = await liveTheme(ctx.tx, raw, true);
    if (!theme) return NOT_FOUND;
    const gone = await ctx.tx`delete from app.placed_stickers where theme_id = ${theme} returning id`;
    return done({ count: gone.length });
  },
});
