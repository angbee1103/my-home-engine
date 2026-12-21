import { createECDH, createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NOTIFY_KINDS } from "@/lib/config/keys";
import { DND_0 } from "@/lib/config/limits";
import { checkPrefsPatch, inDnd, pushMessage, readPrefs, targetUrl, wantsKind } from "@/lib/data/notifyRules";
import { endpointShapeOk, pushEndpointOk } from "@/lib/data/pushEndpoint";
import { pushKeysOk } from "@/lib/server/push/keys";
import { tagOf } from "@/lib/server/push/send";
import { encryptPayload, vapidAuth, vapidKey } from "@/lib/server/push/webpush";
import { PUSH_TEXT } from "@/lib/text/notify";

/**
 * 기기 알림(B13) — 암호 · 서명 · 주소 · 규칙.
 * 암호는 RFC 8291 부록 A의 예와 **글자 하나까지** 같아야 해요(기기 알림 서비스 · 브라우저가 같은 규칙으로 풀어요).
 */

describe("내용 잠그기(RFC 8291 · aes128gcm)", () => {
  it("RFC 8291 부록 A — 정해진 열쇠 · 소금이면 정해진 결과", () => {
    const out = encryptPayload({
      p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
      auth: "BTBZMqHH6r4Tts7J_aSIgg",
      plaintext: Buffer.from("When I grow up, I want to be a watermelon"),
      salt: Buffer.from("DGv6ra1nlYgDCS1FRnbzlw", "base64url"),
      serverPrivate: Buffer.from("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", "base64url"),
    });
    expect(out.toString("base64url")).toBe(
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
    );
  });
  it("소금 · 서버 열쇠는 보낼 때마다 새로(같은 글이어도 다른 몸)", () => {
    const ecdh = createECDH("prime256v1");
    ecdh.generateKeys();
    const x = { p256dh: ecdh.getPublicKey().toString("base64url"), auth: Buffer.alloc(16, 7).toString("base64url"), plaintext: Buffer.from("같은 글") };
    expect(encryptPayload(x).equals(encryptPayload(x))).toBe(false);
  });
  it("모양이 틀린 열쇠 · 너무 긴 글은 거절", () => {
    expect(() => encryptPayload({ p256dh: "AAAA", auth: Buffer.alloc(16).toString("base64url"), plaintext: Buffer.from("a") })).toThrow();
    const ecdh = createECDH("prime256v1");
    ecdh.generateKeys();
    expect(() => encryptPayload({ p256dh: ecdh.getPublicKey().toString("base64url"), auth: Buffer.alloc(16).toString("base64url"), plaintext: Buffer.alloc(5000) })).toThrow();
  });
});

describe("보내는 사람 표시(VAPID · RFC 8292)", () => {
  it("ES256 서명 · aud = 서비스 주소 · sub = 우리 홈 주소 · 12시간 안", () => {
    const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const jwk = publicKey.export({ format: "jwk" });
    const pub = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x!, "base64url"), Buffer.from(jwk.y!, "base64url")]).toString("base64url");
    const priv = privateKey.export({ format: "jwk" }).d!;
    const now = new Date("2026-12-13T10:00:00Z");
    const h = vapidAuth("https://fcm.googleapis.com/fcm/send/abc", vapidKey(pub, priv), pub, "https://home.example", now);
    const m = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(h)!;
    expect(m[4]).toBe(pub);
    const body = JSON.parse(Buffer.from(m[2]!, "base64url").toString());
    expect(body).toEqual({ aud: "https://fcm.googleapis.com", exp: Math.floor(now.getTime() / 1000) + 12 * 3600, sub: "https://home.example" });
    const ok = verify("sha256", Buffer.from(`${m[1]}.${m[2]}`), { key: createPublicKey({ key: jwk, format: "jwk" }), dsaEncoding: "ieee-p1363" }, Buffer.from(m[3]!, "base64url"));
    expect(ok).toBe(true);
  });
});

describe("기기 알림 서비스 주소 — 정해진 곳만(S22 · Z39)", () => {
  it("받는 주소", () => {
    for (const u of [
      "https://fcm.googleapis.com/fcm/send/abcDEF123:APA91b-xyz",
      "https://web.push.apple.com/QGuQyavXutnMH_abc",
      "https://updates.push.services.mozilla.com/wpush/v2/gAAAAA",
      "https://wns2-par02p.notify.windows.com/w/?token=BQYAAAB",
    ])
      expect(pushEndpointOk(u), u).toBe(true);
  });
  it("안 받는 주소(다른 곳 · 안쪽 주소 · http · 포트 · 사용자 칸 · 비슷한 이름)", () => {
    for (const u of [
      "http://fcm.googleapis.com/fcm/send/abcdefghijk",
      "https://fcm.googleapis.com:8443/fcm/send/abcdefghijk",
      "https://user:pw@fcm.googleapis.com/fcm/send/abcdefghijk",
      "https://fcm.googleapis.com.evil.example/fcm/send/abcdefghijk",
      "https://evilfcm.googleapis.com/fcm/send/abcdefghijk",
      "https://127.0.0.1/fcm/send/abcdefghijk",
      "https://localhost/fcm/send/abcdefghijk",
      "https://notify.windows.com.evil.example/w/abcdefghijk",
      `https://fcm.googleapis.com/${"a".repeat(1000)}`,
      "javascript:alert(1)",
      42,
    ])
      expect(pushEndpointOk(u), String(u)).toBe(false);
  });
  it("가짜 문은 이 기기의 주소 흉내도 받아요(서버 문은 아니요)", () => {
    expect(endpointShapeOk("fake-1234-5678")).toBe(true);
    expect(pushEndpointOk("fake-1234-5678")).toBe(false);
  });
  it("기기 열쇠 둘의 모양", () => {
    const ecdh = createECDH("prime256v1");
    ecdh.generateKeys();
    expect(pushKeysOk({ p256dh: ecdh.getPublicKey().toString("base64url"), auth: Buffer.alloc(16).toString("base64url") })).toBe(true);
    expect(pushKeysOk({ p256dh: ecdh.getPublicKey("base64url", "compressed"), auth: Buffer.alloc(16).toString("base64url") })).toBe(false);
    expect(pushKeysOk({ p256dh: ecdh.getPublicKey().toString("base64url"), auth: Buffer.alloc(8).toString("base64url") })).toBe(false);
    expect(pushKeysOk(null)).toBe(false);
  });
});

describe("알림의 규칙(lib/data/notifyRules.ts — 두 문이 같이 씀)", () => {
  it("처음 값 · 모르는 칸은 버림 · 끄지 않은 종류는 받음 · 늘 오는 종류는 늘", () => {
    const p = readPrefs({ kinds: { memo: false, zzz: false, co_backup: false }, dnd: { on: true, from: "99:00" } });
    expect(p).toEqual({ kinds: { memo: false }, site: true, dnd: { on: true, from: DND_0.from, to: DND_0.to } });
    expect(wantsKind(p, "memo")).toBe(false);
    expect(wantsKind(p, "comment")).toBe(true);
    expect(wantsKind(p, "co_backup")).toBe(true);
  });
  it("고치기 검사(G19) — 끌 수 없는 종류 · 시각 모양", () => {
    const cur = readPrefs(null);
    expect(checkPrefsPatch(cur, { kinds: { co_reset: false } })).toEqual({ ok: false, fields: ["kinds"] });
    expect(checkPrefsPatch(cur, { dnd: { to: "24:00" } })).toEqual({ ok: false, fields: ["dnd_to"] });
    expect(checkPrefsPatch(cur, { dnd: { on: true, from: "22:00" }, kinds: { join: false } })).toEqual({ ok: true, next: { kinds: { join: false }, site: true, dnd: { on: true, from: "22:00", to: DND_0.to } } });
  });
  it("방해 금지 시간 — 자정을 넘는 시간 · 같은 시각 = 하루 내내 · 꺼짐 = 늘 아니요(홈 시간대)", () => {
    const at = (hhmm: string) => new Date(`2026-12-13T${hhmm}:00+09:00`);
    const night = { on: true, from: "23:00", to: "08:00" };
    expect(inDnd(night, at("23:30"))).toBe(true);
    expect(inDnd(night, at("07:59"))).toBe(true);
    expect(inDnd(night, at("08:00"))).toBe(false);
    expect(inDnd(night, at("12:00"))).toBe(false);
    expect(inDnd({ on: true, from: "09:00", to: "18:00" }, at("10:00"))).toBe(true);
    expect(inDnd({ on: true, from: "00:00", to: "00:00" }, at("15:00"))).toBe(true);
    expect(inDnd({ ...night, on: false }, at("23:30"))).toBe(false);
  });
  it("기기 알림 글 = 홈 이름 · 무슨 일만(종류마다 글이 있고 · 제목 · 이름 칸이 없음)", () => {
    for (const k of NOTIFY_KINDS) expect(PUSH_TEXT.body(k, 1, 80).length, k).toBeGreaterThan(3);
    const m = pushMessage("우리 홈", { kind: "memo", count: 3, to: { t: "post", board: "b-1", post: "p-1", entry: "e-1" }, group: "memo:p-1" }, 2);
    expect(m).toEqual({ title: "우리 홈", body: "방해 금지 동안 알림 2개 · 메모가 3개 이어졌어요", url: "/b/b-1/p-1?entry=e-1", tag: "memo:p-1" });
    expect(targetUrl(null)).toBe("/");
    expect(targetUrl({ t: "day", date: "2026-12-13" })).toBe("/?day=2026-12-13");
    expect(targetUrl({ t: "admin", section: "members", tab: "pending" })).toBe("/admin/members?tab=pending");
  });
  it("같은 자리 표(Topic · tag)는 내용 없는 지문 32자", () => {
    const t = tagOf("post:p-비밀:comments");
    expect(t).toMatch(/^[\w-]{32}$/);
    expect(t).not.toContain("p-");
  });
});

describe("서비스 워커(public/sw.js) — 알림 받기 · 누르기", () => {
  const sw = readFileSync("public/sw.js", "utf8");
  it("알림 받기 · 누르기 · 열린 화면에 신호만", () => {
    expect(sw).toMatch(/addEventListener\("push"/);
    expect(sw).toMatch(/addEventListener\("notificationclick"/);
    expect(sw).toContain('postMessage({ type: "v2-notify" })');
  });
  it("누르면 이 홈 안의 주소만 열어요(바깥 주소는 홈으로)", () => {
    expect(sw).toMatch(/u\.origin === self\.location\.origin/);
  });
});
