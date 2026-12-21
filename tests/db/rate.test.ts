import { afterAll, describe, expect, it } from "vitest";
import { ROW_ID } from "@/lib/config/limits";
import { isIdLike, newId } from "@/lib/server/ids";
import { RATE_KINDS, rateClear, rateHit, ratePeek } from "@/lib/server/rate";
import { ensureSecret, readSecret } from "@/lib/server/secrets";
import { connect } from "./helpers";

/**
 * 세는 표 · 서버만 읽는 자리 · 줄 번호(D10 B1) — 표의 모양이 "먼저 올리고 나서 견주기"(X1-18 · D7 R20)를 받쳐 주는지.
 */
const sql = connect(8);
afterAll(async () => {
  await sql`delete from app.rate_counters where kind = 'setup'`;
  await sql.end();
});
const MIN5 = 5 * 60_000;

describe("세는 표", () => {
  it("한꺼번에 100번 세면 1 ~ 100이 한 번씩 나와요(한도를 넘은 요청은 견주기 전에 걸러져요)", async () => {
    const now = new Date();
    const got = await Promise.all(Array.from({ length: 100 }, () => rateHit(sql, "setup", "t-burst", MIN5, now)));
    expect(got.map((g) => g.n).sort((a, b) => a - b)).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
    expect(await ratePeek(sql, "setup", "t-burst", now)).toBe(100);
  });

  it("열쇠마다 · 종류마다 따로 세요 · 시간이 지나면 1부터 다시 · 지우면 0", async () => {
    const t0 = new Date("2026-12-01T00:00:00Z");
    expect((await rateHit(sql, "setup", "t-a", MIN5, t0)).n).toBe(1);
    expect((await rateHit(sql, "setup", "t-a", MIN5, t0)).n).toBe(2);
    expect((await rateHit(sql, "setup", "t-b", MIN5, t0)).n).toBe(1);
    const later = new Date(t0.getTime() + MIN5 - 1000);
    const third = await rateHit(sql, "setup", "t-a", MIN5, later);
    expect(third.n).toBe(3);
    expect(third.until.getTime()).toBe(t0.getTime() + MIN5); // 풀리는 때는 처음 센 때부터
    const after = new Date(t0.getTime() + MIN5 + 1000);
    expect(await ratePeek(sql, "setup", "t-a", after)).toBe(0);
    expect((await rateHit(sql, "setup", "t-a", MIN5, after)).n).toBe(1);
    await rateClear(sql, "setup", "t-a");
    expect(await ratePeek(sql, "setup", "t-a", after)).toBe(0);
  });

  it("표에는 열쇠가 그대로 남지 않아요(접속한 곳 · 아이디 0 — 지문만)", async () => {
    await rateHit(sql, "setup", "login-id-CANARY-950@203.0.113.7", MIN5, new Date());
    const rows = await sql`select kind, key_hash from app.rate_counters`;
    const text = JSON.stringify(rows);
    expect(text).not.toContain("CANARY-950");
    expect(text).not.toContain("203.0.113.7");
    expect(RATE_KINDS).toContain("login");
  });
});

describe("서버만 읽는 자리", () => {
  it("없으면 만들고, 둘이 동시에 불러도 같은 값 하나 · 있는 값은 안 바뀌어요", async () => {
    await sql`delete from app.home_secrets where name = 'rate_pepper'`;
    const a = connect(4);
    const b = connect(4);
    try {
      const got = await Promise.all([...Array.from({ length: 6 }, () => ensureSecret(a, "rate_pepper")), ...Array.from({ length: 6 }, () => ensureSecret(b, "rate_pepper"))]);
      expect(new Set(got).size).toBe(1);
      expect(got[0]!.length).toBeGreaterThanOrEqual(40);
      expect(await readSecret(sql, "rate_pepper")).toBe(got[0]);
      expect((await sql`select count(*)::int as n from app.home_secrets where name = 'rate_pepper'`)[0]!.n).toBe(1);
    } finally {
      await a.end();
      await b.end();
    }
  });
});

describe("줄 번호", () => {
  it("짐작할 수 없는 글자 · 정한 길이 · 겹치지 않아요", () => {
    const ids = Array.from({ length: 2000 }, () => newId());
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => id.length === ROW_ID.length && [...id].every((ch) => ROW_ID.alphabet.includes(ch)))).toBe(true);
    expect(ROW_ID.alphabet.length).toBe(32);
    expect(isIdLike(ids[0])).toBe(true);
    expect(isIdLike("")).toBe(false);
    expect(isIdLike("x".repeat(ROW_ID.max + 1))).toBe(false);
    expect(isIdLike(42)).toBe(false);
  });
});
