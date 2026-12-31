"use client";
/** 지금 GM 화면의 게시판 · 세계 — 쓰는 곳에서 다른 GM 화면으로 건너가는 단추가 써요 */
import { createContext, useContext, type ReactNode } from "react";
import { ButtonLink } from "@/components/common/Button";
import { ROUTES } from "@/lib/routes";

const Where = createContext<{ boardId: string; worldId: string } | null>(null);
export const GmWhere = Where.Provider;

/** 쓰는 곳의 진입 · 장소 이름 — 누르면 블록 편집기의 그 진입 · 장소 편집의 그 장소로(GM 화면 밖이면 이름만) */
export function UseLink({ at, id, children }: { at: "entry" | "place"; id: string; children: ReactNode }) {
  const w = useContext(Where);
  if (!w) return <span>{children}</span>;
  return <ButtonLink href={at === "entry" ? ROUTES.worldBlocks(w.boardId, w.worldId, id) : `${ROUTES.worldPlaces(w.boardId, w.worldId)}?it=${encodeURIComponent(id)}`}>{children}</ButtonLink>;
}
/** [이 장소의 진입 · 블록 쓰기] */
export function PlaceBlocks({ place, children }: { place: string; children: ReactNode }) {
  const w = useContext(Where);
  return w ? <ButtonLink href={`${ROUTES.worldBlocks(w.boardId, w.worldId)}?at=${encodeURIComponent(place)}`}>{children}</ButtonLink> : null;
}
