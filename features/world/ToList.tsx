"use client";
/** 주소 한 줄을 목록의 칸으로 바꿔요(뒤로 가기에 두 번 걸리지 않게 replace) */
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ROUTES } from "@/lib/routes";

export function ToList({ href }: { href: string }) {
  const router = useRouter();
  useEffect(() => router.replace(href), [router, href]);
  return null;
}
/** 그 세계의 소개를 연 목록의 주소 */
export const introHref = (boardId: string, worldId: string): string => `${ROUTES.board(boardId)}?w=${encodeURIComponent(worldId)}`;
