import { generateKeyPairSync, verify, createPublicKey } from "node:crypto";
import type { Sql } from "postgres";

/** 실시간 시험의 값(W2-②) — 시험마다 새로 만든 가짜 서명 열쇠. 진짜 열쇠는 어디에도 안 적어요 */
export function fakeLiveEnv(): { jwk: Record<string, string>; set: () => void; clear: () => void } {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = { ...(privateKey.export({ format: "jwk" }) as Record<string, string>), kid: "test-kid", alg: "ES256", use: "sig" };
  return {
    jwk,
    set: () => {
      process.env.SUPABASE_URL = "http://127.0.0.1:54399";
      process.env.SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test_only_0000000000";
      process.env.REALTIME_SIGNING_KEY = JSON.stringify(jwk);
    },
    clear: () => {
      for (const k of ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "REALTIME_SIGNING_KEY"]) delete process.env[k];
    },
  };
}

export type Claims = { role: string; aud: string; iat: number; exp: number; w_t: string[]; w_s?: string };
/** 출입증을 풀어 봐요(서명도 공개 쪽 열쇠로 확인) */
export function readPass(token: string, jwk: Record<string, string>): { head: Record<string, unknown>; claims: Claims; good: boolean } {
  const [h, b, s] = token.split(".") as [string, string, string];
  const pub = createPublicKey({ key: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y } as never, format: "jwk" });
  const dec = (x: string) => JSON.parse(Buffer.from(x, "base64url").toString("utf8"));
  return { head: dec(h), claims: dec(b), good: verify("sha256", Buffer.from(`${h}.${b}`), { key: pub, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url")) };
}

export type Sent = { topic: string; event: string; payload: Record<string, unknown>; private: boolean };
export const sentAll = async (sql: Sql): Promise<Sent[]> => (await sql`select topic, event, payload, private from realtime.messages order by inserted_at, topic, id`) as unknown as Sent[];
/** 이 DB에서 보낸 것이 실시간 표에 남나(자동 시험의 Supabase 묶음은 실시간 서비스가 한 번 붙어야 그날의 자리가 생겨요) */
export async function canSend(sql: Sql): Promise<boolean> {
  if (!(await sql`select to_regclass('realtime.messages') as t`)[0]!.t) return false;
  await sql`select app.w_rt_send('w:can-send', 'probe', '{}'::jsonb)`;
  return (await sql`select 1 from realtime.messages where topic = 'w:can-send'`).length > 0;
}
