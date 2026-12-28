import "server-only";
import type { Tx } from "@/lib/server/db";
import type { DoorCtx } from "@/lib/server/door";
import { fighting, type Board, type Run } from "../engine/run";
import { die } from "../engine/death";
import { bodyStep } from "../engine/body";
import type { Kit, Sheet } from "../engine/types";
import { combatSetOf } from "../battleSet";
import { readEnemy, type EnemyDef } from "../enemies";
import { readTracker, type TrackerDef } from "../trackers";
import type { Block } from "../engine/blocks";
import { walk } from "../engine/blocks";
import { BATTLE, WAKE } from "../limits";
import { FT } from "../textBattle";
import { voidWaits } from "./asks";
import type { Raw } from "./common";
import { addLine } from "./lines";

/**
 * 전투 · 사망의 DB 쪽(W8-① · D11-W8-1). 셈은 engine/battle.ts · death.ts가 알아요.
 * 전투 자체는 표가 없어요 — 도는 흐름(w_runs.data) 안의 기다림이에요. 여기는 적을 읽기 · 싸우는 중인가 · 몸 상태 적기 · 2분 전 알림뿐.
 */

/** 블록이 부르는 적 번호(판에 그 적을 같이 실으려고) */
export function battleRefs(list: readonly Block[]): string[] {
  const out = new Set<string>();
  walk(list, (b) => { if (b.t === "battle") for (const f of b.v.foes) if (f.n) out.add(f.n); });
  return [...out];
}
/** 적이 나올 수 있는 판이면(블록 · 추적자) "전멸하면 깨어날 장소"도 실어요 */
export function wakeRefs(rules: unknown, foes: readonly string[]): string[] {
  const c = combatSetOf(rules);
  return c.wipe === "faint" && c.wipeTo && foes.length ? [c.wipeTo] : [];
}
export const trackersOf = (rows: readonly Raw[]): TrackerDef[] => rows.map((r) => readTracker(r.id as string, r.name as string, r.data));
export const enemiesOf = (rows: readonly Raw[]): Map<string, EnemyDef> => new Map(rows.map((r) => [r.id as string, readEnemy(r.id as string, r.name as string, r.data)]));

/** 그 가운데 이 방에서 싸우는 중인 캐릭터가 있나 — 전투 중에는 물건 쓰기 · 장착 · 회복 · 스킬을 행동 줄에서만 해요 */
export async function anyFighting(tx: Tx, room: string, chars: readonly string[]): Promise<boolean> {
  return (await tx`select 1 from app.w_runs where room_id = ${room} and data #>> '{wait,t}' = 'battle' and bound && ${[...chars]}::text[]`).length > 0;
}
export const fightingNow = (b: Board, chars: readonly string[]): boolean => { const l = fighting(b.run); return chars.some((c) => l.includes(c)); };
/**
 * 그 가운데 이 세계의 **어느 방에서든** 싸우는 중인 캐릭터가 있나(전투 · 변이 전투 · 대련) — 캐릭터는 여러 방에 들 수 있어서, 싸우는 사람을 다른 방에서 돕는 길
 * (물건 쓰기 · 스킬 · 회복 창)과 페어를 바꾸는 길은 이것으로 막아요(D11-review-8 3장 ① — 전에는 "이 방의 전투"만 봤어요). 부르는 쪽이 그 캐릭터들을 잠근 뒤에 봐요
 */
export async function fightingAnywhere(tx: Tx, world: string, chars: readonly string[]): Promise<boolean> {
  if (!chars.length) return false;
  return (await tx`select 1 from app.w_runs where world_id = ${world} and data #>> '{wait,t}' = 'battle' and bound && ${[...chars]}::text[] limit 1`).length > 0;
}
/**
 * 그 캐릭터가 이 세계의 어느 방에서든 전투의 명단에 들어 있나 — 쓰러져서 빠진 사람도 명단에는 남아요(묶이지는 않아요).
 * 부활 버튼은 이것으로 막아요: 쓰러진 캐릭터가 다른 방에도 들어 있으면 그 방에서 버튼을 눌러 전투에 몇 번이고 돌아올 수 있었어요(D11-review-8 3장 ②)
 */
export async function listedInBattle(tx: Tx, world: string, char: string): Promise<boolean> {
  return (await tx`select 1 from app.w_runs where world_id = ${world} and data #>> '{wait,t}' = 'battle' and data #> '{wait,who}' ? ${char} limit 1`).length > 0;
}

/** 가방 · 상태창의 문에서 막대가 바뀐 캐릭터의 몸 상태 — 닿은 수치의 문구 · 광기 증상 · 변이(W8-②-나) · 사망. 방에 한 줄씩(판이 있는 문은 엔진이 해요) */
export async function fallIn(ctx: DoorCtx, room: { id: string; chars: readonly string[] } | undefined, after: Map<string, Sheet>, kit: Kit): Promise<void> {
  if (!room) return;
  for (const [id, s] of after) {
    if (!room.chars.includes(id) || !s.alive) continue;
    const got = bodyStep(s, kit);
    if (got.s !== s) after.set(id, got.s);
    for (const text of got.lines) await addLine(ctx.tx, room.id, ctx.now, { kind: "sys", by: null, text, scope: "room", to: [] });
    if (!got.died) continue;
    after.set(id, die(got.s));
    await addLine(ctx.tx, room.id, ctx.now, { kind: "sys", by: null, text: FT.dead(s.name), scope: "room", to: [] });
  }
}
/** 몸 상태가 바뀐 것만 적어요 — 사망하면 걸어 둔 교환 · 부탁은 저절로 취소(D6b 18장) */
export async function saveBody(tx: Tx, was: Sheet | undefined, s: Sheet, now: Date): Promise<void> {
  if (!was || (was.alive === s.alive && !was.mut === !s.mut)) return;
  await tx`update app.w_characters set body = ${!s.alive ? "dead" : s.mut ? "mutated" : "ok"}, updated_at = ${now}::timestamptz where id = ${s.id} and owner_id is not null`;
  if (s.alive || !was.alive) return;
  await voidWaits(tx, { chars: [s.id] }, now);
  // 기다리던 페어 신청도 사라져요 — 맺은 페어는 그대로(D11-W8-3 3장)
  await tx`delete from app.w_pairs where at is null and (a = ${s.id} or b = ${s.id})`;
}

/** 라운드가 끝나기 2분 전 — 시간이 그보다 짧거나 멈춰 있으면 없어요 */
export function warnAt(run: Run, now: number): Date | null {
  const w = run.wait;
  if (w?.t !== "battle" || w.ends === null) return null;
  const at = w.ends - BATTLE.warnSec * 1000;
  return at > now ? new Date(at) : null;
}
/** 알릴 때가 된 전투를 집어 비우고, 아직 행동을 안 낸 캐릭터들을 돌려줘요(두 곳에서 같이 불려도 한 번 — R37) */
export async function dueBattles(tx: Tx, world: string, now: Date): Promise<string[]> {
  const rows = (await tx`
    with d as (select id from app.w_runs where world_id = ${world} and warn_at <= ${now}::timestamptz order by id limit ${WAKE.each} for update skip locked)
    update app.w_runs t set warn_at = null from d where t.id = d.id returning t.data`) as unknown as Raw[];
  return rows.flatMap((r) => { const run = r.data as Run; const w = run.wait; return w?.t === "battle" && w.left === null ? fighting(run).filter((c) => !w.acts[c]) : []; });
}
