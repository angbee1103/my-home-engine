import { after } from "next/server";
import { cronResponse, json } from "@/lib/server/daily/cron";
import { db } from "@/lib/server/db";
import { storage } from "@/lib/server/storage";

/**
 * 날마다 도는 길(`GET /api/cron/daily`) — Vercel 예약 실행(vercel.json · 하루 한 번)이 불러요(D8 6장 · 백엔드 B14).
 * 비밀 값이 맞을 때만 "지금 돌기", 아니면 401 + 누가 홈을 연 것과 같은 일만(lib/server/daily/cron.ts · 정답지 S1).
 * 가짜 자료 빌드(main 주소 · 보통의 미리보기)에서는 늘 404예요(DB가 없어요). 예약 실행은 진짜 홈(Production)에서만 와요.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request): Promise<Response> {
  if (process.env.NEXT_PUBLIC_DATA_SOURCE !== "server") return json(404, { error: "nodoor" });
  return cronResponse(req, { db, store: storage, background: (work) => after(work) });
}
