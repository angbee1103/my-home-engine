import "server-only";
import { can, isOk } from "@/lib/auth/can";
import { IMG_TYPES, LINK_BANNER_LIMITS } from "@/lib/config/limits";
import { MY_BANNER_FILE, bannerItem, byBannerOrd, movedOrder } from "@/lib/data/stickerInput";
import type { LinkBannerItem, LinkBannerRow } from "@/lib/data/types";
import { refKey, type ImageRef } from "@/lib/media/refs";
import { checkBannerInput, checkMyBanner, readMyBanner, type MyBanner } from "@/lib/widgets/f18bCfg";
import type { Tx } from "../db";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid, type DoorCtx } from "../door";
import { adoptAsDecor, lockFile, type LooseFile } from "../files/attach";
import { allKeys, type FileState } from "../files/keys";
import { isIdLike, newId } from "../ids";

/**
 * 배너창의 배너 목록 · 내 배너의 문(F18 ② · D3 4장 · 6장 · 8-3 · 시안 8-19 · 8-20 · 25 문서 6장 B12) — 가짜 문(lib/data/fake/links.ts)과
 * 같은 이름 · 같은 답. 값 검사는 같은 함수(lib/widgets/f18bCfg.ts · lib/data/stickerInput.ts).
 *
 * 누가 볼 수 있나 / 못 보나 (D7 H8-c · S23)
 * - 배너 목록(link_banners) · 내 배너(home_public.my_banner) = 홈을 보는 **누구나**(D3 8-3). 배너창 위젯이 꺼내져 있으면 위젯 목록
 *   (list_widgets)이 view에 붙여 줘요(lib/server/widgetLook.ts). 그래서 그림은 **직접 올린 꾸밈 그림만**(공개 통) — 앨범 글 사진 거절.
 * - 바꾸기(걸기 · 고치기 · 순서 · 빼기 · 내 배너) = 주인 · "테마 · 꾸미기"를 맡은 공동 작성자(can "banner.manage").
 * - 그림 붙이기(X1-15): 이 배너(내 배너)에 이미 있던 그림 · 내가 올린 떠도는 그림(→ 꾸밈 그림 · files.link_banner_id)만.
 *   남이 올린 그림 · 글 사진 · 다른 배너 · 위젯의 그림 번호는 거절. 바꾸거나 빼면 안 쓰게 된 옛 그림 파일을 지워요.
 * - 빼기는 휴지통에 가지 않아요(D3 10장 — 화면은 알림이 떠 있는 동안 미뤘다가 이 문을 불러요).
 * - 내 배너 그림의 "복사되는 코드"는 이 홈의 고정 길(app/api/my-banner/route.ts)을 가리켜요(D10-B12 — 잠깐 쓰는 주소가 끝나도 안 깨지게).
 */

type Raw = Record<string, unknown>;
const done = <T>(data: T) => ({ ok: true as const, data });
const IMAGE: readonly string[] = IMG_TYPES;
const manager = (v: Parameters<typeof can>[0]) => isOk(can(v, "banner.manage"));

const toBanner = (r: Raw): LinkBannerRow => ({
  id: r.id as string,
  img: (r.img as ImageRef | null) ?? null,
  name: r.name as string,
  url: r.url as string,
  bc: r.bc as string,
  ord: Number(r.ord),
  created_at: String(r.created_at),
});

/** 배너 목록(차례대로) — 위젯 view(lib/server/widgetLook.ts)도 이 길로 읽어요 */
export async function readBanners(tx: Tx): Promise<LinkBannerItem[]> {
  return ((await tx`select id, img, name, url, bc, ord, created_at from app.link_banners`) as unknown as Raw[]).map(toBanner).sort(byBannerOrd).map(bannerItem);
}

/** 내 배너(홈 공개 설정의 한 칸 — 읽기는 너그럽게) */
export async function readMyBannerRow(tx: Tx): Promise<MyBanner> {
  const [h] = (await tx`select my_banner from app.home_public limit 1`) as unknown as Raw[];
  return readMyBanner(h?.my_banner);
}

/**
 * 붙일 수 있는 그림인가 — had(이미 이 배너 · 내 배너의 그림)이면 그대로, 아니면 내가 올린 떠도는 그림만(→ adopt · 줄을 붙잡아요).
 * 됨이면 { adopt: 새로 붙일 파일 | null }, 안 되면 null.
 */
async function checkImg(tx: Tx, me: string | null, img: ImageRef | null, had: ImageRef | null): Promise<{ adopt: LooseFile | null } | null> {
  if (!img) return { adopt: null };
  if (!("file" in img)) return null;
  if (had && refKey(had) === refKey(img)) return { adopt: null };
  const f = isIdLike(img.file) ? await lockFile(tx, img.file) : null;
  if (!f || !IMAGE.includes(f.type) || f.state !== "temp" || me === null || f.owner_id !== me) return null;
  return { adopt: f };
}

/** 떠도는 그림을 이 배너(내 배너)의 꾸밈 그림으로 — 공개 통으로 베끼고 어느 배너의 것인지 적어요 */
async function adopt(ctx: DoorCtx, f: LooseFile | null, owner: string): Promise<void> {
  if (!f) return;
  await adoptAsDecor(ctx.tx, ctx.store(), f, null, ctx.afterCommit);
  await ctx.tx`update app.files set link_banner_id = ${owner} where id = ${f.id}`;
}

/** 더는 쓰지 않는 배너 그림 파일 지우기(그 배너 · 내 배너에 붙었던 꾸밈 그림만 · 저장소의 파일은 저장이 끝난 뒤) */
async function dropBannerFiles(ctx: DoorCtx, owner: string, keep: string | null): Promise<void> {
  const gone = (await ctx.tx`
    delete from app.files where state = 'decor' and link_banner_id = ${owner} and id is distinct from ${keep}
    returning id, state, type, variants`) as unknown as Raw[];
  const keys = gone.flatMap((r) => allKeys({ id: r.id as string, state: r.state as FileState, type: r.type as string, variants: (r.variants as string[]) ?? [] }));
  if (!keys.length) return;
  const store = ctx.store();
  ctx.afterCommit(async () => {
    for (const k of keys) await store.remove(k.bucket, [k.key]);
  });
}

const fileOf = (img: ImageRef | null) => (img && "file" in img ? img.file : null);

/* ── 배너 걸기 · 고치기 · 순서 · 빼기 ─────────────────── */

/** [+ 배너 걸기] — 맨 아래에 붙어요 · LINK_BANNER_LIMITS.banners개까지(홈 설정 줄을 붙잡고 세요) */
export const link_banner_create = defineDoor<{ raw: unknown }, LinkBannerItem>({
  name: "link_banner_create",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { raw: args[0] } }),
  run: async (ctx, { raw }) => {
    if (!manager(ctx.viewer)) return FORBIDDEN;
    await ctx.tx`select 1 from app.home_public for update`;
    const [n] = (await ctx.tx`select count(*)::int as n, coalesce(max(ord), 0)::int as top from app.link_banners`) as unknown as Raw[];
    if (Number(n?.n ?? 0) >= LINK_BANNER_LIMITS.banners) return { ok: false, error: "blocked", reason: "banner_full" };
    const input = checkBannerInput(raw);
    if (!input) return invalid("banner");
    const ok = await checkImg(ctx.tx, ctx.viewer.id, input.img, null);
    if (!ok) return invalid("image");
    const row: LinkBannerItem = { id: newId(), ...input, ord: Math.max(0, Number(n?.top ?? 0)) + 1 };
    await ctx.tx`
      insert into app.link_banners (id, img, name, url, bc, ord, created_at)
      values (${row.id}, ${row.img ? ctx.tx.json(row.img as never) : null}, ${row.name}, ${row.url}, ${row.bc}, ${row.ord}, ${ctx.now}::timestamptz)`;
    await adopt(ctx, ok.adopt, row.id);
    return done(bannerItem(row));
  },
});

/** 배너 고치기 — 이름 · 주소 · 그림 · 바탕색을 통째로(그림을 바꾸거나 빼면 옛 그림 파일은 지워요) */
export const link_banner_update = defineDoor<{ id: unknown; raw: unknown }, LinkBannerItem>({
  name: "link_banner_update",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0], raw: args[1] } }),
  run: async (ctx, { id, raw }) => {
    if (!manager(ctx.viewer)) return FORBIDDEN;
    if (!isIdLike(id)) return NOT_FOUND;
    const [r] = (await ctx.tx`select id, img, name, url, bc, ord, created_at from app.link_banners where id = ${id} for update`) as unknown as Raw[];
    if (!r) return NOT_FOUND;
    const row = toBanner(r);
    const input = checkBannerInput(raw);
    if (!input) return invalid("banner");
    const ok = await checkImg(ctx.tx, ctx.viewer.id, input.img, row.img);
    if (!ok) return invalid("image");
    const next: LinkBannerItem = { ...bannerItem(row), ...input };
    await ctx.tx`
      update app.link_banners set img = ${next.img ? ctx.tx.json(next.img as never) : null}, name = ${next.name}, url = ${next.url}, bc = ${next.bc}
      where id = ${row.id}`;
    await adopt(ctx, ok.adopt, row.id);
    await dropBannerFiles(ctx, row.id, fileOf(next.img));
    return done(next);
  },
});

/** 순서 한 칸 위 · 아래(↑ ↓ — 시안 8-19) — 모든 배너의 차례 번호를 1부터 다시 매겨요(가짜 문과 같음) */
export const link_banner_move = defineDoor<{ id: unknown; dir: unknown }, LinkBannerItem[]>({
  name: "link_banner_move",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0], dir: args[1] } }),
  run: async (ctx, { id, dir }) => {
    if (!manager(ctx.viewer)) return FORBIDDEN;
    if (dir !== "up" && dir !== "down") return invalid("dir");
    await ctx.tx`select 1 from app.home_public for update`; // 두 기기의 순서 바꾸기를 차례로
    const list = await readBanners(ctx.tx);
    if (typeof id !== "string" || !list.some((b) => b.id === id)) return NOT_FOUND;
    const order = movedOrder(
      list.map((b) => b.id),
      id,
      dir,
    );
    if (!order) return done(list);
    for (const [i, b] of order.entries()) await ctx.tx`update app.link_banners set ord = ${i + 1} where id = ${b}`;
    return done(await readBanners(ctx.tx));
  },
});

/** 배너 빼기(휴지통에 가지 않음 · 그림 파일도 지움) — 화면은 알림이 사라질 때 불러요 */
export const link_banner_delete = defineDoor<{ id: unknown }, { count: number }>({
  name: "link_banner_delete",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, { id }) => {
    if (!manager(ctx.viewer)) return FORBIDDEN;
    if (!isIdLike(id)) return NOT_FOUND;
    const gone = await ctx.tx`delete from app.link_banners where id = ${id} returning id`;
    if (!gone.length) return NOT_FOUND;
    await dropBannerFiles(ctx, id, null);
    return done({ count: 1 });
  },
});

/* ── 내 배너(홈 설정 — 모든 테마가 같이) ─────────────── */

/** 내 배너 통째로 저장 — 보이기 · 그림 · 크기 · 이름 · 복사 단추 글자 */
export const my_banner_set = defineDoor<{ raw: unknown }, MyBanner>({
  name: "my_banner_set",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { raw: args[0] } }),
  run: async (ctx, { raw }) => {
    if (!manager(ctx.viewer)) return FORBIDDEN;
    const input = checkMyBanner(raw);
    if (!input) return invalid("my_banner");
    const [h] = (await ctx.tx`select my_banner from app.home_public for update`) as unknown as Raw[];
    const was = readMyBanner(h?.my_banner);
    const ok = await checkImg(ctx.tx, ctx.viewer.id, input.img, was.img);
    if (!ok) return invalid("image");
    await ctx.tx`update app.home_public set my_banner = ${ctx.tx.json(input as never)}, updated_at = ${ctx.now}::timestamptz`;
    await adopt(ctx, ok.adopt, MY_BANNER_FILE);
    await dropBannerFiles(ctx, MY_BANNER_FILE, fileOf(input.img));
    return done(readMyBanner(input));
  },
});
