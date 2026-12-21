import { X509Certificate } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";
import { describe, expect, it } from "vitest";
import { SUPABASE_ROOT_CAS, SUPABASE_ROOT_CA_INFO, TLS_VERIFY_CODES, dbSsl, isLocalDbHost } from "../../db/ca.mjs";
import { explainConnectError } from "../../db/runner.mjs";

/**
 * DB 연결의 인증서 확인(V1 보안 점검 1차 · 27 문서 2장 다 · 3장 ③).
 *
 * - 연결 설정은 "암호화 + 상대가 진짜 DB인지 확인"이에요. 암호화만 하는 값(`"require"` · `rejectUnauthorized: false`)으로
 *   되돌아가면 이 시험이 떨어져요(B16 기록에 "켜짐"이라고 적었는데 사실은 꺼져 있던 일이 다시 없게).
 * - 실은 뿌리 인증서 파일이 바뀌면(지문이 달라지면) 알려 줘요 — 바꿀 때는 받은 곳을 다시 확인하고 지문을 같이 고쳐요.
 */

function* walk(dir: string): Generator<string> {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return;
  }
  for (const n of names) {
    if (n === "node_modules" || n.startsWith(".next")) continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.(ts|tsx|mjs|js)$/.test(n)) yield p;
  }
}

describe("실어 둔 Supabase 뿌리 인증서", () => {
  it("둘 다 읽히고 · 뿌리 인증서(스스로 서명 · CA)이고 · 지문 · 끝나는 날이 적어 둔 값과 같아요", () => {
    expect(SUPABASE_ROOT_CAS).toHaveLength(SUPABASE_ROOT_CA_INFO.length);
    SUPABASE_ROOT_CAS.forEach((pem, i) => {
      const info = SUPABASE_ROOT_CA_INFO[i]!;
      const c = new X509Certificate(pem);
      expect(c.fingerprint256, info.name).toBe(info.sha256);
      expect(c.ca, `${info.name} — CA`).toBe(true);
      expect(c.subject, info.name).toContain("O=Supabase Inc");
      expect(c.issuer).toBe(c.subject);
      expect(c.verify(c.publicKey), `${info.name} — 스스로 서명`).toBe(true);
      expect(new Date(c.validTo).toISOString().slice(0, 10), `${info.name} — 끝나는 날`).toBe(info.notAfter);
    });
    // 2021년 것과 2025년 것은 이름이 같아도 열쇠가 달라요(하나만 실으면 다른 쪽 서버에 못 닿아요)
    const keys = SUPABASE_ROOT_CAS.map((pem) => new X509Certificate(pem).publicKey.export({ type: "spki", format: "pem" }));
    expect(new Set(keys).size).toBe(2);
  });

  it("실린 것은 인증서뿐이에요(개인 열쇠 0)", () => {
    const text = readFileSync("db/ca.mjs", "utf8");
    expect(text).not.toMatch(/PRIVATE KEY/);
    expect(text.match(/-----BEGIN CERTIFICATE-----/g)).toHaveLength(SUPABASE_ROOT_CAS.length);
  });
});

describe("연결의 ssl 설정", () => {
  it("이 컴퓨터의 DB만 암호화 없이 — 그 밖은 늘 인증서 확인을 켜요", () => {
    for (const url of ["postgres://u:p@localhost:5432/x", "postgresql://u:p@127.0.0.1:54322/postgres", "postgres://u:p@[::1]:5432/x"]) expect(dbSsl(url), url).toBe(false);
    for (const url of [
      "postgresql://postgres.abcdefghijklmnopqrst:pw@aws-0-ap-northeast-2.pooler.supabase.com:6543/postgres",
      "postgresql://postgres.abcdefghijklmnopqrst:pw@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres?sslmode=require",
      "postgresql://postgres:pw@db.abcdefghijklmnopqrst.supabase.co:5432/postgres",
      "postgresql://u:pw@db.example.com:5432/app",
      "postgresql://u:pw@localhost.example.com:5432/app", // 이름만 닮은 바깥 주소
      "주소 모양이 아님",
    ]) {
      const ssl = dbSsl(url);
      expect(ssl, url).not.toBe(false);
      if (ssl === false) continue;
      expect(ssl.rejectUnauthorized, url).toBe(true);
      for (const pem of SUPABASE_ROOT_CAS) expect(ssl.ca, url).toContain(pem);
      expect(ssl.ca.length, "Node가 원래 믿는 공개 인증 기관도 같이").toBeGreaterThan(SUPABASE_ROOT_CAS.length + 50);
    }
    expect(isLocalDbHost("localhost.example.com")).toBe(false);
  });

  it("주소 끝에 붙은 sslmode=require · 환경 값 PGSSLMODE가 확인을 느슨하게 바꾸지 못해요(Vercel–Supabase 연동이 넣는 주소 모양)", () => {
    const url = "postgresql://postgres.abcdefghijklmnopqrst:pw@aws-0-ap-northeast-2.pooler.supabase.com:6543/postgres?sslmode=require&supa=base-pooler.x";
    const before = process.env.PGSSLMODE;
    process.env.PGSSLMODE = "require";
    try {
      // 연결은 물음을 보낼 때 맺어요 — 여기서는 라이브러리가 정한 설정만 봐요(바깥으로 아무것도 안 나가요)
      const sql = postgres(url, { max: 1, prepare: false, ssl: dbSsl(url), onnotice: () => {} });
      const ssl = sql.options.ssl as { rejectUnauthorized?: boolean; ca?: string[]; checkServerIdentity?: unknown };
      expect(typeof ssl).toBe("object");
      expect(ssl.rejectUnauthorized).toBe(true);
      expect(ssl.ca).toContain(SUPABASE_ROOT_CAS[0]);
      expect(ssl.checkServerIdentity, "서버 이름 확인을 끄는 함수가 끼어들지 않아요").toBeUndefined();
    } finally {
      if (before === undefined) delete process.env.PGSSLMODE;
      else process.env.PGSSLMODE = before;
    }
  });

  it("연결을 만드는 두 곳(서버 · 변경 실행기)이 이 설정을 쓰고, 확인을 끄는 값이 코드 어디에도 없어요", () => {
    expect(readFileSync("lib/server/db.ts", "utf8")).toMatch(/ssl:\s*dbSsl\(POSTGRES_URL\)/);
    expect(readFileSync("scripts/db/migrate.mjs", "utf8")).toMatch(/ssl:\s*dbSsl\(url\)/);
    const bad: string[] = [];
    // 실험 대본(scripts/experiments)은 시험용 DB(이 컴퓨터)에서만 돌고 배포본에 안 들어가요
    for (const root of ["app", "lib", "db", "scripts"]) {
      for (const f of walk(root)) {
        if (f.startsWith("scripts/experiments/")) continue;
        const code = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ""); // 주석 빼고
        if (/rejectUnauthorized\s*:\s*false/.test(code) || /ssl\s*:\s*[^,\n]*["'](require|prefer|allow|no-verify)["']/.test(code) || /NODE_TLS_REJECT_UNAUTHORIZED/.test(code)) bad.push(f);
      }
    }
    expect(bad, "인증서 확인을 끄는 설정").toEqual([]);
  });

  it("인증서 확인에 실패하면 빌드 기록에 까닭이 쉬운 말로 나와요(주소 · 비밀번호 문제와 갈라서)", () => {
    for (const code of TLS_VERIFY_CODES) {
      const said = explainConnectError({ code, message: "x" });
      expect(said, code).toContain("인증서");
      expect(said, code).toContain(code);
    }
    expect(explainConnectError({ code: "28P01" })).toContain("비밀번호");
  });
});
