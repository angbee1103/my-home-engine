"use client";

/**
 * 백업 로그 주소의 화면 고르기(F14 · F15) — `/log` = 로그 보기 · `/log/import` = 로그 가져오기 · 편집 · `/log/book` = 리플레이북 PDF 내보내기.
 * 리플레이북은 무거워서(쪽 나누기 · 책 글꼴 셋의 글꼴 규칙) 그 주소로 올 때만 불러와요.
 */

import dynamic from "next/dynamic";
import type { BoardItem } from "@/lib/data";
import { LogImportPage } from "./import/LogImport";
import { LogViewPage } from "./LogView";

const BookPage = dynamic(() => import("../book/BookPage").then((m) => m.BookPage), { ssr: false });

export function SessionLog({ board, postId, step }: { board: BoardItem; postId: string; step: "view" | "import" | "book" }) {
  if (step === "view") return <LogViewPage board={board} postId={postId} />;
  if (step === "import") return <LogImportPage board={board} postId={postId} />;
  return <BookPage board={board} postId={postId} />;
}
