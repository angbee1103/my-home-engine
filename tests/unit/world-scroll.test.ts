/** 세계 화면의 스크롤 막대(확정 2027-01-02 · 28 문서 8-15) — 내려가는 칸은 모두 features/world/scroll.module.css 하나를 가리켜요. 새 화면이 빠뜨리면 여기서 걸려요 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(process.cwd(), "features/world");
const css = (readdirSync(ROOT, { recursive: true }) as string[]).filter((f) => f.endsWith(".module.css") && !f.endsWith("scroll.module.css"));
/** `composes`를 못 쓰는 선택자 — 화면(tsx)에서 className으로 붙이거나, 제 모양이 따로 있는 것 */
const BY_HAND: Record<string, string> = {
  "world.module.css|.pickName > ul": "PickName.tsx",
  "play/play.module.css|.hold > p": "play/Talk.tsx",
  "play/lines.module.css|.escroll": "옆으로 미는 줄 — 처음부터 숨김이고 끝 흐림이 따로 있음",
};

const miss: string[] = [];
for (const f of css) {
  const t = readFileSync(join(ROOT, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of t.matchAll(/overflow(-[xy])?: (auto|scroll)/g)) {
    const s = t.lastIndexOf("{", m.index);
    const sel = t.slice(Math.max(t.lastIndexOf("}", s), t.lastIndexOf("{", s - 1)) + 1, s).trim();
    const on = (c: string) => new RegExp(`(^|\\n)\\.${c} \\{\\s*composes: (thin|thinIn|none) from "[./]+scroll\\.module\\.css"`).test(t);
    const names = sel.split(",").map((x) => x.trim());
    const ok = names.every((n) => BY_HAND[`${f}|${n}`] ?? on(/^\.([\w-]+)(\[[^\]]+\])*$/.exec(n)?.[1] ?? "-"));
    if (!ok) miss.push(`${f} › ${sel}`);
  }
}

describe("세계 화면의 스크롤 막대", () => {
  it("내려가는 칸은 모두 한 곳의 모양을 써요", () => expect(miss).toEqual([]));
  it("막대 모양은 scroll.module.css에만 있어요", () =>
    expect(css.filter((f) => /scrollbar-(width|color|gutter)|::-webkit-scrollbar/.test(readFileSync(join(ROOT, f), "utf8")))).toEqual(["play/lines.module.css"]));
  it("손으로 붙이는 두 곳", () => {
    for (const f of ["PickName.tsx", "play/Talk.tsx"]) expect(readFileSync(join(ROOT, f), "utf8")).toContain("scroll.thinIn");
  });
});
