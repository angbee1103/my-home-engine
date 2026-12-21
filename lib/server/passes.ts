import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { Tx } from "./db";

/**
 * 비밀번호 글의 통과표(D2 4-1 · X1-13 · D3 8-2 차례 6 · 백엔드 B4).
 *
 * - 글 비밀번호를 맞히면 "**이 브라우저가 이 글을 풀었다**"를 DB(app.post_passes)에 적어요. 로그인과 상관없어요(손님도 풀어요).
 * - 브라우저마다 긴 무작위 글자 하나를 쿠키(`__Host-v2p`)에 두고, DB에는 그 글자의 **지문**만 둬요(쿠키 글자 그대로는 어디에도 없음).
 *   쿠키에는 끝나는 날을 안 적어요 — 브라우저를 닫으면 사라져요(가짜 문의 "이 탭의 저장소"와 같은 뜻). 통과표 자체도
 *   POSTPW_OPEN이 지나면 안 먹어요(C16).
 * - 문 틀이 요청마다 쿠키의 지문을 거래 값(app.pass_key)으로 넣어요. 그러면 DB의 읽기 규칙이 "통과표가 있는 글"만 더 내줘요 —
 *   문이 통과표를 지어낼 수 없어요(문은 이 값을 고를 수 없어요).
 * - 판 번호(rev): 쓴 사람이 비밀번호 · 공개 범위를 바꾸면(B6) 글 비밀의 판 번호가 올라가서 옛 통과표는 그 순간 안 먹어요.
 * - 로그아웃하면 그 브라우저의 통과표를 지우고 쿠키도 지워요(X1-80 "로그아웃하면 그 기기에 저장해 둔 자료를 지운다").
 */

export const PASS_COOKIE = "__Host-v2p";
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const BASE = "Path=/; HttpOnly; Secure; SameSite=Lax";

export const passHash = (token: string): string => createHash("sha256").update(`v2p\n${token}`).digest("base64url");

/** 요청의 쿠키에서 통과 글자를 꺼내요(모양이 아니면 없는 것으로) */
export function readPassToken(headers: Headers): string | null {
  const raw = headers.get("cookie");
  if (!raw) return null;
  for (const part of raw.split(";")) {
    const at = part.indexOf("=");
    if (at < 0) continue;
    if (part.slice(0, at).trim() !== PASS_COOKIE) continue;
    const v = part.slice(at + 1).trim();
    return TOKEN_RE.test(v) ? v : null;
  }
  return null;
}

export type PassOps = {
  /** 이 브라우저에 그 글의 통과표를 줘요(rev = 지금 판 번호 · until = 끝나는 때) — 쓰기 문만 */
  grant(postId: string, rev: number, until: Date): Promise<void>;
  /** 이 브라우저의 통과표를 모두 지워요(로그아웃) — 쓰기 문만 */
  clear(): Promise<void>;
};

/** 문 하나 동안 통과표를 다루는 길 — 쿠키는 `cookie()`로 꺼내 문이 됨으로 끝났을 때만 붙여요 */
export function passOps(tx: Tx, token: string | null, writable: boolean) {
  let cookie: string | null = null;
  let current = token;
  const needWrite = () => {
    if (!writable) throw new Error("pass ops need a write door");
  };
  const ops: PassOps = {
    async grant(postId, rev, until) {
      needWrite();
      if (!current) {
        current = randomBytes(32).toString("base64url");
        cookie = `${PASS_COOKIE}=${current}; ${BASE}`;
      }
      await tx`
        insert into app.post_passes (key_hash, post_id, rev, until)
        values (${passHash(current)}, ${postId}, ${rev}, ${until}::timestamptz)
        on conflict (key_hash, post_id) do update set rev = excluded.rev, until = excluded.until`;
    },
    async clear() {
      needWrite();
      if (!current) return;
      await tx`delete from app.post_passes where key_hash = ${passHash(current)}`;
      cookie = `${PASS_COOKIE}=; ${BASE}; Max-Age=0`;
      current = null;
    },
  };
  return { ops, cookie: () => cookie };
}
