/** 상태이상 · 부활 · 저절로 회복의 글(W8-①-나 · 시안 World-Cards "몸 상태" · World-Set · World-Tool · D11-W8-1b). 조사는 lib/text/josa.ts 하나로만 */
import { withJosa } from "@/lib/text/josa";
import type { AilDef } from "./ailments";

const num = (n: number) => n.toLocaleString("ko-KR");
export const AT = {
  /* 바뀐 것 한 조각("가온 출혈에 걸렸어요") · 대화방 줄 */
  change: (n: string, how: "add" | "up" | "time" | "resist" | "cure", lv: number): string =>
    how === "add" ? `${n}에 걸렸어요`
    : how === "up" ? `${withJosa(n, "이/가")} 심해졌어요 (${num(lv)}겹)`
    : how === "time" ? `${withJosa(n, "이/가")} 길어졌어요`
    : how === "resist" ? `${withJosa(n, "을/를")} 저항했어요`
    : `${withJosa(n, "이/가")} 풀렸어요`,
  tick: (n: string, what: string): string => `${n} · ${what}`,
  over: (list: readonly string[]): string => `${withJosa(list.join(" · "), "이/가")} 풀렸어요`,
  line: (who: string, text: string): string => `${who} — ${text}`,
  revived: (hp: number): string => `부활했어요 (체력 ${num(hp)})`,
  sleep: (list: readonly string[]): string => `잠을 자고 회복했어요 — ${list.join(" · ")}`,

  /* 상태 칸 */
  title: "상태이상",
  mark: (list: readonly { m: string; n: string; lv: number }[]): string => list.map((a) => AT.short(a.n, a.lv)).join(" · "),
  lv: (n: number): string => `${num(n)}겹`,
  how: (d: Pick<AilDef, "tick" | "tickN">): string => (d.tick === "turn" ? "턴마다" : `${num(d.tickN)}분마다`),
  until: (left: number | null, time: string | null): string => (left !== null ? `${num(left)}턴 남음` : time !== null ? time : "풀 때까지"),
  cure: (list: readonly string[]): string => `푸는 법: ${list.join(" · ")}`,
  short: (n: string, lv: number): string => (lv > 1 ? `${n} ${num(lv)}겹` : n),

  /* 부활 */
  revive: {
    self: (hp: number): string => `부활하기 · 체력 ${num(hp)}`,
    gm: (hp: number): string => `부활시키기 · 체력 ${num(hp)}`,
    askSelf: (n: string): string => `${withJosa(n, "을/를")} 부활시킬까요?`,
    whom: "누구를 부활시킬까요",
    askNote: (hp: number): string => `체력 ${withJosa(num(hp), "으로/로")} 이 방에 돌아와요. 물건 · 유대 · 펫은 그대로예요.`,
    go: "부활하기", stop: "그만두기",
    line: (n: string, hp: number): string => `${withJosa(n, "이/가")} 부활했어요. (체력 ${num(hp)})`,
    fail: "부활하지 못했어요",
    away: "이 캐릭터가 든 방에서 부활할 수 있어요.",
    newChar: "새 캐릭터 만들기",
    note: { off: "이 세계는 부활이 없어요.", gm: "부활은 GM이 시켜 줄 수 있어요.", self: "여기서 부활할 수 있어요." } as const,
    busy: "전투가 끝난 뒤에 눌러 주세요",
  },
  /* 세계 설정 › 캐릭터 규칙 */
  set: {
    head: "사망 · 부활", hpOff: "체력을 끈 세계라 사망이 없어요.", button: "부활 버튼", of: { off: "끔", gm: "GM만", self: "본인도" } as const,
    note: { off: "사망하면 되살릴 수 없어요. 부활 아이템과 스킬도 안 돼요.", gm: "GM이 상태 칸에서 부활시켜요. 부활 아이템과 스킬도 돼요.", self: "본인이 상태 칸에서 부활해요. 부활 아이템과 스킬도 돼요." } as const,
    hp: "부활하면 체력", newChar: "사망 후 새 캐릭터",
    newNote: { on: "사망한 캐릭터는 한 사람당 캐릭터 수에 안 세요", off: "사망한 캐릭터도 한 사람당 캐릭터 수에 세요" } as const,
    regen: "저절로 회복", regenOf: { off: "끔", on: "잠자기마다" } as const, regenN: "잠잘 때마다",
  },
} as const;
