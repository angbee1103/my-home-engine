/** 대련의 글(W8-③-나 · 시안 World-Battle "대련 신청" · World-Set "대련" · D11-W8-3 1-3). 플레이 중의 글은 명사로 끝나게 · 세계 설정의 글은 "~해요"로 */
import { withJosa } from "@/lib/text/josa";
import type { SparBet } from "./spars";

const NOTHING = "없음";
const num = (n: number) => n.toLocaleString("ko-KR");
/** 걸린 것 하나 — "붕대 ×2 · 10코인"(돈의 이름은 세계의 것) */
export const betText = (b: SparBet, coin: string): string => [...(b.i ? [b.i.c > 1 ? `${b.i.n} ×${num(b.i.c)}` : b.i.n] : []), ...(b.coin ? [`${num(b.coin)}${coin}`] : [])].join(" · ") || NOTHING;
/** "3턴 · 준 피해가 많은 쪽 승리" */
const turns = (max: number) => (max ? `${num(max)}턴 · 준 피해가 많은 쪽 승리` : "턴 없음 · 한쪽이 쓰러질 때까지");
const how = (real: boolean) => (real ? "실제 상태" : "가상 체력");

export const SPT = {
  run: "대련",
  /* 신청 카드 */
  text: (a: string, b: string) => `[대련 신청] ${a} → ${b}`,
  st: { wait: "수락 대기", on: "대련 중", no: "거절", cancel: "신청 취소", end: "종료", void: "중단" } as const,
  hp: "체력", hpOf: (real: boolean) => (real ? "실제 상태" : "가상 체력 (100에서 시작)"),
  turn: "턴", turnOf: turns,
  bets: (who: string) => `${withJosa(who, "이/가")} 건 것`,
  notYet: "수락할 때 선택",
  open: "대련 카드 · 진행 · 결과 · 걸린 것은 이 방 모두에게 공개.",
  yes: "수락", no: "거절", drop: "신청 취소",
  won: (n: string) => (n ? `${n} 승리` : "무승부"),
  /* 진행 */
  begin: (a: string, b: string, real: boolean, max: number) => `${withJosa(b, "이/가")} 대련 수락 — ${a} vs ${b} (${how(real)} · ${max ? `${num(max)}턴` : "턴 없음"})`,
  head: (r: number, max: number) => `[대련] ${max ? `${num(r)} / ${num(max)}턴` : `${num(r)}턴`}`,
  title: (r: number, max: number, a: string, b: string) => `[대련] ${a} vs ${b} · ${max ? `${num(r)} / ${num(max)}턴` : `${num(r)}턴`}`,
  sub: (real: boolean, max: number) => `${how(real)} · ${turns(max)}`,
  dealt: (n: number) => `준 피해 ${num(n)}`,
  bet: (who: string, t: string) => `${who} — ${t}`,
  staked: "걸린 것", nothing: NOTHING, people: "대련하는 두 사람",
  prev: (r: number) => (r > 1 ? "지난 턴" : "대련 시작"),
  pause: "대련 일시정지", resume: "대련 재개",
  res: (r: number) => `${num(r)}턴 결과`,
  pauseOn: (r: number, left: string) => `[대련 일시정지] ${num(r)}턴 · ${left}`,
  pauseOff: "[대련 재개] 제출한 행동은 그대로 유지.",
  line: {
    hit: (who: string, to: string, calc: string, v: number, def: string, dmg: number, hp: number, full: boolean) =>
      `${who} → ${to} — ${full ? `공격 ${calc} = ${num(v)} − 방어 ${def} · ` : ""}${dmg ? `피해 ${num(dmg)} · 체력 ${num(hp)}` : "방어 성공"}`,
    gun: (who: string, to: string, gun: string, what: string, v: string, def: string, dmg: number, hp: number, full: boolean, more: string) =>
      `${who} → ${to} · ${gun} ${what} — ${full ? `${v} − 방어 ${def} · ` : ""}${dmg ? `피해 ${num(dmg)} · 체력 ${num(hp)}` : "방어 성공"}${more}`,
    shot: "사격", strike: "타격",
    left: (n: string, c: number) => ` · ${n} ${num(c)}발 남음`,
    yield: (who: string) => `${who} — 항복`,
    fell: (who: string) => `${who} — 쓰러짐`,
    faint: (who: string) => `${who} — 기절 (체력 1)`,
    none: "둘 다 미제출 — 대련 종료",
    end: (why: string, win: string) => `[대련 끝] ${why} → ${win ? `${win} 승리` : "무승부"}`,
    why: { yield: (n: string) => `${n} 항복`, fell: (n: string) => `${n} 쓰러짐`, both: "둘 다 쓰러짐", bothYield: "둘 다 항복", turns: (a: string, x: number, b: string, y: number) => `준 피해 ${a} ${num(x)} · ${b} ${num(y)}`, none: "둘 다 미제출" },
    take: (n: string, t: string) => `${n} — 걸린 것 획득: ${t}`,
    kept: (n: string, t: string) => `${n} — 가방이 가득 차 〈받을 것〉에 보관: ${t}`,
    back: "걸린 것은 각자에게 반환",
    bond: (a: string, b: string, n: string, by: number, to: number) => `${a} · ${b} — ${n} +${num(by)} (${num(to)})`,
  },
  /* 행동 줄 */
  act: {
    label: (n: string) => `대련 행동 · ${n}`,
    yield: "항복", yieldSay: "항복하면 이번 턴 결과에서 종료 — 상대 승리. 상대가 낸 행동도 나가지 않음.",
    foe: (n: string) => `상대 ${n}`,
    noItem: "가상 체력 대련 — 아이템 사용 불가",
    itemNote: "아이템 사용 시 이번 턴 공격 불가. 나에게만 사용.",
    skillNote: "횟수와 비용은 대련이 끝나도 되돌아오지 않음. 체력을 쓰는 스킬은 가상 체력에서 차감.",
    ammoNote: "쏜 탄환은 대련이 끝나도 되돌아오지 않음.",
  },
  /* 신청 창 · 받는 창 */
  menu: "대련 신청", menuSub: "이 방의 다른 사람 캐릭터와 1:1 대련",
  askTitle: (n: string) => `대련 신청 · ${n}`,
  takeTitle: (n: string) => `대련 수락 · ${n}`,
  who: "상대", none: "이 방에 대련할 다른 사람의 캐릭터 없음",
  virt: "가상 체력", real: "실제 상태",
  hpNote: { virt: "둘 다 100에서 시작. 진짜 체력 · 오염도 · 상태이상은 그대로 — 쏜 탄환과 스킬의 비용 · 횟수만 실제로 줄어듦. 아이템 사용 불가.", faint: "지금 체력으로 시작하고 끝나도 다친 채로. 쓰러지면 기절 (체력 1).", rule: "지금 체력으로 시작하고 끝나도 다친 채로. 쓰러지면 실제로 사망하거나 변이." } as const,
  realOff: "실제 상태 대련을 막은 세계",
  noTurn: "턴 없음", hasTurn: "턴 있음", turnN: "턴 수", turnUnit: "턴",
  item: "걸 아이템", noItem: "걸지 않음", itemC: "개수", itemUnit: "개", coin: (n: string) => `걸 ${n}`, have: (n: number) => `보유 ${num(n)}`,
  dareOff: "걸기를 막은 세계",
  dareNote: "걸면 대련이 끝날 때까지 잠김. 이긴 쪽이 모두 획득하고, 무승부면 각자에게 반환.",
  takeNote: "걸지 않아도 수락 가능. 걸면 끝날 때까지 잠김.",
  memo: "설명 (선택)", memoPh: "예: 지는 쪽이 설거지",
  cost: (day: number, act: string, n: number) => [...(day ? [`하루 ${num(day)}번까지`] : []), ...(act ? [`시작할 때 두 사람 모두 행동 횟수(${act}) ${num(n)} 사용`] : [])].join(" · "),
  go: "신청 보내기", accept: "수락하고 시작", stop: "그만두기",
  sent: (n: string) => `${n}에게 대련 신청`, fail: "대련을 신청하지 못함", late: "밀린 진행을 먼저 정리함 — 다시 선택", took: "대련 시작", said: "대련 거절", dropped: "대련 신청 취소",
  /* 가방 */
  bagCoin: (t: string) => `대련에 건 돈 ${t} — 끝날 때까지 잠김`,

  set: {
    off: "지금은 이 시스템을 꺼 뒀어요. 시스템 켜기에서 켜면 쓰여요.",
    battleOff: "전투를 꺼 두면 대련도 할 수 없어요.",
    real: ["실제 상태로 하기", "끝나도 다친 채로 남아요. 끄면 가상 체력으로만 해요"],
    dare: ["걸기", "아이템이나 돈을 걸고 대련할 수 있어요"],
    down: "실제 상태로 하다 쓰러지면", downOf: { faint: "기절하고 끝 (체력 1)", rule: "사망 · 변이 규칙대로" } as const,
    day: "하루 횟수", dayUnit: "번", dayNote: "0이면 무제한이에요. 하루는 행동 횟수를 채우는 기준(실제 하루 · 세계 일차)을 따라요.",
    act: "행동 횟수 소모", actNone: "안 함", actN: "쓰는 횟수", actUnit: "번", actNote: "수락해서 시작하는 순간 두 사람 모두에게서 줄어요. 거절하거나 취소하면 안 줄어요.", actOff: "고른 행동 횟수의 시스템이 꺼져 있어서 지금은 안 줄어요.",
    bond: "유대", bondUnit: "", bondNote: "0이면 안 올라요. 이기거나 지거나 비겨서 끝난 대련에만 올라요.", bondOff: "유대 시스템이 꺼져 있어서 지금은 안 올라요.",
    say: (real: boolean, dare: boolean, day: number, bond: number) => `${real ? "실제 상태 됨" : "가상 체력만"} · 걸기 ${dare ? "됨" : "안 됨"} · ${day ? `하루 ${day}번` : "횟수 무제한"}${bond ? ` · 유대 +${bond}` : ""}`,
  },
} as const;
