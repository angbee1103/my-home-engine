import "server-only";
import { createHmac } from "node:crypto";
import type { Db, Tx } from "./db";
import { ensureSecret } from "./secrets";

/**
 * 세는 표(app.rate_counters · D3 4장 · D2 12장 D · X1-18) — 틀린 횟수 · 도배를 세요.
 *
 * - **먼저 올리고 나서 견줘요**: `rateHit`은 물음 하나로 횟수를 올리고 올린 뒤의 값을 돌려줘요.
 *   한꺼번에 100번 보내도 1 ~ 100이 한 번씩 나와서, 한도를 넘은 요청은 견주기 전에 걸러져요(D7 R20).
 * - 문의 일보다 **앞에서 · 거래 밖에서**(`guard`) 불러요. 그래서 문이 거절로 끝나도 센 것이 남아요(D10 2장 ⑤).
 * - 열쇠(아이디 · 접속한 곳 …)는 그대로 적지 않아요. 홈마다 다른 비밀 값을 섞은 지문만 남겨요.
 * - 한 줄의 수명: 처음 센 때부터 `windowMs`. 그 안의 것은 더하고, 지나면 1부터 다시 세요.
 *   지난 줄은 날마다 도는 일(B14)이 지워요.
 */

/** 무엇을 세나 — DB에 적는 이름이라 배포 뒤 바꾸지 않아요(새 종류는 끝에 더해요) */
export const RATE_KINDS = ["login", "postpw", "reset", "join", "comment", "setup", "pwchange", "login_ip", "postpw_ip", "upload_ip", "upload_ip_backup", "join_try", "push_test"] as const;
export type RateKind = (typeof RATE_KINDS)[number];

async function keyHash(db: Db | Tx, kind: RateKind, key: string): Promise<string> {
  const pepper = await ensureSecret(db, "rate_pepper");
  return createHmac("sha256", pepper).update(`${kind}\n${key}`).digest("base64url").slice(0, 32);
}

export type RateState = { n: number; until: Date };

/** 한 번 세고, 센 뒤의 횟수와 풀리는 때를 돌려줘요 */
export async function rateHit(db: Db | Tx, kind: RateKind, key: string, windowMs: number, now: Date): Promise<RateState> {
  const hash = await keyHash(db, kind, key);
  const until = new Date(now.getTime() + windowMs);
  const rows = await db`
    insert into app.rate_counters as c (kind, key_hash, n, until)
    values (${kind}, ${hash}, 1, ${until}::timestamptz)
    on conflict (kind, key_hash) do update
      set n = case when c.until <= ${now}::timestamptz then 1 else c.n + 1 end,
          until = case when c.until <= ${now}::timestamptz then excluded.until else c.until end
    returning n, until`;
  return { n: rows[0]!.n as number, until: rows[0]!.until as Date };
}

/** 세지 않고 지금 횟수만(풀렸으면 0) */
export async function ratePeek(db: Db | Tx, kind: RateKind, key: string, now: Date): Promise<number> {
  const hash = await keyHash(db, kind, key);
  const rows = await db`select n from app.rate_counters where kind = ${kind} and key_hash = ${hash} and until > ${now}::timestamptz`;
  return (rows[0]?.n as number | undefined) ?? 0;
}

/** 맞혔을 때: 그 줄을 지워요(다음에 틀리면 1부터) */
export async function rateClear(db: Db | Tx, kind: RateKind, key: string): Promise<void> {
  const hash = await keyHash(db, kind, key);
  await db`delete from app.rate_counters where kind = ${kind} and key_hash = ${hash}`;
}

/**
 * 잠금으로 세기(로그인 · 다시 정하기 코드 · 설치 비밀 값 — D10 B2 · D10-B1 8장 B 5번).
 *
 * - 먼저 올리고 올린 뒤의 값을 돌려줘요(`rateHit`과 같음 · X1-18).
 * - 다른 점 하나: **`lock.tries`번째에 닿는 순간부터 다시 `lock.minutes`를 세요.** 그래서 잠기면 잠긴 때부터 그만큼 잠겨 있고,
 *   "창의 끝에 몰아 두드리고 새 창의 처음에 또 두드리기"로 짧은 시간에 두 배를 견줘 볼 수 없어요.
 * - `over` = 이번 요청은 견줘 보지 말고 거절 · `left` = 이번 요청을 빼고 남은 횟수(틀렸을 때 화면에 보여요).
 */
export async function lockHit(db: Db | Tx, kind: RateKind, key: string, lock: { tries: number; minutes: number }, now: Date): Promise<{ over: boolean; left: number; until: Date }> {
  const hash = await keyHash(db, kind, key);
  const win = lock.minutes * 60_000;
  const until = new Date(now.getTime() + win);
  const rows = await db`
    insert into app.rate_counters as c (kind, key_hash, n, until)
    values (${kind}, ${hash}, 1, ${until}::timestamptz)
    on conflict (kind, key_hash) do update
      set n = case when c.until <= ${now}::timestamptz then 1 else c.n + 1 end,
          until = case
            when c.until <= ${now}::timestamptz then excluded.until
            when c.n + 1 = ${lock.tries} then excluded.until
            else c.until
          end
    returning n, until`;
  const n = rows[0]!.n as number;
  return { over: n > lock.tries, left: Math.max(0, lock.tries - n), until: rows[0]!.until as Date };
}

/**
 * 요청이 온 곳(접속한 곳) — 세는 열쇠에만 써요(그대로 저장하지 않고 지문으로 · D2 12장 D).
 * Vercel은 `x-forwarded-for`를 늘 자기가 다시 적어서 브라우저가 꾸며 보낸 값이 안 와요(vercel.com/docs/headers/request-headers).
 * 다른 곳에 올릴 때는 그곳의 규칙을 봐야 해요(D10 7장 — V1 보안 점검). 값이 없으면(시험 · 같은 컴퓨터) "local".
 */
export function clientKey(headers: Headers): string {
  const raw = headers.get("x-forwarded-for") ?? headers.get("x-real-ip") ?? "";
  const first = raw.split(",")[0]?.trim().toLowerCase() ?? "";
  return first && first.length <= 64 ? first : "local";
}
