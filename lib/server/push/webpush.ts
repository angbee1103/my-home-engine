import "server-only";
import { createCipheriv, createECDH, createHmac, createPrivateKey, randomBytes, sign, type KeyObject } from "node:crypto";

/**
 * 기기 알림(웹 푸시)의 암호 · 서명 — 라이브러리 없이 node:crypto로(백엔드 B13 · D10-B13).
 *
 * - 내용 잠그기: RFC 8291(웹 푸시 메시지 암호화) + RFC 8188(aes128gcm). 기기마다 받은 열쇠 둘(p256dh · auth)로 잠가서,
 *   기기 알림 서비스(구글 · 애플 · 모질라 …)도 내용을 못 읽어요. 그래도 글에는 "홈 이름 · 무슨 일"만 실어요(D8 15장 ④).
 * - 보내는 사람 표시: RFC 8292(VAPID) — 설치할 때 만든 열쇠 한 벌(home_secrets의 vapid_public · vapid_private)로 서명한 짧은 표(JWT · ES256).
 * - 시험이 RFC 8291 부록 A의 예(정해진 열쇠 · 소금 → 정해진 결과)와 글자 하나까지 같은지 봐요(tests/unit/webpush.test.ts).
 */

const b64u = (b: Uint8Array) => Buffer.from(b).toString("base64url");
const unb64u = (s: string) => Buffer.from(s, "base64url");

function hmac(key: Uint8Array, data: Uint8Array): Buffer {
  return createHmac("sha256", key).update(data).digest();
}
/** HKDF-Expand(첫 덩어리만 — 32바이트까지면 충분해요) */
function expand(prk: Uint8Array, info: Uint8Array, len: number): Buffer {
  return hmac(prk, Buffer.concat([info, Buffer.from([1])])).subarray(0, len);
}

/** 한 묶음(record)의 크기 — 우리 글은 늘 한 묶음 안에 들어가요(PUSH_PAYLOAD_MAX) */
export const RECORD_SIZE = 4096;
/** 잠그기 전 글의 끝(바이트) — 서비스들이 받아 주는 4KB보다 넉넉히 아래 */
export const PUSH_PAYLOAD_MAX = 3000;

export type EncryptInput = {
  /** 기기가 준 공개 열쇠(p256dh · base64url · 65바이트) */
  p256dh: string;
  /** 기기가 준 비밀(auth · base64url · 16바이트) */
  auth: string;
  plaintext: Uint8Array;
  /** 시험용 — 안 주면 무작위 */
  salt?: Uint8Array;
  /** 시험용 — 서버 쪽 한 번 쓰는 열쇠(비밀 쪽 32바이트) · 안 주면 무작위 */
  serverPrivate?: Uint8Array;
};

/** 글 하나를 그 기기만 풀 수 있게 잠가요(aes128gcm 몸 그대로 — 머리 + 잠근 글) */
export function encryptPayload(x: EncryptInput): Buffer {
  const uaPublic = unb64u(x.p256dh);
  const authSecret = unb64u(x.auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error("bad p256dh");
  if (authSecret.length !== 16) throw new Error("bad auth");
  if (x.plaintext.length > PUSH_PAYLOAD_MAX) throw new Error("payload too big");

  const ecdh = createECDH("prime256v1");
  if (x.serverPrivate) ecdh.setPrivateKey(Buffer.from(x.serverPrivate));
  else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const shared = ecdh.computeSecret(uaPublic);
  const salt = x.salt ? Buffer.from(x.salt) : randomBytes(16);

  // RFC 8291 3.4 — 기기의 비밀(auth)과 두 공개 열쇠로 IKM
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0", "latin1"), uaPublic, asPublic]);
  const ikm = expand(hmac(authSecret, shared), keyInfo, 32);
  // RFC 8188 2.2 · 2.3 — 소금으로 내용 열쇠(CEK)와 nonce
  const prk = hmac(salt, ikm);
  const cek = expand(prk, Buffer.from("Content-Encoding: aes128gcm\0", "latin1"), 16);
  const nonce = expand(prk, Buffer.from("Content-Encoding: nonce\0", "latin1"), 12);

  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  // 마지막 묶음 표시(0x02) — 채움 바이트는 넣지 않아요
  const body = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(x.plaintext), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const head = Buffer.alloc(16 + 4 + 1);
  salt.copy(head, 0);
  head.writeUInt32BE(RECORD_SIZE, 16);
  head.writeUInt8(asPublic.length, 20);
  return Buffer.concat([head, asPublic, body]);
}

/** VAPID 열쇠 한 벌(설치 때 만든 값 — 공개 쪽 = 압축 안 한 점 65바이트 · 비밀 쪽 = 32바이트 · 둘 다 base64url) → 서명 열쇠 */
export function vapidKey(pub: string, priv: string): KeyObject {
  const p = unb64u(pub);
  if (p.length !== 65 || p[0] !== 4) throw new Error("bad vapid public");
  return createPrivateKey({ key: { kty: "EC", crv: "P-256", x: b64u(p.subarray(1, 33)), y: b64u(p.subarray(33)), d: priv }, format: "jwk" });
}

/** 보내는 사람 표시가 유효한 시간 — 서비스들은 24시간까지 받아요(RFC 8292 2장) · 넉넉히 12시간 */
export const VAPID_HOURS = 12;

/**
 * 보내는 사람 표시(Authorization 머리말 값) — aud = 받는 서비스의 주소(scheme://host) · sub = 우리 홈 주소(https://…).
 * 애플은 sub가 mailto: 또는 https: 주소여야 받아요. 우리 홈 주소를 넣어요(설치하는 사람이 메일을 따로 안 넣게).
 */
export function vapidAuth(endpoint: string, key: KeyObject, pub: string, sub: string, now: Date): string {
  const aud = new URL(endpoint).origin;
  const head = b64u(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u(Buffer.from(JSON.stringify({ aud, exp: Math.floor(now.getTime() / 1000) + VAPID_HOURS * 3600, sub })));
  const sig = sign("sha256", Buffer.from(`${head}.${body}`), { key, dsaEncoding: "ieee-p1363" });
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${pub}`;
}
