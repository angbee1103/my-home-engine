import "server-only";
import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import { checkSettings, readSettings } from "@/lib/book/settings";
import { BOOK_PRESETS } from "@/lib/config/limits";
import type { BookPreset } from "@/lib/data/types";
import { cleanName } from "@/lib/text/names";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid } from "../door";
import { isIdLike, newId } from "../ids";

/**
 * 리플레이북 설정 묶음(25 문서 6장 B9 · D3 5-4 · D4 4-7) — 가짜 문(lib/data/fake/book.ts)과 같은 이름 · 같은 답.
 *
 * 누가: **본인만**(쓰던 글과 같은 규칙 — can "draft.own": 승인된 멤버 · 공동 작성자 · 주인이 자기 묶음만).
 * 주인 · 공동 작성자도 남의 묶음은 못 보고 못 지워요(번호를 알아도 "없음"). 손님 · 승인 대기 · 세계 전용 멤버는 거절.
 * 읽기는 "그 사람으로 내려가서"(0008 read_book_presets — 본인 줄만) · 쓰기는 본인 줄에만(owner_id 조건).
 * 같은 이름이면 그 묶음을 덮어써요 · 한 사람 BOOK_PRESETS.max개까지(내 멤버 줄을 붙잡고 세서 둘이 동시에 저장해도 한도 안).
 */

type Raw = Record<string, unknown>;
const done = <T>(data: T) => ({ ok: true as const, data });
const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v));
const out = (r: Raw): BookPreset => ({ id: r.id as string, name: r.name as string, settings: readSettings(r.settings), updated_at: iso(r.updated_at) });

/** 이 사람이 설정 묶음을 쓸 수 있나(본인 것만) */
const me = (v: Viewer): string | null => (v.id !== null && isOk(can(v, "draft.own", { owner_id: v.id })) ? v.id : null);

export const book_presets_mine = defineDoor<null, BookPreset[]>({
  name: "book_presets_mine",
  mode: "read",
  open: "anyone",
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => {
    const id = me(ctx.viewer);
    if (!id) return FORBIDDEN;
    const rows = (await ctx.tx`select id, name, settings, updated_at from app.book_presets where owner_id = ${id} order by updated_at, id`) as unknown as Raw[];
    return done(rows.map(out));
  },
});

export const book_preset_save = defineDoor<{ input: Record<string, unknown> }, BookPreset>({
  name: "book_preset_save",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { input: (args[0] && typeof args[0] === "object" ? args[0] : {}) as Record<string, unknown> } }),
  run: async (ctx, { input }) => {
    const id = me(ctx.viewer);
    if (!id) return FORBIDDEN;
    const name = typeof input.name === "string" ? cleanName(input.name) : "";
    if (!name || [...name].length > BOOK_PRESETS.name) return invalid("name");
    const st = checkSettings(input.settings);
    if (!st.ok) return invalid("settings");
    // 내 멤버 줄을 붙잡고 세요(둘이 동시에 새 이름을 저장해도 한도를 넘지 않게)
    await ctx.tx`select 1 from app.members where id = ${id} for update`;
    const mine = (await ctx.tx`select id, name from app.book_presets where owner_id = ${id}`) as unknown as Raw[];
    const same = mine.find((r) => r.name === name);
    if (!same && mine.length >= BOOK_PRESETS.max) return { ok: false, error: "blocked", reason: "full" };
    const rowId = (same?.id as string | undefined) ?? newId();
    const [r] = (await ctx.tx`
      insert into app.book_presets (id, owner_id, name, settings, updated_at)
      values (${rowId}, ${id}, ${name}, ${ctx.tx.json(st.value as never)}, ${ctx.now}::timestamptz)
      on conflict (id) do update set settings = excluded.settings, updated_at = excluded.updated_at
      returning id, name, settings, updated_at`) as unknown as Raw[];
    return done(out(r!));
  },
});

/** 지우기 · 남의 것 · 없는 것은 같은 "없음" */
export const book_preset_delete = defineDoor<{ id: unknown }, { done: true }>({
  name: "book_preset_delete",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  run: async (ctx, { id }) => {
    const owner = me(ctx.viewer);
    if (!owner) return FORBIDDEN;
    if (!isIdLike(id)) return NOT_FOUND;
    const gone = await ctx.tx`delete from app.book_presets where id = ${id} and owner_id = ${owner} returning id`;
    return gone.length ? done({ done: true as const }) : NOT_FOUND;
  },
});
