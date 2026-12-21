import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * 화면이 글을 HTML로 "그대로 꽂는" 길이 없어요(V1 보안 점검 1차 · 27 문서 3장 ② · 확정 2026-12-15).
 *
 * 보안 머리말(CSP)의 스크립트 칸에는 'unsafe-inline'이 남아 있어요(lib/security/headers.ts — nonce를 쓰면 모든 화면을 요청마다
 * 서버에서 그려 서버 호출 한도를 많이 써서). 그래서 **글 · 댓글 · 이름 같은 바깥 값이 HTML로 해석되는 자리**가 하나라도 생기면
 * 그 안의 스크립트를 CSP가 막아 주지 못해요. 지금은 그런 자리가 0곳이에요(React가 글자로만 그려요) — 이 시험이 0곳으로 지켜요.
 *
 * - 새로 쓰면 떨어지는 것: dangerouslySetInnerHTML · innerHTML / outerHTML에 넣기 · insertAdjacentHTML · document.write ·
 *   틀의 srcdoc · createContextualFragment · setHTMLUnsafe · eval · new Function.
 * - 허락한 줄(아래 ALLOWED)은 **고정 글자만** 넣는 두 줄이에요(화면 효과의 빈 그림 칸 만들기 · 비우기). 줄이 바뀌면 다시 봐요.
 * - 꼭 필요해지면: 바깥 값이 섞이지 않는지 보고 ALLOWED에 그 줄을 더하되, CSP의 'unsafe-inline'을 같이 다시 봐요(27 문서 3장 ②).
 */

const ROOTS = ["app", "components", "features", "lib", "public"];
const EXT = /\.(ts|tsx|js|mjs|cjs|html)$/;

/** HTML · 코드를 글자에서 바로 만드는 길 */
const SINKS: { name: string; re: RegExp }[] = [
  { name: "dangerouslySetInnerHTML", re: /dangerouslySetInnerHTML/ },
  { name: "innerHTML에 넣기", re: /\.innerHTML\s*[+]?=(?!=)/ },
  { name: "outerHTML에 넣기", re: /\.outerHTML\s*[+]?=(?!=)/ },
  { name: "insertAdjacentHTML", re: /insertAdjacentHTML\s*\(/ },
  { name: "document.write", re: /document\.write(ln)?\s*\(/ },
  { name: "틀의 srcdoc", re: /srcdoc/i },
  { name: "createContextualFragment", re: /createContextualFragment\s*\(/ },
  { name: "setHTMLUnsafe", re: /setHTMLUnsafe\s*\(/ },
  { name: "eval", re: /(^|[^.\w])eval\s*\(/ },
  { name: "new Function", re: /new\s+Function\s*\(/ },
];

/** 허락한 줄 — 파일 + 줄(앞뒤 빈칸 뺌). 둘 다 고정 글자만 넣어요(바깥 값 0) */
const ALLOWED = new Set([
  `components/effects/ScreenFx.tsx :: box.innerHTML = '<svg aria-hidden="true"></svg>';`,
  `components/effects/ScreenFx.tsx :: if (box) box.innerHTML = "";`,
]);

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

function scan(): { found: string[]; allowedSeen: Set<string> } {
  const found: string[] = [];
  const allowedSeen = new Set<string>();
  for (const root of ROOTS) {
    for (const file of walk(root)) {
      const lines = readFileSync(file, "utf8").split("\n");
      lines.forEach((raw, i) => {
        const line = raw.trim();
        for (const s of SINKS) {
          if (!s.re.test(line)) continue;
          const key = `${file} :: ${line}`;
          if (ALLOWED.has(key)) allowedSeen.add(key);
          else found.push(`${file}:${i + 1} — ${s.name}: ${line.slice(0, 120)}`);
        }
      });
    }
  }
  return { found, allowedSeen };
}

describe("글을 HTML로 그대로 꽂는 길이 없어요(CSP의 'unsafe-inline'을 남긴 조건)", () => {
  const { found, allowedSeen } = scan();

  it("화면 코드 · 정적 파일에 새로 생긴 자리 0곳", () => {
    expect(found, "바깥 값이 HTML로 해석될 수 있는 자리 — 글자로 그리거나(React) · 27 문서 3장 ②를 다시 봐요").toEqual([]);
  });

  it("허락한 두 줄은 그대로 있어요(없어졌으면 허락 목록에서도 빼요)", () => {
    expect([...allowedSeen].sort()).toEqual([...ALLOWED].sort());
  });

  it("찾는 틀이 실제로 걸러 내요(바깥 값이 섞인 줄 · 템플릿 글자)", () => {
    const hit = (line: string) => SINKS.some((s) => s.re.test(line));
    for (const bad of ["el.innerHTML = post.body;", "el.innerHTML += `<b>${name}</b>`;", '<div dangerouslySetInnerHTML={{ __html: html }} />', 'box.insertAdjacentHTML("beforeend", x)', "document.write(x)", '<iframe srcDoc={x} />', "eval(code)", "new Function(code)()"])
      expect(hit(bad), bad).toBe(true);
    for (const fine of ["const same = a.innerHTML === b;", "retrieval(x)", "// 본문은 글자로만 그려요"]) expect(hit(fine), fine).toBe(false);
  });
});
