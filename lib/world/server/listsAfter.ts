import "server-only";
import type { DoorCtx } from "@/lib/server/door";
import { sameValue } from "../input";
import type { ListKind } from "../keys";
import { LIST_VIEW } from "../limits";
import { readPet } from "../pets";
import type { Raw, WorldLine } from "./common";
import { replanPets, restartClock } from "./lively";
import { noteSkill } from "./note";
import { noteEdit } from "./recent";

/** 저장한 항목 — was = 전의 줄(새 항목이면 없음) */
export type Saved = { id: string; kind: ListKind; n: string; d: Raw; hidden: boolean; owner: string | null; was?: Raw };
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});

/** 목록을 고친 뒤의 뒷정리(목록 저장 · 표 붙여넣기 · 되돌리기가 같이) — 게이지의 시계 · 펫의 배고픔 · 스킬 주인에게 알림 · 최근 고친 것 */
export async function afterLists(ctx: DoorCtx, w: Pick<WorldLine, "id">, saved: readonly Saved[], owners: Iterable<string>, what: readonly string[]): Promise<void> {
  const { tx, now } = ctx;
  for (const o of new Set(owners)) {
    const [ch] = (await tx`select owner_id from app.w_characters where id = ${o}`) as unknown as Raw[];
    if (ch?.owner_id) await noteSkill(ctx, w, ch.owner_id as string, o);
  }
  // 줄어드는 때가 바뀌었거나 다시 보이는 게이지는 지금부터 세요 — 그동안 밀린 몫이 한꺼번에 깎이지 않게(D11-W7-4 12-9)
  const old = (x: Saved) => obj(x.was?.data);
  if (saved.some((x) => x.kind === "gauge" && x.was && ((x.was.hidden === true && !x.hidden) || old(x).when !== x.d.when || old(x).hours !== x.d.hours))) await restartClock(tx, [w.id], now);
  const pets = saved.filter((x) => x.kind === "pet" && x.was && (["hunger", "hp"] as const).some((k) => !sameValue(old(x)[k], x.d[k]))).map((x) => readPet(x.id, x.n, x.d, x.hidden));
  if (pets.length) await replanPets(tx, w.id, pets, now);
  await noteEdit(tx, w.id, ctx.viewer.id!, "list", what.slice(0, LIST_VIEW.note), now);
}
