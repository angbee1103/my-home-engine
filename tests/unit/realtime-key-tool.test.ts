import { readFileSync } from "node:fs";
import { join } from "node:path";
import { webcrypto } from "node:crypto";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it } from "vitest";
import { liveEnv } from "@/lib/server/env";
import { mintPass } from "@/lib/world/server/live";
import { readPass } from "../db/live";

/** 실시간 열쇠 만들기 도구(public/tools/realtime-key.js · W2-②) — 만든 한 줄을 서버가 받고, 그 열쇠로 서명한 출입증이 맞는지 */
const make = async () => {
  const g: Record<string, unknown> = { crypto: webcrypto };
  runInNewContext(readFileSync(join(import.meta.dirname, "..", "..", "public/tools/realtime-key.js"), "utf8"), g);
  return (g.RealtimeKeyTool as { makeKey: () => Promise<string> }).makeKey();
};
afterEach(() => {
  for (const k of ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "REALTIME_SIGNING_KEY"]) delete process.env[k];
});

describe("실시간 열쇠 만들기", () => {
  it("한 줄 · 서버가 받는 모양 · 서명이 맞음 · 만들 때마다 달라요", async () => {
    const [a, b] = [await make(), await make()];
    expect(a).not.toContain("\n");
    expect(JSON.parse(a).d).not.toBe(JSON.parse(b).d);
    expect(Object.keys(JSON.parse(a)).sort()).toEqual(["alg", "crv", "d", "ext", "key_ops", "kid", "kty", "use", "x", "y"]);
    process.env.SUPABASE_URL = "https://abcdefghijklmnopqrst.supabase.co";
    process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test_only_0000000000";
    process.env.REALTIME_SIGNING_KEY = `  ${a}\n`;
    const e = liveEnv();
    if (!e.ok) throw new Error(e.why);
    expect(readPass(mintPass(e.env, ["w:x:a"], null, new Date(), 300), JSON.parse(a)).good).toBe(true);
    expect(readPass(mintPass(e.env, ["w:x:a"], null, new Date(), 300), JSON.parse(b)).good).toBe(false);
  });
  it("화면의 글: 어디로도 안 보낸다고 말하고 · 바깥 주소를 부르지 않아요", () => {
    const src = ["realtime-key.html", "realtime-key.js"].map((f) => readFileSync(join(import.meta.dirname, "..", "..", "public/tools", f), "utf8")).join("\n");
    expect(src).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|https?:\/\//);
  });
});
