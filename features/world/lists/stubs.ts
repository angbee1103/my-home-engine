"use client";
/** 다른 화면의 것을 그 자리에서 이름만 만들기(시안 5차 "이름만 만들기") — 누르는 순간 덜 채운 것으로 바로 저장돼요. 못 만들었으면 id가 빈 글 */
import { w_list_save, w_place_save } from "@/lib/world/data";
import type { ListKind } from "@/lib/world/keys";
import { newData } from "@/lib/world/lists/check";
import type { ListCtx, Raw } from "@/lib/world/lists/spec";
import { newPlace, placeCtx } from "@/lib/world/placeEdit/check";
import { PE } from "@/lib/world/textPlaceEdit";

/** 저장하기 전의 임시 번호 — 저장하면 서버가 새 번호로 바꿔 줘요 */
export const fresh = () => `tmp-${rand(12)}`;
export const rand = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => (b % 36).toString(36)).join("");
type Made = { id: string; why: string };
type Got = { ok: boolean; data?: { saved: boolean; ids?: Record<string, string>; problems?: { why: string }[] } } | null;
const made = (r: Got, id: string): Made => ({ id: (r?.ok && r.data?.saved ? r.data.ids?.[id] : undefined) ?? "", why: r?.data?.problems?.[0]?.why ?? PE.madeFail });

export async function placeStub(worldId: string, ctx: ListCtx, n: string, d: Raw = {}): Promise<Made> {
  const id = fresh();
  const c = placeCtx({ ...ctx, pl: { id, isArea: false, rows: [] } }, { id, isArea: false });
  return made((await w_place_save(worldId, { items: [{ id, n, isArea: false, rev: 0, draft: true, d: { ...newPlace(false, c), ...d } }] }).catch(() => null)) as Got, id);
}
export async function listStub(worldId: string, ctx: ListCtx, kind: ListKind, n: string, d: Raw = {}): Promise<Made> {
  const id = fresh();
  return made((await w_list_save(worldId, { items: [{ id, kind, n, rev: 0, draft: true, hidden: false, d: { ...newData(kind, ctx), ...d } }], cfg: {} }).catch(() => null)) as Got, id);
}
