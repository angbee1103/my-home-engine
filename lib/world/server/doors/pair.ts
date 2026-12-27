import "server-only";
import type { Fail } from "@/lib/data/types";
import type { Tx } from "@/lib/server/db";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid, type DoorCtx } from "@/lib/server/door";
import { isIdLike } from "@/lib/server/ids";
import { bondPair } from "../../bonds";
import { worldCan } from "../../can";
import type { CharBody } from "../../keys";
import { PAIR_ACTS, pairSetOf, type PairAct } from "../../pairs";
import { readSys } from "../../rollRules";
import type { PairDone } from "../../types";
import { done, isFail, onceDoor, peekWorld, refuse, stop, type Raw } from "../common";
import { sendCharNews, sendPairNews } from "../live";
import { clearPairNotes, notePair } from "../note";
import { lockInOrder } from "../once";

/**
 * 페어(W8-③-가 · 기획서 2장 · 시안 World-Battle "페어" · D11-W8-3 1-1 · Y175 ~ Y177 · R53) — 신청 · 수락 · 거절 · 신청 취소 · 풀기.
 *
 * - 방과 상관없어요(다른 방에 있어도 됨). 누르는 것은 그 캐릭터의 주인만 — GM도 자기 캐릭터로만.
 * - 차례: 번호표 → 세계(나눠 쥠) → 두 캐릭터 잠금(번호 차례) → 권한 → 칸 → 적기. 칸을 세는 것도 두 캐릭터를 잠근 뒤라, 동시에 온 수락이 칸을 넘기지 못해요(R53).
 * - 서로 신청하면 그 자리에서 맺어져요 · 내 캐릭터끼리는 누르면 바로(칸은 똑같이 씀).
 * - 둘 가운데 하나라도 전투 중이면 신청 · 수락 · 풀기가 막혀요(전투의 조건이 도중에 바뀌지 않게). 거절 · 신청 취소는 돼요.
 */

/** 쓴 칸 = 맺은 페어 + 보낸 신청(받은 신청은 안 세요) */
async function usedOf(tx: Tx, id: string): Promise<number> {
  const [r] = (await tx`select count(*)::int as n from app.w_pairs where (a = ${id} or b = ${id}) and (at is not null or from_char = ${id})`) as unknown as Raw[];
  return Number(r?.n ?? 0);
}
const fighting = async (tx: Tx, world: string, ids: readonly string[]): Promise<boolean> =>
  (await tx`select 1 from app.w_runs where world_id = ${world} and data #>> '{wait,t}' = 'battle' and bound && ${[...ids]}::text[] limit 1`).length > 0;

type In = { char: string; mate: string; act: PairAct; key: unknown };
export const w_pair = defineDoor<In, PairDone>({
  name: "w_pair",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const [char, mate, act, key] = args;
    const ok = isIdLike(char) && isIdLike(mate) && char !== mate && (PAIR_ACTS as readonly unknown[]).includes(act);
    return ok ? { ok: true, value: { char: char as string, mate: mate as string, act: act as PairAct, key } } : { ok: false, fail: invalid("pair") };
  },
  run: (ctx, input) => onceDoor<PairDone>(ctx, "w_pair", input.key, async () => work(ctx, input), { keep: false }),
});

async function work(ctx: DoorCtx, { char: me, mate, act }: In): Promise<Fail | { ok: true; data: PairDone }> {
  const { tx, viewer: v, now } = ctx;
  const [at] = (await tx`select world_id from app.w_characters where id = ${me}`) as unknown as Raw[];
  const w = await peekWorld(ctx, at?.world_id ?? null);
  if (isFail(w)) return w;
  await tx`select 1 from app.w_worlds where id = ${w.id} for share`;
  await lockInOrder(tx, { chars: [me, mate] });
  const rows = (await tx`select id, owner_id, body from app.w_characters where world_id = ${w.id} and state = 'ok' and owner_id is not null and id = any(${[me, mate]})`) as unknown as Raw[];
  const [c, m] = [rows.find((x) => x.id === me), rows.find((x) => x.id === mate)];
  // 남의 캐릭터 = 없는 캐릭터(같은 답 — Y175)
  if (!c || c.owner_id !== v.id) return FORBIDDEN;
  const go = worldCan(v, "pair.act", { ...w.t, own: true, body: c.body as CharBody });
  if (go.result !== "ok") return go.result === "hidden" ? FORBIDDEN : refuse(go);
  if (!m) return NOT_FOUND;
  const [p] = (await tx`select rules from app.w_world_private where world_id = ${w.id}`) as unknown as Raw[];
  if (!readSys((p?.rules as Raw | null)?.sys).pair) return stop("pair_off");
  const max = pairSetOf(p?.rules).n;
  const [a, b] = bondPair(me, mate);
  const [row] = (await tx`select from_char, at from app.w_pairs where a = ${a} and b = ${b}`) as unknown as Raw[];
  const st = !row ? "none" : row.at ? "pair" : row.from_char === me ? "sent" : "got";
  const other = m.owner_id as string;
  const both = [me, mate];
  const gone = async () => void (await tx`delete from app.w_pairs where a = ${a} and b = ${b}`);
  /** 맺기 — 상대가 보낸 신청은 이미 상대의 칸을 쓰고 있어요(내 캐릭터끼리 바로 맺을 때만 상대도 새 칸) */
  const make = async (fresh: boolean): Promise<Fail | { ok: true; data: PairDone }> => {
    if ((await usedOf(tx, me)) >= max) return stop("pair_full");
    if ((await usedOf(tx, mate)) + (fresh ? 1 : 0) > max) return stop("pair_full_to");
    await tx`
      insert into app.w_pairs (world_id, a, b, from_char, at, created_at) values (${w.id}, ${a}, ${b}, ${me}, ${now}::timestamptz, ${now}::timestamptz)
      on conflict (a, b) do update set at = excluded.at`;
    await clearPairNotes(tx, a, b, now);
    await notePair(ctx, w.id, other, "made", a, b);
    await sendPairNews(tx, both);
    return done({ st: "pair" });
  };

  if (act === "no" || act === "cancel") {
    if (st !== (act === "no" ? "got" : "sent")) return stop("pair_gone");
    await gone();
    await clearPairNotes(tx, a, b, now);
    await sendCharNews(tx, both);
    return done({ st: "none" });
  }
  if (act === "end" ? st !== "pair" : act === "yes" ? st !== "got" : st === "pair" || st === "sent") return stop(act === "ask" ? "late" : "pair_gone");
  if (act !== "end" && m.body === "dead") return stop("target_gone");
  if (await fighting(tx, w.id, both)) return stop("pair_busy");
  if (act === "end") {
    await gone();
    await notePair(ctx, w.id, other, "ended", a, b);
    await sendPairNews(tx, both);
    return done({ st: "none" });
  }
  // 수락 · 서로 신청함 · 내 캐릭터끼리
  if (st === "got") return make(false);
  if (other === v.id) return make(true);
  if ((await usedOf(tx, me)) >= max) return stop("pair_full");
  await tx`insert into app.w_pairs (world_id, a, b, from_char, created_at) values (${w.id}, ${a}, ${b}, ${me}, ${now}::timestamptz)`;
  await notePair(ctx, w.id, other, "asked", a, b);
  await sendCharNews(tx, both);
  return done({ st: "sent" });
}
