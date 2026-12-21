import { scryptSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { PW_HASH } from "@/lib/config/limits";
import { verifyPassword } from "@/lib/server/password";

/**
 * 주인 비밀번호 되찾기 도구(public/tools/owner-password.js · B16) — 브라우저에서 만든 지문을 서버의 확인 함수가 받아 주는지.
 */
type Tool = { hashPassword: (pw: string, o?: { cost?: typeof PW_HASH; salt?: Uint8Array }) => Promise<string>; sqlFor: (h: string) => string; COST: typeof PW_HASH };
function load(): Tool {
  const g: Record<string, unknown> = { crypto: globalThis.crypto, TextEncoder, btoa, Int32Array, Uint8Array, Math, String, Error };
  g.globalThis = g;
  runInNewContext(readFileSync(join(import.meta.dirname, "..", "..", "public/tools/owner-password.js"), "utf8"), g);
  return g.OwnerPasswordTool as Tool;
}

describe("주인 비밀번호 되찾기 도구", () => {
  const tool = load();

  it("세기가 서버와 같아요(PW_HASH)", () => {
    expect(tool.COST).toEqual(PW_HASH);
  });

  it("같은 소금이면 node의 scrypt와 글자까지 같은 지문(작은 세기로)", async () => {
    const salt = new Uint8Array(16).map((_, i) => i * 7);
    const cost = { logN: 10, r: 8, p: 1, keyLen: 32 } as const;
    const h = await tool.hashPassword("새비밀번호-가나다-123", { cost: cost as never, salt });
    const want = scryptSync("새비밀번호-가나다-123".normalize("NFC"), Buffer.from(salt), 32, { N: 1024, r: 8, p: 1 }).toString("base64url");
    expect(h).toBe(`scrypt$10$8$1$${Buffer.from(salt).toString("base64url")}$${want}`);
  });

  it("진짜 세기의 지문을 서버가 맞다고 해요 · 틀린 비밀번호는 아니라고 해요", async () => {
    const h = await tool.hashPassword("owner-새-비밀번호-42");
    expect((await verifyPassword(h, "owner-새-비밀번호-42")).ok).toBe(true);
    expect((await verifyPassword(h, "owner-새-비밀번호-43")).ok).toBe(false);
  }, 60_000);

  it("SQL은 주인 줄만 · 지문 모양이 아니면 만들지 않아요", () => {
    const sql = tool.sqlFor("scrypt$16$8$1$abc_-$def");
    expect(sql).toContain("where member_id = (select id from app.members where role = 'owner')");
    expect(sql.split("\n")).toHaveLength(3);
    expect(() => tool.sqlFor("x'; drop table app.members; --")).toThrow();
  });
});
