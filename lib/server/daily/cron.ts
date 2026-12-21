import "server-only";
import { sameSecret } from "../codes";
import type { Db } from "../db";
import { cronSecret } from "../env";
import { originOf } from "../push/send";
import type { Store } from "../storage";
import { runDaily } from "./run";

/**
 * 날마다 도는 길(`GET /api/cron/daily`)의 몸(D8 6-1 · 실험 16 · 정답지 S1 · S19 · 백엔드 B14).
 *
 * - 비밀 값(CRON_SECRET — Vercel 예약 실행이 `Authorization: Bearer <값>`으로 보내요)이 맞을 때만 "지금 돌기"(오늘 아직 안 돌았으면).
 * - 비밀 값이 없거나 틀리면 **거절(401)** — 몸은 낱말 하나. 그 대신 누가 홈을 연 것과 **같은 일만** 뒤에서 해요(밀렸으면 돌기 · 아니면 아무것도).
 *   그래서 비밀 값을 안 넣은 홈도 예약 실행이 DB를 날마다 깨우고, 비밀 값 없이 부르는 사람은 홈을 여는 것보다 더 할 수 있는 게 없어요(S1).
 * - 답은 늘 저장하지 말라는 머리말 · 내용 없음(지운 개수 · 실패한 일 이름 · 홈의 값은 안 실어요).
 */
export type CronDeps = { db: () => Db; store: () => Store; now?: Date; log?: (line: string) => void; background: (work: Promise<unknown>) => void };

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });

export async function cronResponse(req: Request, deps: CronDeps): Promise<Response> {
  const secret = cronSecret();
  const origin = originOf(req.headers);
  const log = deps.log ?? ((line: string) => console.error(line));
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !auth.startsWith("Bearer ") || !sameSecret(auth.slice(7), secret)) {
    // 홈을 연 것과 같은 일(예비 길 — 밀렸고 아침 무렵이 지났을 때만)
    deps.background(
      (async () => {
        try {
          await runDaily({ db: deps.db(), store: deps.store, origin, now: deps.now, log }, "fallback");
        } catch {
          log("[daily] fallback via cron failed");
        }
      })(),
    );
    return json(401, { error: "unauthorized" });
  }
  try {
    const r = await runDaily({ db: deps.db(), store: deps.store, origin, now: deps.now, log }, "cron");
    return json(200, { ok: true, ran: r.ran });
  } catch {
    log("[daily] cron run failed");
    return json(500, { error: "server" });
  }
}
