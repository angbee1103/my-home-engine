import { describe, expect, it } from "vitest";
import { readFlow } from "@/lib/world/flowCards";
import { RULES_0, checkRule, readRules } from "@/lib/world/rules";
import { SKILL } from "@/lib/world/limits";
import { quoteSay, skillHead, skillText } from "@/lib/world/skillSay";
import { readSkill } from "@/lib/world/skills";

/** 스킬을 쓸 때 나오는 글(확정 2026-12-24) — 세계의 대사에 이름 넣기 · 조사 · 따옴표 · 차례 */
describe("세계의 스킬 출력 대사", () => {
  it("이름을 넣고 바로 뒤의 조사를 받침에 맞춰요 — 한 칸 띄어 적어도", () => {
    expect(skillHead("(닉네임) 이 (스킬)로 세상을 엽니다.", "왹져", "왹왹")).toBe("왹져가 왹왹으로 세상을 엽니다.");
    for (const [tpl, who, sk, want] of [
      ["(닉네임)가 (스킬)을 썼다", "하늘", "불", "하늘이 불을 썼다"],
      ["(닉네임)은(스킬)으로!", "나비", "칼", "나비는칼로!"],
      ["(닉네임)이 외친다, (스킬)!", "봄", "바람", "봄이 외친다, 바람!"],
      ["(스킬)이라는 이름의 (닉네임)과 함께", "나비", "비", "비라는 이름의 나비와 함께"],
      ["(스킬)라는 힘", "x", "봄", "봄이라는 힘"],
      ["(스킬)로써 (닉네임)도", "봄", "검", "검으로써 봄도"],
    ] as const) expect(skillHead(tpl, who, sk), tpl).toBe(want);
  });
  it("조사가 아닌 글자는 안 건드려요 · 이름 안에 자리 글자가 있어도 한 번만 바꿔요 · 없는 자리는 그대로", () => {
    expect(skillHead("(닉네임) 이름은 (스킬) 가방", "나비", "검")).toBe("나비 이름은 검 가방");
    expect(skillHead("(닉네임)의 (스킬)", "(스킬)", "검")).toBe("(스킬)의 검");
    expect(skillHead("눈이 내린다. (이름)", "나비", "검")).toBe("눈이 내린다. (이름)");
  });
  it("비우면 처음 글", () => {
    for (const t of ["", "  "]) expect(skillHead(t, "나비", "봄")).toBe('나비가 스킬 "봄"을 썼어요');
  });
  it("세계 규칙의 칸 — 한 줄 · 글자 수의 끝 · 없으면 빈 글", () => {
    expect(RULES_0.skillSay).toBe("");
    expect(checkRule("skillSay", "  (닉네임)\n(스킬) ")).toEqual({ value: "(닉네임) (스킬)" });
    expect([checkRule("skillSay", "가".repeat(SKILL.head + 1)), checkRule("skillSay", 3), checkRule("skillSay", "")]).toEqual([null, null, { value: "" }]);
    expect(readRules({ skillSay: "가".repeat(999) }).skillSay).toBe("");
  });
});
describe("대사 · 설명", () => {
  it("대사에는 따옴표를 한 번만 붙여요", () => {
    expect(["신나는 시간", '"신나는 시간"', "“신나는 시간”", "「신나는」 시간", '"하나" 그리고 "둘"', " "].map(quoteSay)).toEqual(['"신나는 시간"', '"신나는 시간"', '"신나는 시간"', '"「신나는」 시간"', '""하나" 그리고 "둘""', ""]);
  });
  it("있는 것만 차례대로 한 줄씩", () => {
    const c = { head: "머리", say: "대사", desc: "설명", fx: ["체력 +7 (98 / 100)"] };
    expect(skillText(c)).toBe('머리\n"대사"\n설명\n체력 +7 (98 / 100)');
    expect(skillText({ ...c, say: "", desc: " " })).toBe("머리\n체력 +7 (98 / 100)");
  });
  it("저장된 스킬 · 옛 카드를 읽어요(글 칸이 없으면 빈 글)", () => {
    expect(readSkill("s", "검", { eff: [] }, "a")).toMatchObject({ say: "", desc: "" });
    expect(readSkill("s", "검", { eff: [], say: 3, desc: "가".repeat(SKILL.desc + 1) }, "a")).toMatchObject({ say: "", desc: "" });
    expect(readFlow("skill", { v: 1, t: "skill", who: { id: "a", n: "나비" }, name: "검", pic: null })).toEqual({ v: 1, t: "skill", who: { id: "a", n: "나비" }, name: "검", pic: null, head: "", say: "", desc: "", fx: [] });
  });
});
