import { createDecipheriv, createECDH, createHmac, randomBytes } from "node:crypto";

/** 기기 알림 시험의 "기기" — 열쇠를 만들고, 받은 몸을 진짜 기기처럼 풀어 봐요(notify.test.ts · world-lines.test.ts) */
export type Device = { endpoint: string; p256dh: string; auth: string; ecdh: ReturnType<typeof createECDH>; authKey: Buffer };
let seq = 0;
export function newDevice(host = "fcm.googleapis.com"): Device {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const authKey = randomBytes(16);
  return { endpoint: `https://${host}/fcm/send/t${++seq}-${randomBytes(6).toString("hex")}`, p256dh: ecdh.getPublicKey().toString("base64url"), auth: authKey.toString("base64url"), ecdh, authKey };
}
export const reg = (d: Device) => ({ endpoint: d.endpoint, ua: "시험 · 크롬", keys: { p256dh: d.p256dh, auth: d.auth } });

const hmac = (k: Uint8Array, d: Uint8Array) => createHmac("sha256", k).update(d).digest();
/** 기기가 하는 일 — 받은 몸을 기기의 열쇠로 풀어요(RFC 8291 · 8188) */
export function decrypt(d: Device, body: Uint8Array): Record<string, string> {
  const b = Buffer.from(body);
  const salt = b.subarray(0, 16);
  const idlen = b[20]!;
  const asPublic = b.subarray(21, 21 + idlen);
  const ct = b.subarray(21 + idlen);
  const ua = d.ecdh.getPublicKey();
  const ikm = hmac(hmac(d.authKey, d.ecdh.computeSecret(asPublic)), Buffer.concat([Buffer.from("WebPush: info\0", "latin1"), ua, asPublic, Buffer.from([1])])).subarray(0, 32);
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.concat([Buffer.from("Content-Encoding: aes128gcm\0", "latin1"), Buffer.from([1])])).subarray(0, 16);
  const nonce = hmac(prk, Buffer.concat([Buffer.from("Content-Encoding: nonce\0", "latin1"), Buffer.from([1])])).subarray(0, 12);
  const dec = createDecipheriv("aes-128-gcm", cek, nonce);
  dec.setAuthTag(ct.subarray(ct.length - 16));
  const plain = Buffer.concat([dec.update(ct.subarray(0, ct.length - 16)), dec.final()]);
  if (plain[plain.length - 1] !== 2) throw new Error("마지막 묶음 표시가 아니에요");
  return JSON.parse(plain.subarray(0, plain.length - 1).toString("utf8")) as Record<string, string>;
}
