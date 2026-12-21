import { notFound } from "next/navigation";
import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { DEV_TOOLS } from "@/lib/env";

/** 진짜 자료 빌드에는 이 화면의 코드가 통째로 안 들어가요(조건을 이 자리에 바로 써야 빌드가 빼요) */
const SessionCheck = process.env.NEXT_PUBLIC_DATA_SOURCE !== "server" ? dynamic(() => import("./SessionCheck").then((m) => m.SessionCheck)) : () => null;

/**
 * 세션 게시판 눌러 보기 — F13(보기 방식 다섯)을 직접 바꿔 보는 확인용 화면이에요.
 * 진짜로는 제어판 › 게시판 › 목록 모양(F20)이 해요(시안 9-1의 "보기 방식" 막대가 하던 일). 가짜 자료일 때만 열려요.
 */
export const metadata: Metadata = { title: "세션 게시판 눌러 보기" };

export default function Page() {
  if (!DEV_TOOLS) notFound();
  return <SessionCheck />;
}
