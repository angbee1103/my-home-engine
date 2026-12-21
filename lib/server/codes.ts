import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { Db, Tx } from "./db";
import { ensureSecret } from "./secrets";

/**
 * 짧은 코드 · 비밀 값을 다루는 도우미(B2).
 *
 * - 다시 정하기 코드(RESET_FORM): DB에는 코드 그대로가 아니라 **홈마다 다른 비밀 값을 섞은 지문**만 둬요(D2 2-5).
 *   지문에 그 사람의 번호를 같이 섞어서, 같은 코드라도 다른 사람의 줄과는 안 맞아요. 만드는 쪽(B3 member_reset_code)도
 *   이 함수로 지문을 만들어요.
 * - 설치 비밀 값처럼 길이가 다를 수 있는 두 글을 견줄 때는 지문끼리 시간 차이 없이 견줘요(`sameSecret`).
 */

/** 화면에서 온 코드를 견주는 모양으로(앞뒤 빈칸 떼고 · 대문자로) */
export function normCode(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toUpperCase().slice(0, 64) : "";
}

export async function resetCodeHash(db: Db | Tx, memberId: string, code: string): Promise<string> {
  const pepper = await ensureSecret(db, "code_pepper");
  return createHmac("sha256", pepper).update(`reset\n${memberId}\n${code}`).digest("base64url");
}

/** 두 비밀 글이 같은가 — 길이가 달라도 시간 차이로 새지 않게 지문끼리 견줘요 */
export function sameSecret(given: unknown, expected: string): boolean {
  if (typeof given !== "string" || given.length > 1000) return false;
  const a = createHash("sha256").update(given.trim()).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}
