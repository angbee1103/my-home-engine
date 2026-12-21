"use client";
/**
 * 게시판 문(get_board)이 막은 세계형 주소 — ① 세계형을 끈 홈이면 안내 ② 게시판은 못 보지만 이어진 세계가 있으면 그 목록 · 설정
 * ③ 그 밖에는 코어가 그린 막힘 화면 그대로(있다는 것도 알리지 않아요 — 서버의 답이 "없음"과 같아요).
 */
import "./fonts";
import type { ReactNode } from "react";
import { useDoor, useViewer } from "@/lib/data/useDoor";
import { w_list } from "@/lib/world/data";
import { introHref, ToList } from "./ToList";
import { WorldList } from "./WorldList";
import { WorldOff } from "./WorldOff";
import { WorldSettings } from "./set/WorldSettings";

export function WorldDoor({ boardId, worldId, edit, off, children }: { boardId: string; worldId: string | null; edit: boolean; off: boolean; children: ReactNode }) {
  const viewer = useViewer();
  // 이어진 세계는 로그인한 사람에게만 있어요 — 손님에게는 묻지 않아요(요청 하나 아낌)
  const ask = !off && !!viewer.data?.ok && viewer.data.data.id !== null;
  const mine = useDoor("w_list", [boardId], () => w_list(boardId), ask);
  if (off) return <WorldOff />;
  if (!viewer.data || (ask && !mine.data)) return null;
  if (!ask || !mine.data?.ok) return <>{children}</>;
  if (worldId) return edit ? <WorldSettings boardId={boardId} worldId={worldId} /> : <ToList href={introHref(boardId, worldId)} />;
  return <WorldList boardId={boardId} />;
}
