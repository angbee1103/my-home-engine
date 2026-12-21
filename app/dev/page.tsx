import { notFound } from "next/navigation";
import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { DEV_TOOLS } from "@/lib/env";

/** 진짜 자료 빌드에는 이 화면의 코드가 통째로 안 들어가요(조건을 이 자리에 바로 써야 빌드가 빼요) */
const DevCheck =
  process.env.NEXT_PUBLIC_DATA_SOURCE !== "server" ? dynamic(() => import("./DevCheck").then((m) => m.DevCheck)) : () => null;

/**
 * 확인용 화면 — 만드는 동안 직접 기본 디자인 값 · 아이콘을 눈으로 확인하는 곳이에요.
 * 가짜 자료일 때만 열리고, 진짜 자료로 바꾼 홈에서는 "없는 주소"예요.
 */
export const metadata: Metadata = { title: "확인용 화면" };

export default function DevPage() {
  if (!DEV_TOOLS) notFound();
  return <DevCheck />;
}
