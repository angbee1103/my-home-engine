import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { Viewer } from "@/lib/auth/types";
import { DELEGATE_KEYS, type DelegateKey, type Role } from "@/lib/config/keys";
import { KEEP_DAYS, SESSION_SHORT, SESSION_TOUCH } from "@/lib/config/limits";
import type { Db, Tx } from "./db";
import { GUEST, type SessionOps, type Who } from "./door";

/**
 * 로그인 표시(D10 2장 ① — 로그인을 우리 서버가 직접 맡아요 · 실험 8).
 *
 * - 로그인하면 서버가 **긴 무작위 표시**(32바이트)를 만들어 쿠키에 넣어요. DB(app.sessions)에는 그 표시의 지문만 남아요.
 *   DB가 새도 지문으로는 로그인할 수 없어요.
 * - 쿠키: `HttpOnly`(화면의 코드가 못 읽음) · `Secure`(https로만) · `SameSite=Lax`(다른 사이트가 시킨 쓰기 요청에 안 실림 — X1-04) ·
 *   이름 앞의 `__Host-`(이 주소에서만 · 다른 하위 주소가 덮어쓰지 못함).
 * - 로그인 유지를 켜면 KEEP_DAYS(올 때마다 다시) · 안 켜면 브라우저를 닫을 때까지(쿠키에 끝나는 날이 없음).
 *   서버도 그 로그인을 SESSION_SHORT 동안만 기억해요(닫지 않고 두면 마지막으로 쓴 때부터).
 * - "누구인가"는 요청마다 **그때 DB에서** 읽어요. 역할 · 맡기기 · 내보냄이 다음 요청부터 바로 먹어요(D2 12장 A · 실험 9 · 11).
 */

export const SESSION_COOKIE = "__Host-v2s";
const TOKEN_BYTES = 32;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export const newToken = (): string => randomBytes(TOKEN_BYTES).toString("base64url");
export const tokenHash = (token: string): string => createHash("sha256").update(`v2s\n${token}`).digest("base64url");

/** 요청의 쿠키에서 우리 표시를 꺼내요(모양이 아니면 없는 것으로) */
export function readToken(headers: Headers): string | null {
  const raw = headers.get("cookie");
  if (!raw) return null;
  for (const part of raw.split(";")) {
    const at = part.indexOf("=");
    if (at < 0) continue;
    if (part.slice(0, at).trim() !== SESSION_COOKIE) continue;
    const v = part.slice(at + 1).trim();
    return TOKEN_RE.test(v) ? v : null;
  }
  return null;
}

const BASE = "Path=/; HttpOnly; Secure; SameSite=Lax";
export function sessionCookie(token: string, keep: boolean): string {
  return keep ? `${SESSION_COOKIE}=${token}; ${BASE}; Max-Age=${KEEP_DAYS * 86_400}` : `${SESSION_COOKIE}=${token}; ${BASE}`;
}
export const clearCookie = (): string => `${SESSION_COOKIE}=; ${BASE}; Max-Age=0`;

export function sessionUntil(keep: boolean, now: Date): Date {
  return new Date(now.getTime() + (keep ? KEEP_DAYS * 86_400_000 : SESSION_SHORT.hours * 3_600_000));
}

const allOff = () => Object.fromEntries(DELEGATE_KEYS.map((k) => [k, false])) as Record<DelegateKey, boolean>;
const allOn = () => Object.fromEntries(DELEGATE_KEYS.map((k) => [k, true])) as Record<DelegateKey, boolean>;

/**
 * 멤버 줄(번호 · 역할 · 홈의 맡기기 값) → 권한 함수의 사람 — 거절됨은 승인 대기와 같은 답(D7 9장 5번).
 * "누구인가"와, 알림을 받을 사람이 "그 순간 볼 수 있나"를 볼 때(B13 — 그 사람으로 묻기 · 통과표 없음) 같이 써요.
 */
export function viewerOfRow(id: string, state: string, delegates: unknown, keep = false): Viewer {
  const role: Role = state === "rejected" ? "pending" : (state as Role);
  const stored = (delegates ?? {}) as Record<string, unknown>;
  const delegate = role === "owner" ? allOn() : role === "co" ? (Object.fromEntries(DELEGATE_KEYS.map((k) => [k, stored[k] === true])) as Record<DelegateKey, boolean>) : allOff();
  return { id, role, delegate, keepLogin: keep };
}

/**
 * 누구인가 + 홈이 준비됐나를 **물음 하나로** 읽어요(문 틀이 거래 안에서 · 내려가기 전에 — 서버 그대로).
 * 로그인 표시가 없거나 · 모양이 아니거나 · 끝났거나 · 그 사람이 없으면 손님이에요.
 */
export async function resolveWho(tx: Tx, headers: Headers, now: Date): Promise<Who> {
  const token = readToken(headers);
  const hash = token ? tokenHash(token) : "";
  const rows = await tx`
    select exists (select 1 from app.members o where o.role = 'owner') as ready,
           s.member_id, s.keep, s.last_at, m.role, h.delegates
    from (select 1) as one
    left join app.sessions s on s.token_hash = ${hash} and s.expires_at > ${now}::timestamptz
    left join app.members m on m.id = s.member_id
    left join app.home_private h on true
    limit 1`;
  const r = rows[0]!;
  const ready = r.ready === true;
  const hadCookie = headers.get("cookie")?.includes(`${SESSION_COOKIE}=`) === true;
  if (!r.member_id || !r.role) return { viewer: GUEST, ready, session: null, stale: hadCookie };
  const keep = r.keep === true;
  return {
    viewer: viewerOfRow(r.member_id as string, r.role as string, r.delegates, keep),
    ready,
    session: { hash, memberId: r.member_id as string, keep, lastAt: r.last_at as Date },
    stale: false,
  };
}

/** 문 하나 동안 로그인 표시를 다루는 길 — 쿠키는 `cookie()`로 꺼내 문이 됨으로 끝났을 때만 붙여요 */
export function sessionOps(tx: Tx, who: Who, writable: boolean, now: Date) {
  let cookie: string | null = null;
  let touched = false; // 이 요청에서 이 기기의 로그인을 바꿨나(그러면 "마지막으로 쓴 때"를 다시 적지 않아요)
  let current: { hash: string; keep: boolean } | null = who.session ? { hash: who.session.hash, keep: who.session.keep } : null;
  const needWrite = () => {
    if (!writable) throw new Error("session ops need a write door");
  };
  const ops: SessionOps = {
    async start(memberId, keep) {
      needWrite();
      if (who.session) await tx`delete from app.sessions where token_hash = ${who.session.hash}`;
      const token = newToken();
      await tx`
        insert into app.sessions (token_hash, member_id, keep, made_at, last_at, expires_at)
        values (${tokenHash(token)}, ${memberId}, ${keep}, ${now}::timestamptz, ${now}::timestamptz, ${sessionUntil(keep, now)}::timestamptz)`;
      cookie = sessionCookie(token, keep);
      touched = true;
      current = { hash: tokenHash(token), keep };
    },
    async end() {
      needWrite();
      if (who.session) await tx`delete from app.sessions where token_hash = ${who.session.hash}`;
      cookie = clearCookie();
      touched = true;
      current = null;
    },
    async endAll(memberId) {
      needWrite();
      await tx`delete from app.sessions where member_id = ${memberId}`;
      if (who.session?.memberId === memberId) {
        cookie = clearCookie();
        touched = true;
        current = null;
      }
    },
    current: () => current,
  };
  return { ops, cookie: () => cookie, touched: () => touched };
}

/**
 * 문이 끝난 뒤(거래 밖) — 살아 있는 로그인을 "올 때마다 다시"(SESSION_TOUCH마다 한 번만 DB에 써요).
 * 로그인 유지면 쿠키의 끝나는 날도 다시 보내요. 멤버의 "마지막으로 온 때"도 하루에 한 번 같이 적어요(D3 4장).
 * 돌려주는 값 = 붙일 쿠키(없으면 null).
 */
export async function touchSession(db: Db, who: Who, now: Date, token: string | null): Promise<string | null> {
  const s = who.session;
  if (!s) return null;
  if (now.getTime() - new Date(s.lastAt).getTime() < SESSION_TOUCH.minutes * 60_000) return null;
  await db`
    with t as (
      update app.sessions set last_at = ${now}::timestamptz, expires_at = ${sessionUntil(s.keep, now)}::timestamptz
      where token_hash = ${s.hash}
      returning member_id)
    update app.members m set last_seen_at = ${now}::timestamptz
    from t
    where m.id = t.member_id and (m.last_seen_at is null or m.last_seen_at < ${now}::timestamptz - interval '1 day')`;
  return s.keep && token ? sessionCookie(token, true) : null;
}
