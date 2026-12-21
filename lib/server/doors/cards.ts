import "server-only";
import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import { BASE_FONTS } from "@/lib/config/keys";
import { CARD_LIMITS } from "@/lib/config/limits";
import { byManualOrder, cardRefs, cardSearchText, checkCard, checkCardName, readCard, type CardData, type CardFont, type CardVersion } from "@/lib/data/card";
import { boardTarget, versionItem } from "@/lib/data/readCore";
import type { Fail } from "@/lib/data/types";
import { checkPostPassword, checkTags, checkVis } from "@/lib/data/validate";
import type { Tx } from "../db";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid } from "../door";
import { attachToPost, refsFail } from "../files/refs";
import { isIdLike, newId } from "../ids";
import { hashPassword } from "../password";
import { cardLogsOf, objOf, versionsOf } from "../postInput";
import { boardRow, postWithTarget, postsWithTarget, readableIds, type Lock, type PostWithTarget } from "../posts";
import { dropMyDraft } from "./posts";

/**
 * 프로필형 쓰기(25 문서 6장 B8 · D4 4-5 · D5 7-6 · D7 10장 ①) — 가짜 문(lib/data/fake/card.ts)과 같은 이름 · 같은 차례 · 같은 답.
 *
 * - card_create · card_update = 쓰기 화면의 [올리기] · [고친 내용 저장]과 보기 화면의 바로 고치기(저절로 저장).
 *   고치기는 **쓴 사람만**(post.edit — 주인도 남의 카드는 못 고침 · D2 4-2). 보내지 않은 칸은 그대로 둬요.
 *   [올리기]하면 그 게시판의 내 쓰던 글 · 쓰기 화면에서 [고친 내용 저장](fromWriter)하면 그 카드의 내 고치던 내용을 지워요(D4 3-4).
 * - 그림은 **그림 파일만**(영상 · 글꼴 · 소리 파일은 거절 — 앨범과 같은 차례 · D10-B8) · "이 글의 것 또는 내가 올린 것"만(X1-15 · S17).
 * - 로그(card_log) = 내가 읽을 수 있는 포스팅 글만(D7 E15). 읽을 때는 양쪽을 다 읽을 수 있는 사람에게만(D7 G7 — B4의 get_post).
 * - 다른 버전(version) = **내가 쓴 카드끼리만**(D7 10장 ① · E16). 한 번 이으면 양쪽 카드에 보여요.
 *   휴지통에 간 카드와 이은 줄은 남겨 둬요(되살리면 다시 보이게 — 고르는 창에 안 나와서 화면이 보낼 수 없는 줄).
 * - card_tags = 편집 모드의 [태그 바꾸기] — 내 카드에만 · 남의 카드는 수만(E13). 못 읽는 카드가 섞이면 통째로 "없음".
 * - card_move · card_list_font = "내가 정한 순서" · 목록 글꼴 — 게시판 전체에 걸리는 값이라 주인 · [게시판 설정]만(D4 11장 8번 · E13).
 *   옮기기는 그 게시판 줄을 붙잡고 해요(둘이 동시에 옮겨도 번호가 섞이지 않게).
 * - find_cards = 다른 버전 고르는 창 — 승인된 사람 · **내 카드만**(F10 · D7 10장 ①).
 * 쓴 사람 · 쓴 때 · 게시판은 문이 정해요 — 화면이 보낸 값은 안 믿어요(D7 E3).
 */

type Raw = Record<string, unknown>;
const done = <T>(data: T) => ({ ok: true as const, data });

function refuse(a: ReturnType<typeof can>): Fail {
  if (a.result === "notfound") return NOT_FOUND;
  if (a.result === "blocked") return { ok: false, error: "blocked", reason: a.reason };
  return FORBIDDEN;
}

/** 읽을 수 있는 카드(못 읽으면 없는 것처럼 — 가짜 문 readableCard) */
async function readableCard(tx: Tx, v: Viewer, id: unknown, lock: Lock): Promise<PostWithTarget | null> {
  const x = await postWithTarget(tx, id, lock);
  if (!x || x.p.kind !== "card" || !isOk(can(v, "post.view", x.t))) return null;
  return x;
}

/* ── 카드 묶음 · 로그 · 다른 버전(가짜 문 cardInput과 같은 차례) ── */

type Parsed = { card: CardData; logs: string[]; versions: string[] };

async function cardInput(tx: Tx, v: Viewer, raw: { card?: unknown; logs?: unknown; versions?: unknown }, postId: string | null): Promise<Parsed | Fail> {
  const c = checkCard(raw.card, true);
  if (!c.ok) return invalid(c.field);
  const bad = await refsFail(tx, v, cardRefs(c.value), [], postId); // 그림 칸에는 그림 파일만 → 누구의 파일인가
  if (bad) return bad;
  const logs = await cardLogsOf(tx, raw.logs, postId, true);
  if (!Array.isArray(logs)) return logs;
  const versions = await versionsOf(tx, v, raw.versions, postId, true);
  if (!Array.isArray(versions)) return versions;
  return { card: c.value, logs, versions };
}

/** 로그 탭의 글을 새로(쓴 사람이 정한 차례 그대로) */
async function writeLogs(tx: Tx, id: string, ids: readonly string[]): Promise<void> {
  await tx`delete from app.post_links where kind = 'card_log' and a = ${id}`;
  if (ids.length)
    await tx`
      insert into app.post_links (a, b, kind, ord)
      select ${id}, x.b, 'card_log', (x.n - 1)::int from unnest(${ids as string[]}::text[]) with ordinality as x(b, n)`;
}

/** 이 카드의 다른 버전 줄을 새로 — 휴지통에 간 카드와 이은 줄은 남겨요(가짜 문 writeVersions) */
async function writeVersions(tx: Tx, id: string, ids: readonly string[]): Promise<void> {
  await tx`
    delete from app.post_links l
    where l.kind = 'version' and (l.a = ${id} or l.b = ${id})
      and not exists (select 1 from app.posts o where o.id = case when l.a = ${id} then l.b else l.a end and o.deleted_at is not null)`;
  if (ids.length)
    await tx`
      insert into app.post_links (a, b, kind, ord)
      select ${id}, x.b, 'version', (x.n - 1)::int from unnest(${ids as string[]}::text[]) with ordinality as x(b, n)
      on conflict (a, b, kind) do update set ord = excluded.ord`;
}

/** 비밀번호 · 공개 범위가 바뀌면 판 번호만 올려요(옛 통과표가 그 순간 안 먹게 · 비밀 줄은 지우지 않음 — X1-13 · D10-B6 91) */
async function bumpSecret(tx: Tx, postId: string, newPw: string | null): Promise<void> {
  const hash = newPw !== null ? await hashPassword(newPw) : null;
  const bumped = await tx`update app.post_secrets set pw_hash = coalesce(${hash}, pw_hash), rev = rev + 1 where post_id = ${postId} returning post_id`;
  if (!bumped.length && hash) await tx`insert into app.post_secrets (post_id, pw_hash, rev) values (${postId}, ${hash}, 1)`;
}

/* ── 올리기 ─────────────────────────────────────────────── */

type CreateIn = { boardId: unknown; input: Record<string, unknown> };

export const card_create = defineDoor<CreateIn, { id: string }>({
  name: "card_create",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { boardId: args[0], input: objOf(args[1]) } }),
  run: async (ctx, { boardId, input }) => {
    const v = ctx.viewer;
    const b = await boardRow(ctx.tx, boardId, "share");
    if (!b || b.t !== "board" || b.kind !== "card") return NOT_FOUND;
    const bt = boardTarget(b);
    const a = can(v, "post.create", bt);
    if (!isOk(a)) return refuse(a);

    const title = checkCardName(input.title);
    const vis = checkVis(input.vis);
    const tags = checkTags(input.tags);
    const bad = [title, vis, tags].filter((c) => !c.ok).map((c) => (c.ok ? "" : c.field));
    if (bad.length || !title.ok || !vis.ok || !tags.ok) return invalid(...bad);
    const choice = can(v, "post.vis_choice", { board: bt, vis: vis.value });
    if (!isOk(choice)) return refuse(choice); // 게시판보다 넓은 공개 범위는 거절(D7 E4)
    let pw: string | null = null;
    if (vis.value === "password") {
      const c = checkPostPassword(input.password);
      if (!c.ok) return invalid(c.field);
      pw = c.value;
    }
    const parsed = await cardInput(ctx.tx, v, input, null);
    if ("ok" in parsed) return parsed;

    const id = newId();
    await ctx.tx`
      insert into app.posts (id, board_id, kind, author_id, title, vis, tags, pinned, search_text, data, cover, created_at, updated_at)
      values (${id}, ${b.id}, 'card', ${v.id}, ${title.value}, ${vis.value}, ${tags.value}, false,
              ${cardSearchText(title.value, parsed.card)}, ${ctx.tx.json(parsed.card as never)}, null, ${ctx.now}::timestamptz, ${ctx.now}::timestamptz)`;
    if (pw !== null) await ctx.tx`insert into app.post_secrets (post_id, pw_hash, rev) values (${id}, ${await hashPassword(pw)}, 1)`;
    await attachToPost(ctx.tx, v.id, cardRefs(parsed.card), id); // 넣은 그림을 이 카드에 붙여요
    await writeLogs(ctx.tx, id, parsed.logs);
    await writeVersions(ctx.tx, id, parsed.versions);
    await dropMyDraft(ctx, v.id, b.id, null); // [올리기]를 누르면 쓰던 글은 지워져요(D4 3-4)
    return done({ id });
  },
});

/* ── 고치기(쓴 사람만) ──────────────────────────────────── */

type UpdateIn = { id: unknown; input: Record<string, unknown> };

/**
 * 쓰기 화면의 [고친 내용 저장](전부 보냄)과 보기 화면의 바로 고치기(공개 범위 · 비밀번호는 안 보냄)가 같이 써요.
 * 공개 범위를 바꿀 때만 게시판과 견줘요(앨범 · 메모와 같은 규칙 · F20 ②).
 */
export const card_update = defineDoor<UpdateIn, { id: string }>({
  name: "card_update",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0], input: objOf(args[1]) } }),
  run: async (ctx, { id, input }) => {
    const v = ctx.viewer;
    const found = await readableCard(ctx.tx, v, id, "update");
    if (!found) return NOT_FOUND;
    const { p, t } = found;
    const a = can(v, "post.edit", t);
    if (!isOk(a)) return refuse(a);

    const title = input.title === undefined ? { ok: true as const, value: p.title } : checkCardName(input.title);
    const vis = input.vis === undefined ? { ok: true as const, value: p.vis } : checkVis(input.vis);
    const tags = input.tags === undefined ? { ok: true as const, value: p.tags } : checkTags(input.tags);
    const bad = [title, vis, tags].filter((c) => !c.ok).map((c) => (c.ok ? "" : c.field));
    if (bad.length || !title.ok || !vis.ok || !tags.ok) return invalid(...bad);
    if (vis.value !== p.vis) {
      const choice = can(v, "post.vis_choice", { board: t.board, vis: vis.value });
      if (!isOk(choice)) return refuse(choice);
    }
    let newPw: string | null = null;
    if (vis.value === "password") {
      // 칸을 비워 두면 지금 비밀번호 그대로(D4 3-5) · 처음 비밀번호로 바꾸면 꼭 써야 해요
      const keep = (input.password === undefined || input.password === "") && p.vis === "password";
      if (!keep) {
        const c = checkPostPassword(input.password);
        if (!c.ok) return invalid(c.field);
        newPw = c.value;
      }
    }
    const parsed = await cardInput(ctx.tx, v, { card: input.card === undefined ? p.data : input.card, logs: input.logs, versions: input.versions }, p.id);
    if ("ok" in parsed) return parsed;

    await ctx.tx`
      update app.posts set title = ${title.value}, vis = ${vis.value}, tags = ${tags.value}, data = ${ctx.tx.json(parsed.card as never)},
        search_text = ${cardSearchText(title.value, parsed.card)}, updated_at = ${ctx.now}::timestamptz
      where id = ${p.id}`;
    if (newPw !== null || vis.value !== p.vis) await bumpSecret(ctx.tx, p.id, newPw);
    await attachToPost(ctx.tx, v.id, cardRefs(parsed.card), p.id);
    if (input.logs !== undefined) await writeLogs(ctx.tx, p.id, parsed.logs);
    if (input.versions !== undefined) await writeVersions(ctx.tx, p.id, parsed.versions);
    if (input.fromWriter === true) await dropMyDraft(ctx, v.id, p.board_id, p.id); // 쓰기 화면에서 저장하면 고치던 내용은 지워요
    return done({ id: p.id });
  },
});

/* ── 편집 모드: 태그 바꾸기 · 내가 정한 순서 · 목록 글꼴 ──── */

type TagsIn = { ids: unknown; tags: unknown };

/** [태그 바꾸기] — 고른 카드의 태그를 고른 태그로 바꿔요(0개도 돼요). 내 카드에만 · 남의 카드는 수만 */
export const card_tags = defineDoor<TagsIn, { changed: number; skipped: number }>({
  name: "card_tags",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { ids: args[0], tags: args[1] } }),
  run: async (ctx, { ids, tags: tagsRaw }) => {
    const v = ctx.viewer;
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > CARD_LIMITS.batch) return invalid("ids");
    const tags = checkTags(tagsRaw);
    if (!tags.ok) return invalid("tags");
    // 고른 줄을 번호 차례로 한꺼번에 붙잡아요(서로 기다리다 멈추지 않게)
    const found = await postsWithTarget(ctx.tx, ids.filter((x): x is string => typeof x === "string"), "update");
    const mine: string[] = [];
    let skipped = 0;
    for (const id of new Set(ids)) {
      const x = typeof id === "string" ? found.get(id) : undefined;
      if (!x || x.p.kind !== "card" || !isOk(can(v, "post.view", x.t))) return NOT_FOUND; // 못 읽는 카드가 하나라도 섞이면 통째로 없는 것처럼
      if (isOk(can(v, "post.edit", x.t))) mine.push(x.p.id);
      else skipped++;
    }
    if (mine.length) await ctx.tx`update app.posts set tags = ${tags.value}, updated_at = ${ctx.now}::timestamptz where id = any(${mine})`;
    return done({ changed: mine.length, skipped });
  },
});

/**
 * [앞으로 / 뒤로 옮기기] — 내가 읽을 수 있는 카드 가운데 바로 앞 · 뒤 카드와 자리를 바꿔요.
 * 못 읽는 카드는 건너뛰어요(그 자리는 그대로 — 못 읽는 카드의 자리를 알리지 않게). 처음 옮길 때 지금 차례로 번호를 매겨요.
 */
export const card_move = defineDoor<{ id: unknown; dir: unknown }, { done: true }>({
  name: "card_move",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0], dir: args[1] } }),
  run: async (ctx, { id, dir }) => {
    const v = ctx.viewer;
    const found = await readableCard(ctx.tx, v, id, "none");
    if (!found) return NOT_FOUND;
    if (dir !== "up" && dir !== "down") return invalid("dir");
    const a = can(v, "board.card_order");
    if (!isOk(a) || !isOk(can(v, "board.view", found.t.board))) return refuse(a);
    // 그 게시판 줄을 붙잡아요 — 둘이 동시에 옮기면 늦은 쪽은 먼저 옮긴 뒤의 차례를 봐요
    await boardRow(ctx.tx, found.p.board_id, "update");
    const rows = (await ctx.tx`
      select id, manual_ord, created_at from app.posts where board_id = ${found.p.board_id} and kind = 'card'`) as unknown as Raw[];
    const all = rows.map((r) => ({ id: r.id as string, manual_ord: (r.manual_ord as number | null) ?? null, created_at: (r.created_at as Date).toISOString() })).sort(byManualOrder);
    const readable = await readableIds(ctx.tx, all.map((r) => r.id));
    const seen = all.filter((r) => readable.has(r.id));
    const i = seen.findIndex((r) => r.id === found.p.id);
    const j = dir === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= seen.length) return done({ done: true as const }); // 끝이면 그대로
    const ord = new Map(all.map((r, k) => [r.id, k + 1]));
    const x = ord.get(found.p.id)!;
    ord.set(found.p.id, ord.get(seen[j]!.id)!);
    ord.set(seen[j]!.id, x);
    const changed = all.filter((r) => r.manual_ord !== ord.get(r.id));
    if (changed.length)
      await ctx.tx`
        update app.posts p set manual_ord = x.n
        from unnest(${changed.map((r) => r.id)}::text[], ${changed.map((r) => ord.get(r.id)!)}::int[]) as x(id, n)
        where p.id = x.id`;
    return done({ done: true as const });
  },
});

/** 목록 글꼴(이름 · 제목 / 본문) — 주인 · [게시판 설정]만 · 기본 글꼴 넷 또는 null(테마 글꼴) */
export const card_list_font = defineDoor<{ boardId: unknown; raw: unknown }, { done: true }>({
  name: "card_list_font",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { boardId: args[0], raw: args[1] } }),
  run: async (ctx, { boardId, raw }) => {
    const v = ctx.viewer;
    const b = await boardRow(ctx.tx, boardId, "update");
    if (!b || b.t !== "board" || b.deleted_at !== null || b.kind !== "card" || !isOk(can(v, "board.view", boardTarget(b)))) return NOT_FOUND;
    const a = can(v, "board.card_order");
    if (!isOk(a)) return refuse(a);
    const o = objOf(raw);
    const pick = (x: unknown) => (x === null || x === undefined ? null : (BASE_FONTS as readonly unknown[]).includes(x) ? (x as CardFont["name"]) : undefined);
    const name = pick(o.name);
    const body = pick(o.body);
    if (name === undefined || body === undefined) return invalid("font");
    const font: CardFont = { name, body };
    await ctx.tx`update app.boards set list_font = ${ctx.tx.json(font as never)} where id = ${b.id}`;
    return done({ done: true as const });
  },
});

/* ── 다른 버전 고르는 창 ─────────────────────────────────── */

/** 내가 쓴 카드(모든 프로필 게시판 · 휴지통 빼고)를 이름으로 찾아요. 지금 카드는 빼요 — 그 사람으로 내려가서 읽어요 */
export const find_cards = defineDoor<{ q: unknown; exclude: unknown }, CardVersion[]>({
  name: "find_cards",
  mode: "read",
  open: "anyone",
  input: (args) => {
    const o = objOf(args[0]);
    return { ok: true, value: { q: o.q, exclude: o.exclude } };
  },
  run: async (ctx, input) => {
    const { tx, viewer: v } = ctx;
    if (!v.id || !isOk(can(v, "draft.own", { owner_id: v.id }))) return FORBIDDEN; // 승인된 사람만
    const q = typeof input.q === "string" ? input.q.trim().toLowerCase() : "";
    const exclude = isIdLike(input.exclude) ? input.exclude : "";
    // 읽기 규칙이 못 읽는 카드 · 휴지통 카드를 처음부터 안 줘요. 먼저 가벼운 칸(이름 · 버전 이름 · 때)만 받아 찾고 줄 세운 뒤,
    // 보여 줄 만큼만 통째로 받아요(카드가 많아도 가볍게 — 24 문서 R2). 내 카드인가는 화면과 같은 can()으로 다시
    const light = ((await tx`
      select id, title, created_at, coalesce(data -> 'ver' ->> 'name', '') as vname
      from app.posts where kind = 'card' and author_id = ${v.id} and id <> ${exclude}`) as unknown as Raw[])
      .map((r) => ({ id: r.id as string, title: (r.title as string) ?? "", at: (r.created_at as Date).toISOString(), vname: readCard({ ver: { name: r.vname } }).ver.name }))
      .filter((r) => !q || r.title.toLowerCase().includes(q) || r.vname.toLowerCase().includes(q))
      .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.id.localeCompare(b.id)));
    const hits: CardVersion[] = [];
    for (let i = 0; i < light.length && hits.length < CARD_LIMITS.find; i += CARD_LIMITS.find) {
      const ids = light.slice(i, i + CARD_LIMITS.find).map((r) => r.id);
      const found = await postsWithTarget(tx, ids);
      for (const id of ids) {
        const x = found.get(id);
        if (x && isOk(can(v, "post.view", x.t)) && isOk(can(v, "post.edit", x.t)) && hits.length < CARD_LIMITS.find) hits.push(versionItem(x.p));
      }
    }
    return done(hits);
  },
});
