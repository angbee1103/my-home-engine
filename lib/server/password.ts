import "server-only";
import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { PW_HASH } from "@/lib/config/limits";

/**
 * 계정 비밀번호의 지문(D10 B2 · D2 12장 D).
 *
 * - 비밀번호 그대로는 어디에도 남기지 않아요. DB(app.member_secrets)에는 되돌려 읽을 수 없는 지문만 있어요.
 * - 모양: `scrypt$<logN>$<r>$<p>$<소금>$<지문>`(소금 · 지문은 base64url). 지문마다 그때의 세기를 같이 적어서,
 *   나중에 PW_HASH를 올려도 옛 지문으로 확인되고(`weaker`가 참이면 로그인할 때 새 세기로 다시 만들어 둬요).
 * - 견줄 때는 시간 차이로 새지 않는 비교(timingSafeEqual)를 써요.
 * - 없는 아이디로 로그인해도 같은 세기의 계산을 한 번 해요(`verifyNobody` — 빠르기로 가입 여부를 알 수 없게 · D7 A1).
 */

type Cost = { logN: number; r: number; p: number; keyLen: number };
let cost: Cost = { ...PW_HASH };

/** 시험에서만: 세기를 낮춰 시험을 빨리 돌려요(진짜 서버는 늘 PW_HASH) */
export function _setHashCostForTests(logN: number | null): void {
  cost = logN === null ? { ...PW_HASH } : { ...PW_HASH, logN };
}

function scrypt(pw: string, salt: Buffer, c: Cost): Promise<Buffer> {
  const N = 2 ** c.logN;
  // 메모리 = 128 · N · r 바이트(2^16 · 8 = 64MB) — 넉넉히 두 배를 허락해요
  const opts: ScryptOptions = { N, r: c.r, p: c.p, maxmem: 256 * N * c.r };
  return new Promise((ok, fail) => scryptCb(pw.normalize("NFC"), salt, c.keyLen, opts, (err, key) => (err ? fail(err) : ok(key))));
}

const b64 = (b: Buffer) => b.toString("base64url");

/** 새 비밀번호 → 지문 */
export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, cost);
  return ["scrypt", cost.logN, cost.r, cost.p, b64(salt), b64(key)].join("$");
}

type Parsed = Cost & { salt: Buffer; key: Buffer };

function parse(stored: string): Parsed | null {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return null;
  const [logN, r, p] = parts.slice(1, 4).map(Number) as [number, number, number];
  // 말이 안 되는 세기(너무 크면 서버가 멈춰요)는 읽지 않아요
  if (![logN, r, p].every(Number.isInteger) || logN < 1 || logN > 20 || r < 1 || r > 32 || p < 1 || p > 4) return null;
  const salt = Buffer.from(parts[4]!, "base64url");
  const key = Buffer.from(parts[5]!, "base64url");
  if (salt.length < 8 || key.length < 16 || key.length > 64) return null;
  return { logN, r, p, keyLen: key.length, salt, key };
}

export type Verdict = { ok: boolean; weaker: boolean };

/** 지문과 견줘요. 지문이 없거나 망가졌으면 같은 세기의 계산을 한 번 하고 "틀림"이에요 */
export async function verifyPassword(stored: string | null, pw: string): Promise<Verdict> {
  const parsed = stored ? parse(stored) : null;
  if (!parsed) {
    await verifyNobody(pw);
    return { ok: false, weaker: false };
  }
  const got = await scrypt(pw, parsed.salt, parsed);
  const ok = got.length === parsed.key.length && timingSafeEqual(got, parsed.key);
  return { ok, weaker: ok && (parsed.logN < cost.logN || parsed.r !== cost.r || parsed.p !== cost.p) };
}

/** 없는 아이디일 때: 지금 세기로 계산만 한 번(답은 늘 틀림) */
export async function verifyNobody(pw: string): Promise<void> {
  await scrypt(pw, Buffer.alloc(16, 7), cost);
}
