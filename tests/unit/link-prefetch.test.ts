import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * 홈의 링크는 미리 받지 않아요(B16 · D10-B16 — Vercel 요청 수의 절반이 링크 미리 받기였어요).
 * `next/link`를 바로 쓰는 파일이 생기면 떨어져요 — components/common/Link.tsx(처음 값 prefetch={false})를 써요.
 */
const ROOT = join(import.meta.dirname, "..", "..");
function* files(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.(tsx?|mjs)$/.test(name)) yield p;
  }
}

describe("링크 미리 받기 끄기", () => {
  it("next/link는 components/common/Link.tsx 한 곳에서만 불러요", () => {
    const direct: string[] = [];
    for (const dir of ["app", "components", "features", "lib"]) {
      for (const f of files(join(ROOT, dir))) {
        if (f.endsWith(join("components", "common", "Link.tsx"))) continue;
        if (/from\s+["']next\/link["']/.test(readFileSync(f, "utf8"))) direct.push(f.slice(ROOT.length + 1));
      }
    }
    expect(direct).toEqual([]);
  });

  it("공통 링크의 처음 값은 미리 받지 않음이에요", () => {
    const src = readFileSync(join(ROOT, "components/common/Link.tsx"), "utf8");
    expect(src).toMatch(/prefetch\s*=\s*false/);
  });
});
