import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { listMigrations } from "../../db/runner.mjs";

/**
 * 서버 코드가 지킬 약속을 글자로 훑어요(25 문서 2장 · 4장) — 사람이 까먹어도 이 시험이 막아요.
 */
function* walk(dir: string): Generator<string> {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return;
  }
  for (const n of names) {
    if (n === "node_modules" || n.startsWith(".next") || n === ".git") continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}
const read = (p: string) => readFileSync(p, "utf8");
const code = (roots: string[]) => roots.flatMap((r) => [...walk(r)]).filter((p) => /\.(ts|tsx|mjs|js)$/.test(p));

describe("서버 코드의 약속", () => {
  it("lib/server의 파일은 모두 맨 위에 '브라우저로 내려가면 빌드를 멈추는 표시'가 있어요(비밀 값은 서버에만 — L4)", () => {
    const files = code(["lib/server"]);
    expect(files.length).toBeGreaterThan(3);
    expect(files.filter((f) => !read(f).startsWith('import "server-only";'))).toEqual([]);
  });

  it("화면 코드(components · features · lib의 다른 곳 · app의 화면)는 서버 코드를 가져오지 않아요", () => {
    const files = code(["components", "features", "lib", "app"]).filter((f) => !f.startsWith("lib/server/") && !f.startsWith("app/api/"));
    const bad = files.filter((f) => /from\s+["']@\/lib\/server\/|from\s+["'](\.\.\/)+server\/(db|door|env|handle|origin)|from\s+["']postgres["']/.test(read(f)));
    expect(bad).toEqual([]);
  });

  it("서버 환경 값은 lib/server/env.ts와 변경 실행기에서만 읽어요", () => {
    const names = /process\.env\.(POSTGRES_[A-Z_]+|SUPABASE_[A-Z_]+|SETUP_SECRET|CRON_SECRET|R2_[A-Z_]+)/;
    const files = code(["app", "components", "features", "lib"]).filter((f) => names.test(read(f)));
    expect(files).toEqual(["lib/server/env.ts"]);
  });

  it("값을 물음에 이어 붙이는 길(unsafe)은 변경 실행기 · 시험에서만 써요", () => {
    const files = code(["app", "components", "features", "lib", "scripts", "db"]).filter((f) => /\.unsafe\(/.test(read(f)));
    // 실험 대본(scripts/experiments)은 시험용 DB에서만 돌고 배포본에 안 들어가요
    expect(files.filter((f) => !f.startsWith("scripts/experiments/")).sort()).toEqual(["db/runner.mjs", "scripts/db/migrate.mjs"]);
  });

  it(".env.example에는 이름만 있어요(값 0)", () => {
    const lines = read(".env.example").split("\n").filter((l) => l.trim() && !l.trim().startsWith("#"));
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.filter((l) => !/^[A-Z0-9_]+=$/.test(l.trim()))).toEqual([]);
  });

  it("브라우저에 내려가는 환경 값(NEXT_PUBLIC_)은 '자료를 어디서 받나' 하나뿐이에요", () => {
    const found = new Set<string>();
    for (const f of code(["app", "components", "features", "lib", "scripts"])) for (const m of read(f).matchAll(/NEXT_PUBLIC_[A-Z0-9_]+/g)) found.add(m[0]);
    expect([...found]).toEqual(["NEXT_PUBLIC_DATA_SOURCE"]);
  });
});

describe("DB 변경 파일의 약속", () => {
  const migs = listMigrations("db/migrations");

  it("표는 안쪽 방(app)에만 만들고, 만든 파일에서 바로 잠금 규칙을 켜요", () => {
    for (const m of migs) {
      const sql = m.text.replace(/--.*$/gm, "");
      const made = [...sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?([a-z_."]+)/gi)].map((x) => x[1]!);
      for (const t of made) {
        expect(t.startsWith("app."), `${m.file}: ${t} — 표는 app 방에`).toBe(true);
        expect(new RegExp(`alter\\s+table\\s+${t.replace(".", "\\.")}\\s+enable\\s+row\\s+level\\s+security`, "i").test(sql), `${m.file}: ${t} — 잠금 규칙 켜기가 같은 파일에 없어요`).toBe(true);
      }
    }
  });

  it("되돌릴 수 없는 말(표 · 칸 지우기 · 비우기)이 없어요 — 진짜 홈을 연 뒤에는 덧붙이기만(CLAUDE.md 9장)", () => {
    for (const m of migs) {
      const sql = m.text.replace(/--.*$/gm, "");
      // "비우기를 막는 방아쇠"(before truncate on …)는 지우는 말이 아니라 막는 말이라 빼고 봐요(0002의 관리 기록)
      const body = sql.replace(/\bbefore\s+truncate\s+on\b/gi, "");
      expect(/\bdrop\s+(table|schema|column)\b|\btruncate\b|\bdrop\s+database\b/i.test(body), m.file).toBe(false);
    }
  });

  it("바깥 역할에 권한을 주는 말(grant … to anon / authenticated / service_role / public)이 없어요 — 열려면 db/exposed.json과 정답지부터", () => {
    for (const m of migs) {
      const sql = m.text.replace(/--.*$/gm, "");
      expect(/\bgrant\b[^;]*\bto\s+(anon|authenticated|service_role|public)\b/i.test(sql), m.file).toBe(false);
    }
  });
});
