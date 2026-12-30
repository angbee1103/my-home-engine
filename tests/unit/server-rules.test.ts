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

  it("세계형의 서버 코드는 lib/world/server에만 두고, 같은 표시가 맨 위에 있어요(D11-W0-3 2장 — 엔진의 규칙 코드는 lib/world의 다른 곳 · DB를 모름)", () => {
    const files = code(["lib/world/server"]);
    expect(files.length).toBeGreaterThan(0);
    expect(files.filter((f) => !read(f).startsWith('import "server-only";'))).toEqual([]);
    // lib/world의 다른 곳(규칙 엔진 · 숫자 · 검증)은 서버 것을 가져오지 않아요 — 시험 플레이(브라우저)와 서버가 같은 함수를 쓰려고
    const rest = code(["lib/world"]).filter((f) => !f.startsWith("lib/world/server/"));
    expect(rest.filter((f) => /from\s+["']@\/lib\/(server|world\/server)\/|from\s+["']postgres["']|server-only/.test(read(f)))).toEqual([]);
  });

  it("화면 코드(components · features · lib의 다른 곳 · app의 화면)는 서버 코드를 가져오지 않아요", () => {
    const files = code(["components", "features", "lib", "app"]).filter((f) => !f.startsWith("lib/server/") && !f.startsWith("lib/world/server/") && !f.startsWith("app/api/"));
    const bad = files.filter((f) => /from\s+["']@\/lib\/server\/|from\s+["']@\/lib\/world\/server\/|from\s+["'](\.\.\/)+server\/(db|door|env|handle|origin)|from\s+["']postgres["']/.test(read(f)));
    expect(bad).toEqual([]);
  });

  it("서버 환경 값은 lib/server/env.ts와 변경 실행기에서만 읽어요", () => {
    const names = /process\.env\.(POSTGRES_[A-Z_]+|SUPABASE_[A-Z_]+|SETUP_SECRET|CRON_SECRET|REALTIME_[A-Z_]+|R2_[A-Z_]+)/;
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

  it("거래 안에서 못 도는 말 · 거래를 끊는 말이 없어요 — 변경 하나 = 거래 하나라 중간에 틀리면 통째로 없던 일(28 문서 5-1)", () => {
    // 색인을 "잠그지 않고 만들기"(concurrently) · 청소(vacuum) 같은 말은 거래 안에서 못 돌고, commit · rollback은 거래를 끊어요.
    // 하나라도 있으면 "반쯤 적용된 변경"이 남을 수 있어서 막아요. (do $$ begin … end $$ 의 begin · end는 거래가 아니라 묶음이에요)
    const BAD = /\bconcurrently\b|\bvacuum\b|\breindex\b|\bcluster\b|\bcreate\s+database\b|\bcreate\s+tablespace\b|\balter\s+system\b|\b(commit|rollback|abort)\b\s*;|\b(begin|start\s+transaction)\s*;|\bset\s+session\b|\bcheckpoint\b/i;
    for (const m of migs) {
      const sql = m.text.replace(/--.*$/gm, "");
      expect(BAD.exec(sql)?.[0] ?? null, m.file).toBeNull();
    }
    // 이 검사가 실제로 잡는지(검사 자체의 시험)
    for (const bad of ["create index concurrently i on app.t (a);", "vacuum app.t;", "commit;", "begin;\ncreate table app.x ();"]) expect(BAD.test(bad), bad).toBe(true);
    for (const ok of ["do $$\nbegin\n  perform 1;\nend\n$$;", "create index if not exists i on app.t (a);"]) expect(BAD.test(ok), ok).toBe(false);
  });

  it("세계형 변경(이름이 w_로 시작)은 세계 표(app.w_…)만 만들고, 홈의 표는 적어 둔 곳만 건드려요(D11 4장 · 5장)", () => {
    /**
     * 세계형 변경이 홈(코어)의 표를 고칠 수 있는 곳 — 변경 파일마다. 줄을 더할 때는 D11-W○에 까닭을 먼저 적고,
     * 기준점 시험(tests/db/baseline.test.ts의 ALLOWED)에도 같이 적어요. "있는 칸 · 줄 · 읽기 규칙의 뜻을 바꾸지 않아요".
     */
    const CORE_TOUCH: Record<string, string[]> = {
      "0018_w_base.sql": ["app.files"],
      // 읽기 규칙을 하나씩 더하기만(세계형 게시판의 줄 · 세계의 파일 — D11 4장 2 · 4번 · D11-W1-1)
      "0019_w_world_people.sql": ["app.boards", "app.files"],
      // 읽기 규칙 둘 더하기만(캐릭터 사진 · 세계 전용 멤버가 올린 자기 그림 — D11-W1-3)
      "0022_w_characters.sql": ["app.files"],
      // 읽기 규칙 하나 더하기만(메시지의 사진 · 영상 — D11-W2-3)
      "0025_w_lines.sql": ["app.files"],
      // 읽기 규칙 하나 더하기만(가진 아이템의 그림 — D11-W3-1)
      "0026_w_state.sql": ["app.files"],
      // 빠진 파일의 자리가 받는 값만 넓히기(세계형 파일 종류 — 되돌리기가 멈추던 고침 · D11-W4-1 · 기준점 시험의 widenedChecks)
      "0028_w_entries.sql": ["app.files_gone"],
      // 읽기 규칙 하나 더하기만(적 · 추적자 · MPC · 엔딩 · 펫 · 키울 것 · 시설의 그림 — D11-W9-2 14장)
      "0051_w_pics.sql": ["app.files"],
      "0055_w_place_pics.sql": ["app.files"],
    };
    const FIRST_WORLD = 18;
    for (const m of migs) {
      const sql = m.text.replace(/--.*$/gm, "");
      const made = [...sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?([a-z_."]+)/gi)].map((x) => x[1]!);
      const touched = [...sql.matchAll(/(?:alter\s+table|create\s+policy\s+[a-z_"]+\s+on|create\s+(?:unique\s+)?index\s+(?:if\s+not\s+exists\s+)?[a-z_"]+\s+on|create\s+trigger\s+[a-z_"]+[^;]*?\son)\s+(?:only\s+)?(app\.[a-z_"]+)/gi)].map((x) => x[1]!);
      if (m.name.startsWith("w_")) {
        expect(m.id, `${m.file}: 세계형 변경은 ${FIRST_WORLD}번부터`).toBeGreaterThanOrEqual(FIRST_WORLD);
        expect(made.filter((t) => !t.startsWith("app.w_")), `${m.file}: 세계형 변경이 만드는 표는 app.w_로 시작`).toEqual([]);
        const core = [...new Set(touched.filter((t) => !t.startsWith("app.w_")))].sort();
        expect(core, `${m.file}: 홈의 표를 건드리는 곳`).toEqual([...(CORE_TOUCH[m.file] ?? [])].sort());
      } else {
        expect(made.filter((t) => t.startsWith("app.w_")), `${m.file}: w_ 표는 세계형 변경(이름이 w_로 시작하는 파일)에서만`).toEqual([]);
      }
    }
  });

  it("바깥 역할에 권한을 주는 말(grant … to anon / authenticated / service_role / public)이 없어요 — 열려면 db/exposed.json과 정답지부터", () => {
    for (const m of migs) {
      const sql = m.text.replace(/--.*$/gm, "");
      expect(/\bgrant\b[^;]*\bto\s+(anon|authenticated|service_role|public)\b/i.test(sql), m.file).toBe(false);
    }
  });
});
