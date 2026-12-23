import { after } from "next/server";
import { json } from "@/lib/server/daily/cron";
import { db } from "@/lib/server/db";
import { wakeResponse } from "@/lib/world/server/wake";

/**
 * 세계의 끝난 것을 알리는 길(`POST /api/cron/world` · W7-③) — DB의 1분 예약만 불러요. 비밀 값이 맞을 때만 일해요(lib/world/server/wake.ts · 정답지 Y132).
 * 가짜 자료 빌드에서는 늘 404예요(DB가 없어요).
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request): Promise<Response> {
  if (process.env.NEXT_PUBLIC_DATA_SOURCE !== "server") return json(404, { error: "nodoor" });
  return wakeResponse(req, { db, background: (work) => after(work) });
}
