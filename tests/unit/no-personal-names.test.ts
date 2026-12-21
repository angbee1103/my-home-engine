import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * 코드 · 주석 · 시험 이름에 실제 사람 이름과 실제 홈 이름을 쓰지 않아요(CLAUDE.md 10장 · F23 2번에서 정함).
 * 누가 정했는지는 프로젝트 문서에만 적어요. 사람이 까먹어도 이 시험이 막아요.
 * 저장소를 공개하면서(2026-12-21) 맨 위 폴더의 글(CLAUDE.md · README.md · CHANGELOG.md …)과 `.github`도 같이 봐요.
 *
 * 찾는 낱말은 이 파일에 그대로 적지 않고 글자 번호로 만들어요(이 파일도 검사에 걸리지 않게).
 */

const BANNED = [
  [0xc559, 0xbe44], // 기획자 별명
  [0xb2aa, 0xb2d8], // 공동 창작자 호칭
  [0xd0c1, 0xb2aa], // 실제 홈 이름
].map((codes) => String.fromCharCode(...codes));
// 로마자로 쓴 별명 · 홈 이름 · 홈 주소(이 줄도 걸리지 않게 조각을 이어 만들어요)
const BANNED_LATIN = ([["ang", "b(i|ee)"], ["tak", "neup"], ["tak", "nup"], ["tak", "mire"]] as const).map(([a, b]) => new RegExp(a + b, "i"));

const ROOTS = ["app", "components", "features", "lib", "tests", "scripts", "dev", "public", "db", ".github"];
const EXT = /\.(ts|tsx|js|mjs|cjs|mts|css|json|html|svg|txt|sql|toml|md|yml|yaml)$/;
/** 맨 위 폴더에서 보지 않는 파일 — 설치한 라이브러리 목록(크고, 우리가 쓴 글이 아니에요) */
const TOP_SKIP = new Set(["package-lock.json"]);

/** 맨 위 폴더의 파일(폴더는 ROOTS가 봐요) — 확장자가 없는 것(LICENSE · .env.example)도 글이면 봐요 */
function* topFiles(): Generator<string> {
  for (const n of readdirSync(".")) {
    if (TOP_SKIP.has(n) || n === ".git") continue;
    let st;
    try {
      st = statSync(n);
    } catch {
      continue;
    }
    if (st.isFile() && st.size < 2_000_000 && (EXT.test(n) || !/\.[a-z0-9]+$/i.test(n) || n.startsWith(".env"))) yield n;
  }
}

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
    else if (EXT.test(n)) yield p;
  }
}

describe("실제 사람 이름 · 홈 이름이 코드에 없어요", () => {
  const hits = (files: Iterable<string>): string[] => {
    const found: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      text.split("\n").forEach((line, i) => {
        if (BANNED.some((w) => line.includes(w)) || BANNED_LATIN.some((r) => r.test(line))) found.push(`${f}:${i + 1}`);
      });
    }
    return found;
  };

  it("app · components · features · lib · tests · scripts · dev · public · db · .github", () => {
    const found: string[] = [];
    for (const root of ROOTS) found.push(...hits(walk(root)));
    expect(found, "코드 · 주석 · 시험에 실제 이름이 있어요 — 프로젝트 문서에만 적어요").toEqual([]);
  });

  it("맨 위 폴더의 글 — CLAUDE.md · README.md · CHANGELOG.md · SECURITY.md · CREDITS.md · 설정 파일", () => {
    const files = [...topFiles()];
    // 꼭 보는 파일이 목록에 들어 있는지(이름이 바뀌어 조용히 빠지는 일을 막아요)
    for (const must of ["CLAUDE.md", "README.md", "CHANGELOG.md", "SECURITY.md"]) expect(files).toContain(must);
    expect(hits(files), "맨 위 폴더의 글에 실제 이름이 있어요 — 프로젝트 문서에만 적어요").toEqual([]);
  });
});
