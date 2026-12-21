import "server-only";
import postgres from "postgres";
import { dbSsl } from "../../db/ca.mjs";
import { serverEnv } from "./env";

/**
 * 서버의 DB 연결(D10 2장 ② — 문은 우리 서버를 지나 DB에 바로 닿아요).
 *
 * - 풀러의 거래 모드 주소를 써요. 그래서 "미리 준비해 두는 물음(prepared statement)"을 끄고(`prepare: false`),
 *   세션에 남는 설정을 쓰지 않아요(`set local`만 — 거래가 끝나면 사라져요).
 * - 물음은 늘 꼬리표 글(sql`…${값}`)로 써요. 값은 글에 이어 붙지 않고 따로 가서, 값으로 물음을 바꿔치기할 수 없어요.
 *   `sql.unsafe`는 변경 실행기(db/runner.mjs)에서만 써요 — 시험(tests/unit/server-rules.test.ts)이 막아요.
 * - 연결 수는 적게: 무료 DB의 풀러는 손님 200 · 직접 연결 60까지예요(D10 1장).
 * - 암호화 + **인증서 확인**(상대가 진짜 DB인지 — 서명 · 기한 · 서버 이름)을 켜요. 믿는 뿌리 인증서는 db/ca.mjs에 실려 있어요.
 *   전의 `ssl: "require"`는 암호화만 하고 상대를 확인하지 않았어요(V1 보안 점검 1차 · 27 문서 2장 다). 이 컴퓨터의 DB(시험)만 암호화 없이.
 *   `"require"` · `rejectUnauthorized: false`로 되돌리면 시험(tests/unit/db-ca.test.ts)이 떨어져요.
 */
export type Db = postgres.Sql;
export type Tx = postgres.TransactionSql;

let client: Db | null = null;

export function db(): Db {
  if (client) return client;
  const { POSTGRES_URL } = serverEnv();
  client = postgres(POSTGRES_URL, {
    max: 3,
    prepare: false,
    idle_timeout: 20,
    connect_timeout: 10,
    ssl: dbSsl(POSTGRES_URL),
    onnotice: () => {},
  });
  return client;
}

/** 시험에서만: 시험용 DB의 연결을 끼워 넣어요 */
export function _setDbForTests(next: Db | null): void {
  client = next;
}
