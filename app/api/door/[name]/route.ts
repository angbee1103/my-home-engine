import { after } from "next/server";
import { db } from "@/lib/server/db";
import { DOORS } from "@/lib/server/doors";
import { BATCH_NAME, handleBatchRequest, handleDoorRequest } from "@/lib/server/handle";
import { resolveWho } from "@/lib/server/session";

/**
 * 서버 문의 길 하나 — 브라우저 쪽 문(lib/data/server)이 `POST /api/door/<문 이름>`으로 불러요.
 * 차례 · 답의 모양 · 지키는 것은 lib/server/handle.ts에 있어요(우리 화면에서 온 요청만 · 저장 금지 머리말 · 오류 글 숨김).
 * "누구인가"는 로그인 표시 쿠키로 요청마다 DB에서 읽어요(lib/server/session.ts — B2).
 * POST만 받아요(다른 방법은 틀이 405로 답해요).
 * 기기 알림 보내기(B13)는 답을 보낸 뒤에 해요(문의 ctx.later → Next의 after).
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ name: string }> }): Promise<Response> {
  const { name } = await ctx.params;
  // 기기 알림 보내기(B13)는 답을 보낸 뒤에 — Vercel이 끝날 때까지 기다려 줘요(next/server after)
  const deps = { doors: DOORS, db, viewer: resolveWho, background: (work: Promise<void>) => after(work) };
  // 여러 읽기 문을 한 번에(B16 · lib/server/handle.ts handleBatchRequest) — 문 이름은 밑줄로 시작하지 않아서 안 겹쳐요
  if (name === BATCH_NAME) return handleBatchRequest(req, deps);
  return handleDoorRequest(req, name, deps);
}
