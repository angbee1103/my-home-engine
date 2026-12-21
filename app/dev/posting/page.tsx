import { notFound } from "next/navigation";
import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { DEV_TOOLS } from "@/lib/env";

/** 진짜 자료 빌드에는 이 화면의 코드가 통째로 안 들어가요(조건을 이 자리에 바로 써야 빌드가 빼요) */
const PostingCheck =
  process.env.NEXT_PUBLIC_DATA_SOURCE !== "server" ? dynamic(() => import("./PostingCheck").then((m) => m.PostingCheck)) : () => null;

/**
 * 포스팅 게시판 눌러 보기 — F7(목록 모양 셋 · 게시판 댓글 켬 / 끔)을 직접 바꿔 보는 확인용 화면이에요.
 * 진짜로는 제어판 › 게시판 › 목록 모양 · 댓글(F20)이 해요. 가짜 자료일 때만 열려요.
 */
export const metadata: Metadata = { title: "포스팅 게시판 눌러 보기" };

export default function PostingCheckPage() {
  if (!DEV_TOOLS) notFound();
  return <PostingCheck />;
}
