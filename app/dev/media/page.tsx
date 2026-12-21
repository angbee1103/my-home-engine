import { notFound } from "next/navigation";
import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { DEV_TOOLS } from "@/lib/env";

/** 진짜 자료 빌드에는 이 화면의 코드가 통째로 안 들어가요(조건을 이 자리에 바로 써야 빌드가 빼요) */
const MediaCheck =
  process.env.NEXT_PUBLIC_DATA_SOURCE !== "server" ? dynamic(() => import("./MediaCheck").then((m) => m.MediaCheck)) : () => null;

/**
 * 그림과 글 눌러 보기 — F4(그림 넣기 창 · 자르기 · 앨범에서 고르기 · 원본 보기 · 올리기 줄 · 서식 글 편집기 · 화면 효과 칸)를
 * 직접 직접 눌러 보는 확인용 화면이에요. 진짜 글쓰기 화면은 F7(포스팅)부터 이 부품들을 가져다 써요.
 * 가짜 자료일 때만 열리고, 진짜 자료로 바꾼 홈에서는 "없는 주소"예요.
 */
export const metadata: Metadata = { title: "그림과 글 눌러 보기" };

export default function MediaCheckPage() {
  if (!DEV_TOOLS) notFound();
  return <MediaCheck />;
}
