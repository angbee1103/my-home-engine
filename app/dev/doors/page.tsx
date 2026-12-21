import { notFound } from "next/navigation";
import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { DEV_TOOLS } from "@/lib/env";

/** 진짜 자료 빌드에는 이 화면의 코드가 통째로 안 들어가요(조건을 이 자리에 바로 써야 빌드가 빼요) */
const DoorsCheck =
  process.env.NEXT_PUBLIC_DATA_SOURCE !== "server" ? dynamic(() => import("./DoorsCheck").then((m) => m.DoorsCheck)) : () => null;

/**
 * 로그인과 문 눌러 보기 — F6(로그인 · 가입 신청 · 다시 정하기 · 승인 대기 · 설치 · 오류 화면)을 직접 시험하는 확인용 화면이에요.
 * 가입 방식 · 다시 정하기 코드는 진짜로는 제어판(F21)이 해요. 가짜 자료일 때만 열려요.
 */
export const metadata: Metadata = { title: "로그인과 문 눌러 보기" };

export default function DoorsCheckPage() {
  if (!DEV_TOOLS) notFound();
  return <DoorsCheck />;
}
