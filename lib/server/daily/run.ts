import "server-only";
import { DAILY_RUN } from "@/lib/config/limits";
import { clockIn } from "@/lib/data/notifyRules";
import type { DailyStep } from "@/lib/data/types";
import { todayKey } from "@/lib/widgets/ddayMath";
import { writeAudit } from "../audit";
import type { Db } from "../db";
import { refreshNotice } from "../notice";
import type { Store } from "../storage";
import { stepAutoBackup, stepExpired, stepFiles, stepNotes, stepOldRows, stepTrash, type StepDeps } from "./steps";

/**
 * 날마다 한 번 도는 일(D8 6장 · 18장 C · 실험 16 · 백엔드 B14).
 *
 * 누가 깨우나 — 두 겹(D8 6-2):
 * - **예약**: Vercel 예약 실행(vercel.json · 하루 한 번 · 정한 시(時) 안에서 들쭉날쭉)이 `/api/cron/daily`를 불러요.
 *   비밀 값(CRON_SECRET)이 맞으면 `cron` — 오늘 아직 안 돌았으면 바로 돌아요.
 * - **예비 길**: 누가 홈을 열 때(get_home의 답을 보낸 뒤) · 예약이 비밀 값 없이 왔을 때 `fallback` — 오늘 아직 안 돌았고
 *   홈 시간대로 DAILY_RUN.fromHour시가 지났을 때만(일정 알림이 "그날 아침 무렵"에 가게 — D8 4-2).
 *   서버 하나가 DAILY_RUN.checkMinutes 안에 다시 살피지 않아요(홈을 열 때마다 DB에 묻지 않게).
 *
 * 한 번만(S19): 시작할 때 `job_state`의 daily 줄을 "오늘 아직 안 돌았고 · 아무도 돌고 있지 않을 때만" 물음 하나로 잡아요.
 * 두 길이 같은 순간에 와도 한쪽만 잡아요. 도중에 서버가 멈추면 잠금이 lockMinutes 뒤에 풀려 다음 요청이 다시 해요.
 *
 * 차례: 1 DB 깨우기(잡는 물음이 DB에 닿는 것만으로) → 6 알림(일정 · 백업할 때 · 저장 공간 · 달마다 사용량 — 시간이 모자라도 먼저) →
 * 2 휴지통 → 3 만료 → 4 오래된 기록 · 알림 → 5 파일(저장 공간 크기는 다음 날 알림이 써요) → 8 공지 파일. 7 주마다 자동 백업(B15 — 파일 정리 뒤 · 공지 앞).
 * 한 가지가 실패해도 다음 일은 해요. 실패한 일 이름은 연결 점검 · 관리 기록에(글 · 아이디 · 키는 안 적어요 — D8 2장 7번).
 * 한 번에 쓰는 시간이 DAILY_RUN.budgetSec를 넘으면 남은 일은 다음 날 이어서 해요(이어서 할 일이 많으면 연결 점검이 "덜 됨").
 */

export type DailyMode = "cron" | "fallback";
export type DailyRun = { ran: boolean; day: string; done: DailyStep[]; fails: DailyStep[]; left: DailyStep[]; counts: Record<string, unknown> };

export type DailyDeps = {
  db: Db;
  store: () => Store;
  origin: string;
  now?: Date;
  log?: (line: string) => void;
  /** 시험에서만: 한 가지 일을 일부러 실패시켜요 */
  failStep?: DailyStep;
  /** 시험에서만: 시간이 다 된 것처럼(이 일부터 남겨요) */
  stopBefore?: DailyStep;
};

/** 홈 시간대의 시(時) */
export const hourIn = (now: Date) => Number(clockIn(now).slice(0, 2));

/** 오늘의 차례를 잡아요 — 잡았으면 true(그 실행만 일을 해요) */
export async function claimDaily(db: Db, now: Date, mode: DailyMode): Promise<boolean> {
  if (mode === "fallback" && hourIn(now) < DAILY_RUN.fromHour) return false;
  const today = todayKey(now);
  const until = new Date(now.getTime() + DAILY_RUN.lockMinutes * 60_000);
  const got = (await db`
    update app.job_state set running_until = ${until}::timestamptz, updated_at = ${now}::timestamptz
    where key = 'daily' and (day is null or day < ${today}) and (running_until is null or running_until < ${now}::timestamptz)
    returning key`) as unknown as unknown[];
  return got.length > 0;
}

/** 알림이 먼저예요 — 시간이 모자라 남는 일이 생겨도 일정 알림은 그날 아침에 가게(저장 공간 알림은 어제 잰 크기로) */
const ORDER: DailyStep[] = ["notes", "trash", "expired", "old_rows", "files", "backup", "notice"];

/** 잡은 실행 하나가 일을 차례로 해요 */
export async function runDailySteps(deps: DailyDeps): Promise<DailyRun> {
  const now = deps.now ?? new Date();
  const log = deps.log ?? ((line: string) => console.error(line));
  const d: StepDeps = { db: deps.db, store: deps.store, now, origin: deps.origin, log };
  const day = todayKey(now);
  const started = Date.now();
  const done: DailyStep[] = [];
  const fails: DailyStep[] = [];
  const left: DailyStep[] = [];
  const counts: Record<string, unknown> = {};
  const [row] = (await deps.db`select data from app.job_state where key = 'daily'`) as unknown as Record<string, unknown>[];
  const data = { ...((row?.data as Record<string, unknown> | null) ?? {}) };
  let storageBytes: number | null = typeof data.storage_bytes === "number" ? data.storage_bytes : null;

  for (const step of ORDER) {
    if (step === deps.stopBefore || Date.now() - started > DAILY_RUN.budgetSec * 1000) {
      left.push(...ORDER.slice(ORDER.indexOf(step)));
      break;
    }
    try {
      if (deps.failStep === step) throw new Error("test");
      if (step === "trash") counts.trash = await stepTrash(d);
      else if (step === "expired") counts.expired = await stepExpired(d);
      else if (step === "old_rows") counts.old_rows = await stepOldRows(d);
      else if (step === "files") {
        const f = await stepFiles(d);
        counts.files = f;
        if (f.bytes !== null) {
          storageBytes = f.bytes;
          data.storage_bytes = f.bytes;
          data.storage_at = now.toISOString();
          data.storage_complete = f.complete;
        }
      } else if (step === "notes") {
        const usageMonth = typeof data.usage_month === "string" ? data.usage_month : null;
        counts.notes = await stepNotes(d, { day, storageBytes, usageMonth });
        data.usage_month = day.slice(0, 7);
      } else if (step === "backup") {
        const b = await stepAutoBackup(d, { checkedAt: typeof data.auto_checked === "string" ? data.auto_checked : null });
        counts.backup = { made: b.made, skipped: b.skipped, pruned: b.pruned };
        if (b.checkedAt) data.auto_checked = b.checkedAt;
        else delete data.auto_checked;
      } else if (step === "notice") counts.notice = await refreshNotice(deps.db, now, true);
      done.push(step);
    } catch (e) {
      fails.push(step);
      log(`[daily] step failed step=${step} ${e instanceof Error ? e.name : "error"}`);
    }
  }
  data.left = left;
  await deps.db`
    update app.job_state
       set day = ${day}, ok_at = ${now}::timestamptz, running_until = null, fails = ${deps.db.json(fails as never)},
           data = ${deps.db.json(data as never)}, updated_at = ${now}::timestamptz
     where key = 'daily'`;
  if (fails.length) {
    try {
      await deps.db.begin((tx) => writeAudit(tx, now, null, "daily.fail", null, { steps: fails }));
    } catch {
      log("[daily] audit write failed");
    }
  }
  return { ran: true, day, done, fails, left, counts };
}

/** 잡고 → 돌기(못 잡으면 아무것도 안 해요) */
export async function runDaily(deps: DailyDeps, mode: DailyMode): Promise<DailyRun> {
  const now = deps.now ?? new Date();
  if (!(await claimDaily(deps.db, now, mode))) return { ran: false, day: todayKey(now), done: [], fails: [], left: [], counts: {} };
  try {
    return await runDailySteps({ ...deps, now });
  } catch (e) {
    // 마무리 줄을 못 적었으면 잠금은 lockMinutes 뒤에 저절로 풀려요(다음 요청이 다시)
    (deps.log ?? console.error)(`[daily] run failed ${e instanceof Error ? e.name : "error"}`);
    return { ran: false, day: todayKey(now), done: [], fails: [], left: [], counts: {} };
  }
}

/* ── 예비 길(누가 홈을 열 때) — 서버 하나가 자주 묻지 않게 ─────────────── */

let lastCheck = 0;
/** 시험에서만 */
export function _resetFallbackCheckForTests(): void {
  lastCheck = 0;
}

/** 밀렸으면 돌아요(답을 보낸 뒤에 부르세요). 서버 하나가 DAILY_RUN.checkMinutes 안에 다시 살피지 않아요 */
export async function maybeRunDaily(deps: DailyDeps): Promise<DailyRun | null> {
  const t = (deps.now ?? new Date()).getTime();
  if (t - lastCheck < DAILY_RUN.checkMinutes * 60_000) return null;
  lastCheck = t;
  return runDaily(deps, "fallback");
}
