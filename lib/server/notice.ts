import "server-only";
import { NOTICE_FILE_URL } from "@/lib/config/keys";
import { NOTICE_FETCH } from "@/lib/config/limits";
import { EMPTY_NOTICE, readNoticeFile, type NoticeFile } from "@/lib/data/noticeFile";
import type { Db, Tx } from "./db";
import { noticeTestUrl } from "./env";

/**
 * 앱 안 공지 파일을 서버가 읽어 오기(D8 7-3 · 18장 D · 실험 3 · 백엔드 B14).
 *
 * - **서버가** 읽어요 — 방문자의 브라우저는 바깥으로 나가지 않아요. 보내는 것도 없어요(홈 주소 · 버전 · 사람 수를 안 실음 — 쿠키 · 머리말 없이 GET 하나).
 * - 읽은 파일은 `job_state`의 notice 줄에 둬요(서버만 읽는 자리). 문은 그 줄만 읽고, 지난번에 읽은 지 NOTICE_FETCH.refreshMinutes가
 *   지났으면 **답을 보낸 뒤에** 다시 읽어요(문을 기다리게 하지 않음). 날마다 도는 일도 하루 한 번 읽어요.
 * - 못 읽으면(주소 없음 · 끊김 · 너무 큼 · 모양이 틀림) 조용히 지난 것을 그대로 둬요. 연결 점검에는 안 보여요(공지는 덤이라서).
 * - 주소: 엔진의 NOTICE_FILE_URL(배포 전에 정함) — 그 전에는 시험용 홈(Preview)만 NOTICE_FILE_URL_TEST(lib/server/env.ts).
 * - 따라가지 않아요: 다른 주소로 넘기라는 답(redirect)은 실패로 봐요 · https만 · 크기 끝 · 기다리는 끝.
 */

export type NoticeCache = { file: NoticeFile; tried_at: Date | null };

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
let fetcher: Fetcher = (url, init) => fetch(url, init);
/** 시험에서만: 바깥으로 나가지 않게 읽는 길을 바꿔 끼워요 */
export function _setNoticeFetchForTests(f: Fetcher | null): void {
  fetcher = f ?? ((url, init) => fetch(url, init));
}
let urlOverride: string | null | undefined;
/** 시험에서만: 공지 파일 주소(undefined = 원래대로) */
export function _setNoticeUrlForTests(u: string | null | undefined): void {
  urlOverride = u;
}

export function noticeUrl(): string | null {
  if (urlOverride !== undefined) return urlOverride;
  return noticeTestUrl() ?? NOTICE_FILE_URL;
}

/** 읽어 둔 공지 파일(없으면 빈 파일) — 읽을 때도 한 번 더 걸러요(줄에 무엇이 들어 있든 모양 밖의 것은 안 나가요) */
export async function readNoticeCache(q: Db | Tx): Promise<NoticeCache> {
  const [r] = (await q`select data, updated_at from app.job_state where key = 'notice'`) as unknown as Record<string, unknown>[];
  if (!r) return { file: EMPTY_NOTICE, tried_at: null };
  const data = (r.data as Record<string, unknown> | null) ?? {};
  return { file: data.file ? readNoticeFile(data.file) : EMPTY_NOTICE, tried_at: data.file !== undefined || data.tried ? new Date(r.updated_at as string) : null };
}

/** 다시 읽을 때가 됐나(지난번에 읽어 본 지 refreshMinutes가 지남 · 아직 한 번도 안 읽음) */
export function noticeStale(c: NoticeCache, now: Date): boolean {
  if (!noticeUrl()) return false;
  return !c.tried_at || now.getTime() - c.tried_at.getTime() >= NOTICE_FETCH.refreshMinutes * 60_000;
}

/** 공지 파일 하나를 받아 걸러요 — 못 받거나 모양이 틀리면 null */
export async function fetchNoticeFile(url: string): Promise<NoticeFile | null> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && !(urlOverride !== undefined && u.protocol === "http:")) return null;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), NOTICE_FETCH.timeoutMs);
  try {
    const res = await fetcher(u.toString(), { method: "GET", redirect: "error", cache: "no-store", credentials: "omit", headers: { accept: "application/json" }, signal: ac.signal });
    if (!res.ok) {
      await res.body?.cancel().catch(() => undefined);
      return null;
    }
    const declared = Number(res.headers.get("content-length") ?? "NaN");
    if (Number.isFinite(declared) && declared > NOTICE_FETCH.maxBytes) {
      await res.body?.cancel().catch(() => undefined);
      return null;
    }
    const reader = res.body?.getReader();
    if (!reader) return null;
    const parts: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > NOTICE_FETCH.maxBytes) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      parts.push(value);
    }
    const bytes = new Uint8Array(total);
    let at = 0;
    for (const p of parts) {
      bytes.set(p, at);
      at += p.byteLength;
    }
    const raw: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    return readNoticeFile(raw);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 공지 파일을 다시 읽어 둬요. 둘이 같은 때 불러도 한 번만 읽어요("지금 값이 내가 본 그 값일 때만" — 읽기 전에 줄의 때를 먼저 올림).
 * force = 때가 안 됐어도(날마다 도는 일). 답: fresh = 새로 읽음 · kept = 못 읽어 지난 것을 둠 · skipped = 다른 실행이 읽는 중이거나 때가 안 됨 · none = 주소 없음
 */
export async function refreshNotice(db: Db, now: Date, force = false): Promise<"fresh" | "kept" | "skipped" | "none"> {
  const url = noticeUrl();
  if (!url) return "none";
  const since = new Date(now.getTime() - (force ? 30_000 : NOTICE_FETCH.refreshMinutes * 60_000));
  const claimed = (await db`
    update app.job_state set updated_at = ${now}::timestamptz, data = data || '{"tried": true}'::jsonb
    where key = 'notice' and updated_at < ${since}::timestamptz
    returning key`) as unknown as unknown[];
  if (!claimed.length) return "skipped";
  const file = await fetchNoticeFile(url);
  if (!file) {
    await db`update app.job_state set fails = '["notice"]'::jsonb where key = 'notice'`;
    return "kept";
  }
  await db`
    update app.job_state set data = ${db.json({ file, tried: true } as never)}, ok_at = ${now}::timestamptz, fails = '[]'::jsonb
    where key = 'notice'`;
  return "fresh";
}
