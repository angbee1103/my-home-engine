/**
 * 스킬을 쓸 때 대화방에 나오는 글(W7-⑤ · 확정 2026-12-24) — 위에서부터 있는 것만:
 *   ① 세계의 스킬 출력 대사(GM이 세계 설정에서 · 비우면 처음 글) ② "대사"(스킬 주인) ③ 설명(스킬 주인) ④ 바뀐 것(시스템)
 *
 * 세계의 대사에는 `(닉네임)` · `(스킬)`을 넣어요 — 쓴 캐릭터와 스킬 이름으로 바뀌고, 바로 뒤의 조사는 받침에 맞춰요.
 * "(닉네임) 이 (스킬)로"처럼 한 칸 띄어 적어도 조사로 봐서 붙여 줘요. 화면(미리 보기)과 서버가 같은 함수를 써요.
 */
import { josa, withJosa, type JosaPair } from "@/lib/text/josa";

export const SAY_WHO = "(닉네임)";
export const SAY_SKILL = "(스킬)";
/** 조사로 볼 글자(긴 것부터) → 짝 */
const PAIRS: readonly (readonly [string, JosaPair])[] = [
  ["이라고", "이라고/라고"], ["라고", "이라고/라고"], ["이에요", "이에요/예요"], ["예요", "이에요/예요"], ["으로", "으로/로"], ["이랑", "이랑/랑"], ["이나", "이나/나"],
  ["로", "으로/로"], ["랑", "이랑/랑"], ["나", "이나/나"], ["을", "을/를"], ["를", "을/를"], ["이", "이/가"], ["가", "이/가"], ["은", "은/는"], ["는", "은/는"], ["과", "와/과"], ["와", "와/과"],
];
/** 조사 뒤에 다른 글자가 이어지면 조사가 아니에요("(닉네임) 이름은") — "으로써 · 로서 · 이라는"처럼 이어지는 것은 아래에서 */
const END = /^(?:$|[^\p{L}\p{N}])/u;
const TAIL = /^(?:$|[^\p{L}\p{N}]|서|써|만|도|는|부터|까지)/u;
const RA = /^(이?라)(는|며|면|서|도)/u;

function after(name: string, rest: string): { put: string; skip: number } {
  for (const gap of [0, 1]) {
    if (gap && rest[0] !== " ") break;
    const r = rest.slice(gap);
    const ra = RA.exec(r);
    if (ra) return { put: josa(name, "이라고/라고").slice(0, -1), skip: gap + ra[1]!.length };
    const hit = PAIRS.find(([w, p]) => r.startsWith(w) && (p === "으로/로" ? TAIL : END).test(r.slice(w.length)));
    if (hit) return { put: josa(name, hit[1]), skip: gap + hit[0].length };
  }
  return { put: "", skip: 0 };
}
/** 세계의 대사 + 이름들 → 첫 줄. 비어 있으면 처음 글(`○○이 스킬 "…"을 썼어요`) */
export function skillHead(tpl: string, who: string, skill: string): string {
  if (!tpl.trim()) return `${withJosa(who, "이/가")} 스킬 "${skill}"${josa(skill, "을/를")} 썼어요`;
  let out = "";
  let rest = tpl;
  while (rest) {
    const at = [SAY_WHO, SAY_SKILL].map((t) => [rest.indexOf(t), t] as const).filter(([i]) => i >= 0).sort((a, b) => a[0] - b[0])[0];
    if (!at) break;
    const name = at[1] === SAY_WHO ? who : skill;
    out += rest.slice(0, at[0]) + name;
    rest = rest.slice(at[0] + at[1].length);
    const j = after(name, rest);
    out += j.put;
    rest = rest.slice(j.skip);
  }
  return (out + rest).trim();
}
const OPEN = "\"'“‘「『";
const CLOSE = "\"'”’」』";
/** 대사는 따옴표로 감싸요(주인이 이미 감싸 적었으면 그 따옴표는 떼고 한 번만) */
export function quoteSay(say: string): string {
  const s = say.trim();
  if (!s) return "";
  const own = s.length > 1 && OPEN.indexOf(s[0]!) >= 0 && OPEN.indexOf(s[0]!) === CLOSE.indexOf(s[s.length - 1]!) && !s.slice(1, -1).includes(s[0]!);
  return `"${own ? s.slice(1, -1).trim() : s}"`;
}
/** 줄의 글(찾기 · 옛 화면 · 백업) — 카드와 같은 차례로 한 줄씩 */
export const skillText = (c: { head: string; say: string; desc: string; fx: readonly string[] }): string => [c.head, quoteSay(c.say), c.desc.trim(), ...c.fx].filter(Boolean).join("\n");
