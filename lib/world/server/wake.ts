import "server-only";
import { sameSecret } from "@/lib/server/codes";
import type { Db, Tx } from "@/lib/server/db";
import { sendPushes } from "@/lib/server/push/send";
import { readSecret } from "@/lib/server/secrets";
import { json } from "@/lib/server/daily/cron";
import type { Raw } from "./common";
import { dueWorlds, noteDue } from "./letters";

/**
 * 제때 오는 알림(W7-③ · 확정 2026-12-23) — DB의 1분 예약(0040의 w_wake_run)이 **끝난 것이 있을 때만** 이 길을 한 번 불러요(`POST /api/cron/world`).
 *
 * - 비밀 값(home_secrets의 wake_key — 빌드가 저절로 만들고 DB와 이 서버만 알아요)이 맞을 때만 돌아요. 없거나 틀리면 401 · 아무 일도 안 해요(Y132).
 * - 셈 · 표시(noted)는 짧은 거래 하나에서 끝내고, 기기 알림은 저장이 끝난 뒤에 보내요. 이 거래와 누가 세계를 연 것(w_due)이 겹쳐도 알림은 한 번(R37).
 * - 답에는 아무것도 안 실어요(세계 · 사람 · 몇 개인지 0). 한 번에 다 못 하면 다음 1분에 이어서 해요.
 */
export type WakeDeps = { db: () => Db; now?: Date; log?: (line: string) => void; background: (work: Promise<unknown>) => void };

export async function wakeResponse(req: Request, deps: WakeDeps): Promise<Response> {
  const log = deps.log ?? ((line: string) => console.error(line));
  const now = deps.now ?? new Date();
  try {
    const db = deps.db();
    const auth = req.headers.get("authorization") ?? "";
    const key = await readSecret(db, "wake_key");
    if (!key || !auth.startsWith("Bearer ") || !sameSecret(auth.slice(7), key)) return json(401, { error: "unauthorized" });
    const got = await db.begin(async (sql) => {
      const tx = sql as unknown as Tx;
      // 닿았어요 — 제어판의 점검 줄이 이 때를 보여 줘요
      const [w] = (await tx`update app.w_wake set hit_at = ${now}::timestamptz, miss = 0 where id = 1 returning url`) as unknown as Raw[];
      return { ring: await noteDue(tx, await dueWorlds(tx, now), now, null), url: (w?.url as string | null) ?? "" };
    });
    if (got.ring.length) deps.background(sendPushes(db, got.ring, { origin: got.url, now }).catch(() => log("[wake] push failed")));
    return json(200, { ok: true });
  } catch {
    log("[wake] run failed");
    return json(500, { error: "server" });
  }
}
