import { notFound } from "next/navigation";
import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { DEV_TOOLS } from "@/lib/env";

/** 진짜 자료 빌드에는 이 화면의 코드가 통째로 안 들어가요(조건을 이 자리에 바로 써야 빌드가 빼요) */
const DataPeek =
  process.env.NEXT_PUBLIC_DATA_SOURCE !== "server" ? dynamic(() => import("./DataPeek").then((m) => m.DataPeek)) : () => null;

/**
 * 가짜 자료 들여다보기 — F1(권한과 가짜 자료)을 직접 눌러 보는 확인용 화면이에요.
 * 보는 사람을 바꾸면 이 화면에 오는 자료가 그 사람 몫으로 바뀌어요. 진짜 화면은 F2부터 시안대로 만들어요.
 * 가짜 자료일 때만 열리고, 진짜 자료로 바꾼 홈에서는 "없는 주소"예요.
 */
export const metadata: Metadata = { title: "가짜 자료 들여다보기" };

export default function DataPeekPage() {
  if (!DEV_TOOLS) notFound();
  return <DataPeek />;
}
