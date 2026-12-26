import { beforeEach, describe, expect, it } from "vitest";
import type { DeviceSub, SubscribeResult } from "@/lib/notify/device";
import { makeResync, pushLock, type ResyncDeps } from "@/lib/notify/resync";

/**
 * 앱을 열 때 알림 주소 다시 맞추기(29 문서 4장 2번 · 2026-12-27) — **서버를 부른 횟수**를 지켜요(무료 한도).
 * 같으면 0번 · 다르면 1번 · 실패해도 앱을 한 번 여는 동안 되풀이하지 않음 · 켠 표가 없으면(끔 · 로그아웃) 아무것도 안 함 · 묻는 창 0.
 */
const OLD = "https://fcm.googleapis.com/fcm/send/old";
const NEW = "https://fcm.googleapis.com/fcm/send/new";

function phone(over: Partial<{ mark: string | null; granted: boolean; stored: string | null; current: string | null | "unknown"; subOk: boolean; addOk: boolean | "throw"; logoutWhileSub: boolean }> = {}) {
  const s = { mark: "KEY" as string | null, granted: true, stored: OLD as string | null, current: OLD as string | null | "unknown", subOk: true, addOk: true as boolean | "throw", logoutWhileSub: false, ...over };
  const calls: { endpoint: string; old: string | null }[] = [];
  let subs = 0;
  const deps: ResyncDeps = {
    mark: () => s.mark,
    granted: () => s.granted,
    stored: () => s.stored,
    current: async () => s.current,
    subscribe: async (): Promise<SubscribeResult> => {
      subs++;
      if (s.logoutWhileSub) s.mark = null;
      if (!s.subOk) return { ok: false, step: "subscribe", detail: "AbortError" };
      s.stored = s.current = NEW;
      return { ok: true, sub: { endpoint: NEW, keys: { p256dh: "p", auth: "a" } } };
    },
    remember: (ep) => {
      s.stored = ep;
    },
    add: async (sub: DeviceSub, old) => {
      calls.push({ endpoint: sub.endpoint, old });
      if (s.addOk === "throw") throw new Error("network");
      return s.addOk;
    },
  };
  return { s, calls, subs: () => subs, deps, open: () => makeResync(deps) };
}

beforeEach(() => {
  pushLock.held = false;
});

describe("주소가 같으면 서버를 안 불러요", () => {
  it("앱을 열고 · 화면으로 백 번 돌아와도 0번", async () => {
    const p = phone();
    const look = p.open();
    for (let i = 0; i < 100; i++) expect(await look()).toBe("same");
    expect(p.calls).toHaveLength(0);
    expect(p.subs()).toBe(0);
  });
});

describe("주소가 다르거나 없으면 한 번만", () => {
  it.each([["바뀜", NEW], ["없어짐", null]] as const)("%s → 다시 구독하고 서버에 한 번(옛 주소를 같이) · 그 뒤로는 0번", async (_n, current) => {
    const p = phone({ current });
    const look = p.open();
    expect(await look()).toBe("done");
    for (let i = 0; i < 20; i++) expect(await look()).toBe("spent");
    expect(p.calls).toEqual([{ endpoint: NEW, old: OLD }]);
    // 다음에 앱을 열면 이제 같은 주소 — 0번
    expect(await p.open()()).toBe("same");
    expect(p.calls).toHaveLength(1);
  });
  it.each([[false], ["throw"]] as const)("서버가 못 받으면(%s) 앱을 여는 동안 다시 안 불러요 · 다음에 열 때 한 번 더", async (addOk) => {
    const p = phone({ current: null, addOk });
    const look = p.open();
    expect(await look()).toBe("failed");
    for (let i = 0; i < 20; i++) expect(await look()).toBe("spent");
    expect(p.calls).toHaveLength(1);
    expect(p.s.stored, "적어 둔 주소는 옛것으로(다음에 다시 다른 것으로 보이게)").toBe(OLD);
    p.s.addOk = true;
    expect(await p.open()()).toBe("done");
    expect(p.calls).toEqual([{ endpoint: NEW, old: OLD }, { endpoint: NEW, old: OLD }]);
  });
  it("구독부터 안 되면 서버 0번 · 되풀이 0", async () => {
    const p = phone({ current: null, subOk: false });
    const look = p.open();
    expect(await look()).toBe("failed");
    for (let i = 0; i < 20; i++) expect(await look()).toBe("spent");
    expect([p.subs(), p.calls.length]).toEqual([1, 0]);
  });
  it("한꺼번에 두 번 불려도(열기 + 화면으로 돌아옴) 서버는 한 번", async () => {
    const p = phone({ current: NEW });
    const look = p.open();
    await Promise.all([look(), look(), look()]);
    expect(p.calls).toHaveLength(1);
  });
});

describe("건드리지 않는 때", () => {
  it.each([
    ["켠 표가 없음([끔] · 로그아웃 · 켠 적 없음)", { mark: null, current: null }],
    ["알림 허용이 아님(묻지 않아요)", { granted: false, current: null }],
  ] as const)("%s → 구독도 서버도 0번", async (_n, over) => {
    const p = phone(over);
    const look = p.open();
    for (let i = 0; i < 5; i++) expect(await look()).toBe("off");
    expect([p.subs(), p.calls.length]).toEqual([0, 0]);
  });
  it("브라우저의 주소를 못 읽으면(서비스 워커가 아직 없음) 없어진 것으로 보지 않아요", async () => {
    const p = phone({ current: "unknown" });
    expect(await p.open()()).toBe("unknown");
    expect([p.subs(), p.calls.length]).toEqual([0, 0]);
  });
  it("[켬] · [끔]을 누르는 중이면 비켜요", async () => {
    const p = phone({ current: null });
    pushLock.held = true;
    expect(await p.open()()).toBe("off");
    expect(p.subs()).toBe(0);
  });
  it("다시 구독하는 사이에 로그아웃하면 서버에 안 알려요", async () => {
    const p = phone({ current: null, logoutWhileSub: true });
    expect(await p.open()()).toBe("failed");
    expect(p.calls).toHaveLength(0);
  });
});
