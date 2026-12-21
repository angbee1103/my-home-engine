import { notFound } from "next/navigation";
import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { DEV_TOOLS } from "@/lib/env";

/** 진짜 자료 빌드에는 이 화면의 코드가 통째로 안 들어가요(조건을 이 자리에 바로 써야 빌드가 빼요) */
const ShellCheck =
  process.env.NEXT_PUBLIC_DATA_SOURCE !== "server" ? dynamic(() => import("./ShellCheck").then((m) => m.ShellCheck)) : () => null;

/**
 * 앱 틀 눌러 보기 — F5(테마 · 브금 · 클릭 효과음 · 모션 끄기 · 주소)를 직접 시험하는 확인용 화면이에요.
 * 진짜 홈에는 이 화면이 없고, 같은 일은 제어판(F20)이 해요. 가짜 자료일 때만 열려요.
 */
export const metadata: Metadata = { title: "앱 틀 눌러 보기" };

export default function ShellCheckPage() {
  if (!DEV_TOOLS) notFound();
  return <ShellCheck />;
}
