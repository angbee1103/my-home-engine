import "server-only";
import { createHash } from "node:crypto";
import { memberish } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import type { Tx } from "@/lib/server/db";
import { FORBIDDEN, defineDoor, invalid } from "@/lib/server/door";
import { isIdLike } from "@/lib/server/ids";
import { kindsOf } from "../../alarms";
import { worldCan } from "../../can";
import { W_NOTIFY } from "../../keys";
import { UNREAD } from "../../limits";
import type { PlayPrefs, PrefPatch } from "../../types";
import { done, isFail, peekWorld, type Raw } from "../common";
import { recountRoom } from "../roomNotes";
import { peekRoom } from "../rooms";

/**
 * 내 세계 설정(W2-③ · D6a 4-5) — 고정 · 음소거 · 읽은 곳 · 알림 켬/끔. **늘 자기 줄에만** 적어요(GM · 홈 주인도 남의 것은 0줄 — N12 · Y18).
 * 로그인한 사람(멤버부터 · 세계 전용 멤버)이면 구경 중에도 돼요 — 행동이 아니라 내 화면 설정이에요. 손님 · 승인 대기는 서버에 아무것도 안 남겨요.
 * 두 번 닿아도 같은 결과라(켬/끔 · 더 뒤의 때) 번호표가 없어요.
 */
export const keepsPrefs = (v: Viewer): boolean => v.id !== null && (memberish(v) || v.role === "world_only");
/** 입장 주의사항의 지문 — 글이 바뀌면 달라져요 */
export const noticeMark = (text: string): string => createHash("sha256").update(text).digest("base64url").slice(0, 32);

/** 그 사람으로 내려가서 읽어요(본인 줄뿐) — 로그인하지 않았으면 null */
export async function readPrefsOf(tx: Tx, v: Viewer, world: string, /** GM의 알림 기본값(규칙 묶음의 `al`) — 내려가서는 못 읽어서 부르는 쪽이 넘겨요 */ al: unknown): Promise<PlayPrefs | null> {
  if (!keepsPrefs(v)) return null;
  const [p] = (await tx`
    select p.pins, p.mutes, p.kinds, n.called_only
      from (select 1) x left join app.w_prefs p on p.world_id = ${world} and p.member_id = ${v.id} left join app.w_notify n on n.member_id = ${v.id}`) as unknown as Raw[];
  return { pins: (p?.pins as string[] | null) ?? [], mutes: (p?.mutes as string[] | null) ?? [], kinds: kindsOf(al, p?.kinds), called_only: p?.called_only === true };
}

/** GM이 정한 알림 기본값(서버 그대로 읽어요) */
const alOf = async (tx: Tx, world: string): Promise<unknown> => ((await tx`select rules -> 'al' as al from app.w_world_private where world_id = ${world}`) as unknown as Raw[])[0]?.al;

/** 여기까지 읽었어요 — at = 화면에 보인 마지막 글의 때(뒤로는 안 가요) · here = 지금 이 방을 보고 있나(보는 동안은 이 방의 알림이 안 와요). 답 = 읽음이 된 알림 수 */
export const w_seen = defineDoor<{ room: unknown; at: Date | null; here: boolean }, { n: number }>({
  name: "w_seen",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const at = args[1] === null ? null : typeof args[1] === "string" && args[1].length <= 40 ? new Date(args[1]) : undefined;
    if (at === undefined || (at && Number.isNaN(at.getTime())) || typeof args[2] !== "boolean") return { ok: false, fail: invalid("at") };
    return { ok: true, value: { room: args[0], at, here: args[2] } };
  },
  run: async (ctx, { room, at, here }) => {
    const { tx, viewer: v, now } = ctx;
    const r = await peekRoom(ctx, room);
    if (isFail(r)) return r;
    if (!keepsPrefs(v)) return FORBIDDEN;
    // 기기 시계를 믿지 않아요 — 그 방의 마지막 글보다 뒤로는 못 적어요
    const [last] = (await tx`select least(${at}::timestamptz, last_at) as at from app.w_rooms where id = ${r.id}`) as unknown as { at: Date | null }[];
    const read = at && last?.at ? tx.json({ [r.id]: last.at.toISOString() }) : tx.json({});
    await tx`
      insert into app.w_prefs (world_id, member_id, since, reads, here_room, here_at, updated_at)
      values (${r.w.id}, ${v.id}, ${now}::timestamptz, ${read}, ${here ? r.id : null}, ${now}::timestamptz, ${now}::timestamptz)
      on conflict (world_id, member_id) do update
        set reads = case when (app.w_prefs.reads ->> ${r.id})::timestamptz >= (excluded.reads ->> ${r.id})::timestamptz then app.w_prefs.reads else app.w_prefs.reads || excluded.reads end,
            here_room = case when ${here} then ${r.id} when app.w_prefs.here_room = ${r.id} then null else app.w_prefs.here_room end,
            here_at = excluded.here_at, updated_at = excluded.updated_at`;
    return done({ n: at ? await recountRoom(tx, r.id, now, { to: [v.id!] }) : 0 });
  },
});

/** 보낸 것 하나만 읽어요(여러 개를 섞어 보내면 값이 틀림) */
function readPatch(raw: unknown): PrefPatch | null {
  if (!raw || typeof raw !== "object" || Object.keys(raw).length !== 1) return null;
  const o = raw as Raw;
  if (typeof o.called_only === "boolean") return { called_only: o.called_only };
  for (const k of ["pin", "mute"] as const) {
    const x = o[k] as Raw | undefined;
    if (x && isIdLike(x.room) && typeof x.on === "boolean") return k === "pin" ? { pin: { room: x.room, on: x.on } } : { mute: { room: x.room, on: x.on } };
  }
  const x = o.kind as Raw | undefined;
  const key = W_NOTIFY.find((k) => k === x?.key);
  return key && typeof x!.on === "boolean" ? { kind: { key, on: x!.on } } : null;
}

export const w_pref_set = defineDoor<{ world: unknown; patch: PrefPatch }, PlayPrefs>({
  name: "w_pref_set",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const patch = readPatch(args[1]);
    return patch ? { ok: true, value: { world: args[0], patch } } : { ok: false, fail: invalid("patch") };
  },
  run: async (ctx, { world, patch }) => {
    const { tx, viewer: v, now } = ctx;
    const w = await peekWorld(ctx, world);
    if (isFail(w)) return w;
    if (!keepsPrefs(v) || worldCan(v, "world.enter", w.t).result !== "ok") return FORBIDDEN;
    if ("called_only" in patch) {
      await tx`
        insert into app.w_notify (member_id, called_only, updated_at) values (${v.id}, ${patch.called_only}, ${now}::timestamptz)
        on conflict (member_id) do update set called_only = excluded.called_only, updated_at = excluded.updated_at`;
      return done((await readPrefsOf(tx, v, w.id, await alOf(tx, w.id)))!);
    }
    await tx`insert into app.w_prefs (world_id, member_id, since) values (${w.id}, ${v.id}, ${now}::timestamptz) on conflict do nothing`;
    if ("kind" in patch) await tx`update app.w_prefs set kinds = kinds || ${tx.json({ [patch.kind.key]: patch.kind.on })}, updated_at = ${now}::timestamptz where world_id = ${w.id} and member_id = ${v.id}`;
    else {
      const col = "pin" in patch ? "pins" : "mutes";
      const { room, on } = "pin" in patch ? patch.pin : patch.mute;
      if (on) {
        const r = await peekRoom(ctx, room); // 못 읽는 방은 없는 방과 같은 답(Y42)
        if (isFail(r)) return r;
        if (r.w.id !== w.id) return invalid("room");
        const [c] = (await tx`select cardinality(${tx(col)}) as n from app.w_prefs where world_id = ${w.id} and member_id = ${v.id} for update`) as unknown as Raw[];
        if (Number(c!.n) >= UNREAD.keep) return invalid("too_many");
      }
      await tx`
        update app.w_prefs set ${tx(col)} = array_remove(${tx(col)}, ${room as string}) || ${on ? [room as string] : []}::text[], updated_at = ${now}::timestamptz
         where world_id = ${w.id} and member_id = ${v.id}`;
      if (on && col === "mutes") await tx`delete from app.notifications where to_id = ${v.id} and group_key in (${`w_msg:${room}`}, ${`w_call:${room}`}) and read_at is null`;
    }
    return done((await readPrefsOf(tx, v, w.id, await alOf(tx, w.id)))!);
  },
});

/** 입장 주의사항을 읽었어요(구경하는 사람) — 다른 기기에서도 다시 안 물어요. GM이 글을 고치면 다시 물어요 */
export const w_notice_ok = defineDoor<{ world: unknown }, { done: true }>({
  name: "w_notice_ok",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { world: args[0] } }),
  run: async (ctx, { world }) => {
    const { tx, viewer: v, now } = ctx;
    const w = await peekWorld(ctx, world);
    if (isFail(w)) return w;
    if (!keepsPrefs(v)) return FORBIDDEN;
    await tx`
      insert into app.w_prefs (world_id, member_id, since, notice) values (${w.id}, ${v.id}, ${now}::timestamptz, ${noticeMark(w.row.notice as string)})
      on conflict (world_id, member_id) do update set notice = excluded.notice, updated_at = ${now}::timestamptz`;
    return done({ done: true });
  },
});
