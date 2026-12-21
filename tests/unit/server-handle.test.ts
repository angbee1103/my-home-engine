import { describe, expect, it } from "vitest";
import { GUEST, defineDoor, fixedViewer, type DoorList } from "@/lib/server/door";
import { DOOR_BODY_MAX, describeError, handleDoorRequest } from "@/lib/server/handle";
import { checkOrigin } from "@/lib/server/origin";

/**
 * 서버 문의 문 앞(백엔드 B0) — DB 없이 볼 수 있는 것:
 * 우리 화면에서 온 요청만(X1-04 · D7 L6) · 저장 금지 머리말(X1-05) · 문까지 못 간 요청의 정해진 답 · 없는 문.
 */
const noDb = () => {
  throw new Error("DB에 닿으면 안 되는 시험이에요");
};
const doors: DoorList = {
  ping: defineDoor<null, { pong: true }>({ name: "ping", mode: "read", open: "anyone", input: () => ({ ok: true, value: null }), run: async () => ({ ok: true, data: { pong: true } }) }),
};
const deps = { doors, db: noDb as never, viewer: fixedViewer(GUEST), log: () => {} };

function req(over: { method?: string; headers?: Record<string, string>; body?: string | null; drop?: string[] } = {}) {
  const headers: Record<string, string> = { host: "home.test", origin: "https://home.test", "sec-fetch-site": "same-origin", "content-type": "application/json", ...over.headers };
  for (const k of over.drop ?? []) delete headers[k];
  const method = over.method ?? "POST";
  return new Request("https://home.test/api/door/ping", { method, headers, body: method === "POST" ? (over.body === undefined ? '{"args":[]}' : over.body) : undefined });
}

describe("우리 홈 화면에서 온 요청만 받아요(X1-04 · L6)", () => {
  const h = (o: Record<string, string>) => new Headers({ host: "home.test", ...o });
  it("같은 곳 표시가 있으면 됨", () => {
    expect(checkOrigin(h({ "sec-fetch-site": "same-origin", origin: "https://home.test" })).ok).toBe(true);
    expect(checkOrigin(h({ "sec-fetch-site": "same-origin" })).ok).toBe(true);
    expect(checkOrigin(h({ origin: "https://home.test" })).ok).toBe(true); // 옛 브라우저: Origin만
    expect(checkOrigin(h({ origin: "https://HOME.test" })).ok).toBe(true);
  });
  it("다른 사이트 · 같은 회사의 다른 주소 · 주소창에서 바로는 거절", () => {
    expect(checkOrigin(h({ "sec-fetch-site": "cross-site", origin: "https://evil.test" }))).toEqual({ ok: false, why: "cross_site" });
    expect(checkOrigin(h({ "sec-fetch-site": "same-site", origin: "https://other.home.test" }))).toEqual({ ok: false, why: "cross_site" });
    expect(checkOrigin(h({ "sec-fetch-site": "none" })).ok).toBe(false);
    expect(checkOrigin(h({ origin: "https://evil.test" }))).toEqual({ ok: false, why: "origin_mismatch" });
    expect(checkOrigin(h({ "sec-fetch-site": "same-origin", origin: "https://evil.test" }))).toEqual({ ok: false, why: "origin_mismatch" });
    expect(checkOrigin(h({ origin: "null" })).ok).toBe(false);
    expect(checkOrigin(h({ origin: "https://home.test.evil.test" })).ok).toBe(false);
    expect(checkOrigin(h({ origin: "http://home.test:8080" })).ok).toBe(false);
  });
  it("어디서 왔는지 표시가 하나도 없으면 거절", () => {
    expect(checkOrigin(h({}))).toEqual({ ok: false, why: "no_signal" });
    expect(checkOrigin(new Headers({ origin: "https://home.test" }))).toEqual({ ok: false, why: "no_host" });
  });
});

describe("문 앞에서 끝나는 요청 — 정해진 답 하나씩", () => {
  it("다른 사이트가 시킨 요청은 문이 돌기 전에 거절(403)", async () => {
    const res = await handleDoorRequest(req({ headers: { origin: "https://evil.test", "sec-fetch-site": "cross-site" } }), "ping", deps);
    expect(res.status).toBe(403);
    expect(await res.text()).toBe('{"error":"origin"}');
  });
  it("POST가 아니면 · JSON이 아니면 · 모양이 다르면 400쪽", async () => {
    expect((await handleDoorRequest(req({ method: "GET" }), "ping", deps)).status).toBe(405);
    expect((await handleDoorRequest(req({ headers: { "content-type": "text/plain" } }), "ping", deps)).status).toBe(400);
    expect((await handleDoorRequest(req({ headers: { "content-type": "application/x-www-form-urlencoded" }, body: "args=1" }), "ping", deps)).status).toBe(400);
    expect((await handleDoorRequest(req({ body: "{not json" }), "ping", deps)).status).toBe(400);
    expect((await handleDoorRequest(req({ body: '{"args":"x"}' }), "ping", deps)).status).toBe(400);
    expect((await handleDoorRequest(req({ body: "null" }), "ping", deps)).status).toBe(400);
  });
  it("너무 큰 몸은 413", async () => {
    const big = JSON.stringify({ args: ["가".repeat(Math.ceil(DOOR_BODY_MAX / 3) + 10)] });
    expect((await handleDoorRequest(req({ body: big }), "ping", deps)).status).toBe(413);
    expect((await handleDoorRequest(req({ headers: { "content-length": String(DOOR_BODY_MAX + 1) } }), "ping", deps)).status).toBe(413);
  });
  it("없는 문 · 물려받은 이름(constructor · __proto__)은 '없는 문'(404) — DB에 닿지 않아요", async () => {
    for (const name of ["nope", "constructor", "__proto__", "toString", "hasOwnProperty"]) {
      const res = await handleDoorRequest(req(), name, deps);
      expect(res.status, name).toBe(404);
      expect(await res.text()).toBe('{"error":"nodoor"}');
    }
  });
  it("모든 응답에 '어디에도 저장하지 마세요' 머리말이 붙어요(X1-05)", async () => {
    const all = [
      await handleDoorRequest(req({ headers: { origin: "https://evil.test" } }), "ping", deps),
      await handleDoorRequest(req({ body: "x" }), "ping", deps),
      await handleDoorRequest(req(), "nope", deps),
      await handleDoorRequest(req({ method: "GET" }), "ping", deps),
    ];
    for (const res of all) {
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(res.headers.get("content-type")).toContain("application/json");
    }
  });
  it("재는 틀(예산)이 끼워지면 문 이름 · 시간 · 나간 크기를 받아요", async () => {
    const seen: Array<{ door: string; status: number; outBytes: number }> = [];
    await handleDoorRequest(req(), "nope", { ...deps, meter: (m) => void seen.push(m) });
    expect(seen).toEqual([expect.objectContaining({ door: "nope", status: 404, outBytes: 18 })]);
  });
});

describe("서버 기록에는 오류의 종류만(값이 섞일 수 있는 글은 빼요)", () => {
  it("오류 글 · 자세한 글은 안 남기고 이름 · 코드 · 자리만", () => {
    const err = Object.assign(new Error('duplicate key value violates unique constraint "x"\nDETAIL: Key (login_id)=(secret-user) already exists.'), { code: "23505", constraint_name: "members_login_id_key", table_name: "members" });
    const line = describeError(err);
    expect(line).toContain("code=23505");
    expect(line).toContain("constraint=members_login_id_key");
    expect(line).not.toContain("secret-user");
    expect(line).not.toContain("duplicate key");
    expect(describeError(null)).toBe("name=?");
    expect(describeError("그냥 글자")).toBe("name=?");
  });
});
