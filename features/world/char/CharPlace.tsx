"use client";
/** 세계의 캐릭터 주소(시안 10-7 PC · 10-8 폰) — `?c=` 캐릭터 보기 · `?redo=` 고쳐서 다시 신청 · 둘 다 없으면 캐릭터 만들기 */
import "../fonts";
import { useQueryParam } from "@/components/common/list/useListQuery";
import { MakePlace } from "./MakeScreen";
import { ViewPlace } from "./ViewScreen";

export function CharPlace({ boardId, worldId }: { boardId: string; worldId: string }) {
  const c = useQueryParam("c");
  const redo = useQueryParam("redo");
  return c ? <ViewPlace key={c} boardId={boardId} worldId={worldId} charId={c} /> : <MakePlace key={redo} boardId={boardId} worldId={worldId} redo={redo || null} />;
}
