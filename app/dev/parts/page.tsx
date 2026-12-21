import { notFound } from "next/navigation";
import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { DEV_TOOLS } from "@/lib/env";

/** 진짜 자료 빌드에는 이 화면의 코드가 통째로 안 들어가요(조건을 이 자리에 바로 써야 빌드가 빼요) */
const PartsCheck =
  process.env.NEXT_PUBLIC_DATA_SOURCE !== "server" ? dynamic(() => import("./PartsCheck").then((m) => m.PartsCheck)) : () => null;

/**
 * 공통 부품 눌러 보기 — F2(창 · 알림 · 지우기 · 빈 화면 · 막힘 · 못 들어가는 화면 · 조사 · 저장 줄)를
 * 직접 직접 눌러 보는 확인용 화면이에요. 진짜 화면(게시판 · 제어판)은 F3부터 이 부품들을 가져다 써요.
 * 가짜 자료일 때만 열리고, 진짜 자료로 바꾼 홈에서는 "없는 주소"예요.
 */
export const metadata: Metadata = { title: "공통 부품 눌러 보기" };

export default function PartsPage() {
  if (!DEV_TOOLS) notFound();
  return <PartsCheck />;
}
