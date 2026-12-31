/** 추적자 · 드롭의 글(W8-②-가 · 시안 World-Cards "[추적자]" · D11 10장 · D11-W8-2). 플레이 중에 뜨는 글은 명사로 끝나는 개조식(D11-W8-1b 15장) */
import { withJosa } from "@/lib/text/josa";

const num = (n: number) => n.toLocaleString("ko-KR");
export const HT = {
  /** GM에게 보이는 "진행 중"의 이름 */
  run: (n: string) => `추적자 · ${n}`,
  head: (n: string) => `[추적자] ${n}`,
  text: (n: string) => `[추적자] ${n} — 도주 판정`,
  come: (n: string) => `[추적자] ${n} — 등장`,
  card: {
    live: "도주 판정", over: { flee: "도주 성공", lose: "도주 실패" } as const, void: "중단",
    bad: { dmg: "실패 시 피해", ail: "실패 시 상태이상", drag: "실패 시 다른 장소로 끌려감" } as const,
    how: (stat: string, die: string, dc: number | null) => `${stat ? `${stat} + ` : ""}${die}${dc === null ? "" : ` ≥ ${num(dc)}`}`,
    inN: (a: number, b: number) => `판정 완료 ${num(a)}/${num(b)}`,
    st: { think: "판정 전", ok: "도주 성공", fail: "도주 실패", gone: "이탈" } as const,
    roll: (n: string) => `도주 판정 · ${n}`,
    party: "도주할 사람",
    res: "판정 결과",
  },
  line: {
    hurt: (n: string, what: string) => `${n} — ${what}`,
    auto: (who: string) => `${who} — 시간 내 미판정, 자동 판정`,
    drop: (who: string, what: string) => `${who} — ${what} 획득`,
    kept: (who: string, what: string) => `${who} — 가방 가득 참, ${what} 받을 것에 보관`,
    item: (n: string, c: number) => `${n} ×${num(c)}`,
    coin: (n: number, coin: string) => `${num(n)}${coin}`,
  },
  /* GM에게만 */
  gm: {
    rolled: (r: number, n: string, pct: number, chased: boolean) => `추적자 굴림 ${num(r)} → ${n} (${num(pct)}%${chased ? " · 따라붙음" : ""})`,
    chase: (n: string, c: number, unit: "turn" | "move") => `${withJosa(n, "이/가")} 이 방에 따라붙음 — ${unit === "turn" ? `${num(c)}턴` : `장소 이동 ${num(c)}번`} 동안`,
    lost: (n: string) => `${n} — 따라붙음 끝`,
    noFoe: (n: string) => `"${n}"의 싸울 적 없음 — 도주 판정으로 진행`,
    noAil: "걸 상태이상 없음 — 도주 실패 효과 건너뜀",
    noPlace: "끌려갈 장소 없음 — 도주 실패 효과 건너뜀",
    more: "추적자는 다른 적과 함께 못 나옴 — 추적자만 등장",
  },
  /* GM 도구 */
  stop: {
    menu: "추적자", sub: "이 세계의 추적자 잠깐 멈추기 · 이 방의 상태",
    title: "추적자", close: "추적자 창 닫기",
    on: ["추적자 잠깐 멈추기", "켜면 이 세계의 모든 방에서 추적자가 저절로 나타나지 않아요. [전투] 블록으로 부르는 추적자는 그대로 나와요."],
    here: "이 방에서 나타날 수 있는 추적자", none: "이 방에서는 나타날 추적자가 없어요.",
    row: (n: string, pct: number) => `${n} · ${num(pct)}%`,
    chase: (n: string, c: number, unit: "turn" | "move") => `따라붙은 추적자: ${n} · ${unit === "turn" ? `${num(c)}턴` : `장소 이동 ${num(c)}번`} 남음`,
    rest: "방금 끝나서 다음 굴림은 한 번 쉬어요.",
    off: "전투 시스템을 꺼 둬서 추적자가 안 나와요.",
    when: { enter: "들어올 때", pturn: "턴마다" } as const,
    done: { on: "추적자 멈춤", off: "추적자 다시 등장" } as const,
  },
} as const;
