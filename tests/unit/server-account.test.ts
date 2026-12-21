import { describe, expect, it } from "vitest";
import { PW_HASH } from "@/lib/config/limits";
import { normCode, sameSecret } from "@/lib/server/codes";
import { _setHashCostForTests, hashPassword, verifyPassword } from "@/lib/server/password";
import { clientKey } from "@/lib/server/rate";
import { SESSION_COOKIE, clearCookie, newToken, readToken, sessionCookie, tokenHash } from "@/lib/server/session";

/**
 * B2 — 비밀번호 지문 · 로그인 표시 쿠키 · 짧은 비밀 값 견주기(DB 없이 보는 것).
 * DB와 함께 보는 것(잠금 · 세 군데가 같은 답 · 동시에 누르기)은 tests/db/account.test.ts.
 */
describe("비밀번호 지문", () => {
  it("진짜 세기(PW_HASH)로 만들고 견줘요 · 지문에 비밀번호 글자가 없어요", async () => {
    _setHashCostForTests(null);
    const t0 = performance.now();
    const h = await hashPassword("practice-password-1");
    const ms = performance.now() - t0;
    expect(h.startsWith(`scrypt$${PW_HASH.logN}$${PW_HASH.r}$${PW_HASH.p}$`)).toBe(true);
    expect(h).not.toContain("practice");
    expect(await verifyPassword(h, "practice-password-1")).toEqual({ ok: true, weaker: false });
    expect(await verifyPassword(h, "practice-password-2")).toEqual({ ok: false, weaker: false });
    // 같은 비밀번호도 소금이 달라 지문이 달라요
    expect(await hashPassword("practice-password-1")).not.toBe(h);
    console.log(`[B2] 비밀번호 지문 한 번(2^${PW_HASH.logN}) ≈ ${ms.toFixed(0)}ms`);
  });

  it("세기가 낮은 옛 지문도 맞으면 됨 + '다시 만들기'를 알려 줘요", async () => {
    _setHashCostForTests(10);
    const old = await hashPassword("practice-password-1");
    _setHashCostForTests(12);
    expect(await verifyPassword(old, "practice-password-1")).toEqual({ ok: true, weaker: true });
    _setHashCostForTests(null);
  });

  it("망가진 지문 · 말이 안 되는 세기 · 지문 없음은 늘 틀림(서버가 멈출 만큼 큰 세기는 읽지 않아요)", async () => {
    _setHashCostForTests(10);
    for (const bad of [null, "", "plain-text", "scrypt$30$8$1$AAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAA", "bcrypt$10$x$y$z$w"]) {
      expect(await verifyPassword(bad, "anything"), String(bad)).toEqual({ ok: false, weaker: false });
    }
    _setHashCostForTests(null);
  });
});

describe("로그인 표시 쿠키", () => {
  it("HttpOnly · Secure · SameSite=Lax · __Host- 이름 · 로그인 유지일 때만 끝나는 날", () => {
    const t = newToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(SESSION_COOKIE.startsWith("__Host-")).toBe(true);
    expect(sessionCookie(t, false)).toBe(`${SESSION_COOKIE}=${t}; Path=/; HttpOnly; Secure; SameSite=Lax`);
    expect(sessionCookie(t, true)).toBe(`${SESSION_COOKIE}=${t}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`);
    expect(clearCookie()).toContain("Max-Age=0");
  });

  it("쿠키 머리말에서 우리 표시만 꺼내요(모양이 아니면 없는 것)", () => {
    const t = newToken();
    expect(readToken(new Headers({ cookie: `a=1; ${SESSION_COOKIE}=${t}; b=2` }))).toBe(t);
    expect(readToken(new Headers({ cookie: `${SESSION_COOKIE}=short` }))).toBeNull();
    expect(readToken(new Headers({ cookie: `Host-v2s=${t}` }))).toBeNull();
    expect(readToken(new Headers())).toBeNull();
    // DB에는 지문만 — 표시와 지문은 다르고, 같은 표시는 늘 같은 지문
    expect(tokenHash(t)).not.toBe(t);
    expect(tokenHash(t)).toBe(tokenHash(t));
  });
});

describe("짧은 비밀 값 · 코드 · 접속한 곳", () => {
  it("설치 비밀 값은 지문끼리 견줘요(길이가 달라도 · 글자가 아니면 틀림)", () => {
    expect(sameSecret("secret-value-0123456789abc", "secret-value-0123456789abc")).toBe(true);
    expect(sameSecret("  secret-value-0123456789abc\n", "secret-value-0123456789abc")).toBe(true);
    expect(sameSecret("secret", "secret-value-0123456789abc")).toBe(false);
    expect(sameSecret(42, "42")).toBe(false);
    expect(sameSecret("x".repeat(5000), "x".repeat(5000))).toBe(false);
  });

  it("다시 정하기 코드는 앞뒤 빈칸을 떼고 대문자로 견줘요", () => {
    expect(normCode(" r-abcd-efgh ")).toBe("R-ABCD-EFGH");
    expect(normCode(7)).toBe("");
  });

  it("접속한 곳은 x-forwarded-for의 첫 값 · 없으면 local", () => {
    expect(clientKey(new Headers({ "x-forwarded-for": "203.0.113.5, 10.0.0.1" }))).toBe("203.0.113.5");
    expect(clientKey(new Headers({ "x-real-ip": "203.0.113.6" }))).toBe("203.0.113.6");
    expect(clientKey(new Headers())).toBe("local");
  });
});
