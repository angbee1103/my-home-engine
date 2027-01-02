/**
 * 전투 · 회복 · 사망의 글(W8-① · 시안 World-Battle · World-Set · D11 8-1 · D11-W8-1). 조사는 lib/text/josa.ts 하나로만.
 * 시안의 "쓰러짐"은 〈사망〉이에요(전투 중에도 체력 0 = 사망 — D11 8-1).
 */
import { withJosa } from "@/lib/text/josa";
import type { Amt } from "./engine/types";
import { BAR } from "./limits";

const num = (n: number) => n.toLocaleString("ko-KR");
/** "10 + 1D30" */
export const dmgText = (a: Amt): string => [...(a.m ? (a.add ? [num(a.add)] : []) : [num(a.n + a.add)]), ...(a.m ? [`${a.n}D${a.m}`] : [])].join(" + ");
export const dmgMax = (a: Amt): number => (a.m ? a.n * a.m : a.n) + a.add;
export const dmgMin = (a: Amt): number => a.n + a.add;
/** "10 + 1D30 (11 ~ 40)" */
export const dmgRange = (a: Amt): string => (dmgMin(a) === dmgMax(a) ? dmgText(a) : `${dmgText(a)} (${num(dmgMin(a))} ~ ${num(dmgMax(a))})`);
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export const FT = {
  head: (r: number) => `[전투] 라운드 ${num(r)}`,
  /** 줄의 글(알림 · 카드를 못 그리는 화면) */
  text: (r: number, foes: string) => `[전투] 라운드 ${num(r)} — ${foes}`,
  foes: (list: { n: string; c: number }[]) => list.map((x) => (x.c > 1 ? `${x.n} ×${num(x.c)}` : x.n)).join(" · "),
  numbered: (n: string, i: number) => `${n} ${i}`,

  /* 결과 줄 — full = 계산까지 */
  line: {
    say: (t: string) => t,
    hit: (who: string, foe: string, calc: string, dmg: number, hp: number, max: number, full: boolean) => `${who} → ${foe} — ${full ? `${calc} = ` : ""}피해 ${num(dmg)} · 체력 ${num(hp)} / ${num(max)}`,
    crit: "크리티컬!",
    weak: (m: number) => `약점 ×${m}`,
    shot: (who: string, foe: string, gun: string, how: string, dmg: number, hp: number, max: number, ammo: string, left: number) =>
      `${who} → ${foe} · ${gun} 사격 — ${how} · 피해 ${num(dmg)} · 체력 ${num(hp)} / ${num(max)} · ${ammo} ${num(left)}발 남음`,
    best: "급소 명중! 최대 피해",
    miss: (who: string, foe: string, gun: string, ammo: string, left: number) => `${who} → ${foe} · ${gun} 사격 — 빗나감 · ${ammo} ${num(left)}발 남음`,
    strike: (who: string, foe: string, gun: string, calc: string, dmg: number, hp: number, max: number, full: boolean) => `${who} → ${foe} · ${gun} 타격 — ${full ? `${calc} = ` : ""}피해 ${num(dmg)} · 체력 ${num(hp)} / ${num(max)}`,
    foeDead: (foe: string, say: string) => `${foe} — ${say || "사망"}`,
    foeHit: (foe: string, who: string, atk: number, def: string, dmg: number, hp: number, more: string, full: boolean) =>
      `${foe} → ${who} — ${full ? `공격 ${num(atk)} − 방어 ${def} · ` : ""}${dmg ? `피해 ${num(dmg)}${more ? ` · ${more}` : ""} · 체력 ${num(hp)}` : "방어 성공"}`,
    noDef: "0 (미제출)",
    foeDo: (foe: string, what: string) => `${foe} — ${what}`,
    foeHeal: (n: number, hp: number, max: number) => `체력 +${num(n)} (${num(hp)} / ${num(max)})`,
    dodge: (foe: string, who: string) => `${foe} → ${who} — 회피 성공`,
    cutBy: (p: number) => (p > 0 ? `받는 피해 −${num(p)}%` : `받는 피해 +${num(-p)}%`),
    cover: (who: string, to: string) => `${withJosa(who, "이/가")} ${withJosa(to, "을/를")} 대신해서 방어`,
    counter: (who: string, foe: string, dmg: number, hp: number, max: number) => `${who} → ${foe} · 반격 — 피해 ${num(dmg)} · 체력 ${num(hp)} / ${num(max)}`,
    petHit: (pet: string, who: string, foe: string, dmg: number, hp: number, max: number) => `${pet} (${who}의 펫) → ${foe} — 피해 ${num(dmg)} · 체력 ${num(hp)} / ${num(max)}`,
    foePet: (foe: string, pet: string, who: string, dmg: number, hp: number, max: number) => `${foe} → ${pet} (${who}의 펫) — 피해 ${num(dmg)} · ${hp > 0 ? `체력 ${num(hp)} / ${num(max)}` : `${pet} 사망, 전투 이탈`}`,
    skill: (who: string, n: string, what: string) => `${who} — 스킬 "${n}"${what ? ` · ${what}` : ""}`,
    skillNo: (who: string, n: string) => `${who} — ${n ? `스킬 "${n}"` : "스킬"} 무효화.`,
    coop: (who: string, n: string, what: string) => `${who} — 협동 스킬 "${n}"${what ? ` · ${what}` : ""}`,
    coopNo: (who: string, n: string, why: string) => `${who} — 협동 스킬${n ? ` "${n}"` : ""} 불발${why ? ` (${why})` : ""}`,
    coopWhy: { pick: (who: string) => `${who} 미선택`, stun: (who: string) => `${who} 행동 불가`, cost: (who: string) => `${who} 비용 부족`, cnt: (who: string) => `${who} 횟수 소진`, link: "함께 쓸 조건 부족", none: "바뀌는 것 없음" },
    late: (who: string, hit: boolean) => `${who} — 시간 내 미제출, ${hit ? "방어 포기" : "공격 포기"}`,
    stun: (who: string) => `${who} — 행동 불가`,
    item: (who: string, item: string, to: string | null, what: string) => `${who} — ${to ? `${withJosa(item, "을/를")} ${to}에게` : item} 사용${what ? ` · ${what}` : ""}`,
    itemNo: (who: string, item: string) => `${who} — ${item || "아이템"} 사용 무효화`,
    healNo: (who: string, out = false) => `${who} — 회복 무효화${out ? " (회복 횟수 없음)" : ""}`,
    flee: (who: string, calc: string, dc: number, ok: boolean, full: boolean) => `${who} 도주 판정${full ? ` — ${calc} ${ok ? "≥" : "<"} ${num(dc)}` : ""} → ${ok ? "도주 성공" : "도주 실패"}`,
    dead: (who: string) => `${who} — 사망`,
    meet: (foe: string, who: string, what: string) => `${foe} 조우 — ${who} ${what}`,
  },
  /* 적에게 한 일 */
  foe: {
    hp: (n: string, by: number, hp: number, max: number) => `${n} 체력 ${by < 0 ? "−" : "+"}${num(Math.abs(by))} (${num(hp)} / ${num(max)})`,
    dodge: (foe: string, who: string) => `${who} → ${foe} — 빗나감`,
    cut: (n: number) => `${num(n)} 방어`,
    back: (n: string, p: number) => `받은 피해의 ${num(p)}%를 ${n}에게 반사.`,
    stun: (n: string) => `${n} — 행동 불가`,
  },
  end: { win: "승리", lose: "전멸", flee: "도주 성공" } as const,
  endOf: (t: string) => `[전투 끝] ${t}`,
  wake: (names: string, place: string, hp: number) => `${names} — ${place ? `${place}에서 ` : ""}의식 회복 (체력 ${num(hp)})`,
  dead: (who: string) => `[사망] ${who} — 이 방의 글은 계속 열람 가능.`,

  /* GM에게만 */
  gm: {
    off: "시스템 꺼짐 — 전투 건너뜀",
    hp: "체력을 끈 세계 — 전투 건너뜀",
    none: "등장할 적 없음 — 전투 건너뜀",
    gone: "목록에 없는 적 제외 후 시작",
    alone: "전투 가능한 캐릭터 없음 — 전투 건너뜀",
    wipe: "의식을 회복할 장소 없음 — 현재 장소에서 회복",
  },
  pause: { on: (r: number, left: number) => `[전투 일시정지] 라운드 ${num(r)} · 남은 시간 ${mmss(left)}`, off: "[전투 재개] 제출한 행동은 그대로 유지." },

  /* 회복 */
  heal: {
    line: (who: string, to: string, bar: string, lv: number, stat: string, sv: number, die: string, d: number, plus: string, sum: number, was: number, now: number) =>
      `[회복] ${who}${who === to ? "" : ` → ${to}`} · ${bar} ${num(lv)}단계 — ${stat} ${num(sv)} + ${die} (${num(d)})${plus} = ${num(sum)} · ${num(was)} → ${num(now)}`,
    title: "회복",
    menu: "회복",
    what: "회복할 상태",
    who: "회복 대상",
    lv: "단계",
    lvOf: (i: number, die: string) => `${num(i)}단계 · ${die}`,
    me: (n: string) => `${n} (나)`,
    calc: (stat: string, sv: number, die: string, pol: boolean) => `${stat} ${num(sv)} + ${die}만큼 ${pol ? "감소" : "증가"}`,
    now: (n: string, v: number) => `지금 ${n} ${num(v)} / ${BAR.max}`,
    go: "회복하기",
    close: "회복 창 닫기",
    full: "이미 모두 회복됨",
    left: (l: number, m: number) => `회복 남은 횟수 ${num(l)} / ${num(m)}`,
    out: "회복 횟수를 모두 사용함",
    by: (n: string) => `${withJosa(n, "이/가")} 회복`,
    lvN: (i: number) => `${num(i)}단계`,
    menuSub: "이 방의 캐릭터 회복 · 단계는 롤플에 맞춰 선택",
    fail: "회복 실패",
    late: "밀린 진행을 먼저 정리함 — 다시 선택",
    busy: "전투 중 — 입력창 위 행동 줄에서 회복",
  },

  /* 라운드 카드 · 막대 · 행동 줄 */
  card: {
    live: "진행 중", paused: "일시정지", over: "종료", void: "중단",
    left: (s: number) => `남은 시간 ${mmss(s)}`,
    inN: (a: number, b: number) => `선택 완료 ${num(a)}/${num(b)}`,
    prev: (r: number) => (r > 1 ? "지난 라운드" : "조우"),
    res: (r: number) => `라운드 ${num(r)} 결과`,
    hint: "적을 눌러 공격 대상을 선택. 선택하지 않을 경우 무작위.",
    foe: "적", ally: "우리 편",
    hp: (v: number, max: number) => `체력 ${num(v)} / ${num(max)}`,
    bar: (n: string, v: number) => `${n} ${num(v)}`,
    atk: (t: string, n: number) => `공격 ${t}${n > 1 ? ` · ${num(n)}번` : ""}`,
    foeDown: "사망",
    pet: (n: string, hp: number, max: number) => `${n} · 체력 ${num(hp)} / ${num(max)}`,
    st: { think: "선택 중", in: "선택 완료", fled: "도주 성공", dead: "사망", gone: "전투 이탈" } as const,
    aim: (n: string, on: boolean) => (on ? `${n}, 공격 대상으로 선택됨` : `${withJosa(n, "을/를")} 공격 대상으로 선택`),
    pause: "전투 일시정지",
    resume: "전투 재개",
    go: "현재 라운드 카드로 이동",
  },
  act: {
    label: (n: string) => `전투 행동 · ${n}`,
    who: "행동할 캐릭터",
    tabs: "행동 선택",
    tab: { hit: "공격", item: "아이템", heal: "회복", skill: "스킬", flee: "도주" } as const,
    how: "공격 방법",
    ammo: "탄환",
    shoot: (g: string) => `${g} 사격`,
    strike: (g: string) => `${g} 타격`,
    weapon: (w: string) => (w ? `${w} 공격` : "맨손 공격"),
    has: (n: number) => `탄환 ${num(n)}발 보유`,
    noAmmo: (hit: string) => `탄환 없음 · 피해 ${hit}`,
    rounds: (n: string, c: number) => `${n} ${num(c)}발`,
    dmg: (t: string) => `피해 ${t}`,
    shotSay: (range: string, n: string, c: number) => `피해 ${range} · 스탯 미적용 · 사격 시 ${n} ${num(c)} → ${num(c - 1)}발`,
    strikeSay: (range: string) => `탄환 없음, 총으로 타격 · 피해 ${range}`,
    crit: { range: "크리티컬 = 주사위 최고값", pct: (p: string) => `크리티컬 ${p}%`, both: (p: string) => `크리티컬 = 최고값 또는 ${p}%` },
    pickItem: "사용할 아이템",
    noItems: "사용 가능한 아이템 없음",
    itemOf: (n: string, c: number) => `${n} ×${num(c)}`,
    toWho: "사용 대상",
    itemNote: "아이템 사용 시 이번 라운드 공격 불가.",
    pickSkill: "사용할 스킬",
    noSkills: "사용 가능한 스킬 없음",
    toMany: (max: number, now: number) => `사용 대상 (${num(now)} / ${num(max)}명)`,
    foesMany: (max: number, now: number) => `적 선택 (${num(now)} / ${num(max)}마리)`,
    down: "부활 대상",
    noDown: "이 방에 부활 가능한 대상 없음",
    skillNote: "스킬 사용 시 이번 라운드 공격 불가. 횟수와 비용은 결과가 나올 때 차감.",
    skillSay: (eff: string, cnt: string, cost: string) => [eff, cnt, cost && cost !== "없음" ? `비용 ${cost}` : ""].filter(Boolean).join(" · "),
    fleeSay: (stat: string, sv: number, die: string, dc: number) => `${stat ? `${stat} ${num(sv)} + ${die}` : `${die}${sv ? ` ${sv > 0 ? "+" : "−"} ${num(Math.abs(sv))}` : ""}`} ≥ ${num(dc)}이면 도주 성공. 성공한 사람만 이탈.`,
    target: "대상", any: "무작위",
    submit: "행동 제출",
    again: "다시 선택",
    sent: "제출 완료 · 다른 사람 대기 중",
    paused: "전투 일시정지 중",
    aimed: (n: string) => `대상 ${n}`,
    random: "대상 무작위",
  },
  bag: {
    gun: "총", ammo: "탄환",
    fits: "맞는 탄환", hit: "타격 피해", dmg: "피해", guns: "맞는 총",
    none: "없음",
    rounds: (n: number) => `맞는 탄환 ${num(n)}발`,
    hitNote: (t: string) => `${t} · 탄환이 없을 때`,
    fitsNow: (t: string, n: number) => `${t || "없음"} (지금 ${num(n)}발)`,
    wear: "총기 칸에 장착",
    ammoNote: "탄환만으로는 사용 불가. 맞는 총을 장착하고 전투에서 사격할 때 한 발씩 소모.",
  },
  slot: "총기",

  /* 세계 설정 › 시스템 */
  set: {
    battle: "전투 설정", heal: "회복 설정",
    item: ["전투 중 아이템 쓰기", "켜면 행동 하나로 아이템을 써요"],
    pet: ["펫도 전투에 나와요", "직접 공격하는 펫이 라운드마다 한 번 같이 때리고, 맞을 수도 있어요"], petOff: "펫 시스템이 꺼져 있어요 — 켜면 돼요",
    atk: "공격 스탯", def: "방어 스탯", flee: "도주 기본 스탯", fleeNote: "전투 블록과 추적자에서 도주 스탯을 \"세계 설정대로\"로 둔 전투와 변이 전투가 이 스탯으로 도주해요.", first: (n: string) => `첫 주스탯 (${n})`,
    turn: "턴 제한시간", min: "분",
    miss: "시간 안에 안 내면", missOf: { skip: "공격 안 함", hit: "공격을 그대로 받음" },
    wipe: "전멸하면", wipeOf: { rule: "사망 그대로", faint: "정한 장소에서 깨어남" }, wipeNote: "전투 블록의 \"지면\" 갈래가 비어 있을 때만 봐요.",
    wipeTo: "깨어날 장소", wipePick: "장소 고르기", wipeHp: "깨어날 때 체력",
    log: "결과 줄", logOf: { full: "계산까지", short: "결과만" },
    crHow: "발동", crHowOf: { range: "주사위 최고값", pct: "확률", both: "둘 다" }, crPct: "크리티컬 확률",
    crEff: "효과", crEffOf: { x2: "피해 ×2", add: "주사위 하나 더" },
    err: "깨어날 장소를 골라 주세요",
    healOn: (n: string) => `${n} 회복`, whoOf: { all: "누구나", pair: "페어만", off: "못 함" },
    where: "언제", whereOf: { both: "전투 안팎 모두", out: "전투 밖에서만" },
    stat: "회복 스탯", dice: (i: number) => `${num(i)}단계 주사위`, stages: "단계 수", stage: "단계",
    off: "지금은 이 시스템을 꺼 뒀어요. 시스템 켜기에서 켜면 쓰여요.",
    hpOff: "체력을 끈 세계에서는 전투 블록을 건너뛰어요.",
    wipeNone: "아직 장소가 없어요. 장소를 먼저 만들어 주세요.",
    crit: "전투 크리티컬", critNote: "공격에만 붙어요. 총으로 쏘기와 타격에는 안 붙어요(위의 대성공 · 대실패를 켰으면 그 범위로 최대 피해 · 빗나감).",
    which: "회복할 상태", noBars: "켜 둔 상태가 없어요. 캐릭터 규칙의 [상태]에서 먼저 켜 주세요.", trait: (n: string) => `${n} (특성)`,
    healNote: (n: string, pol: boolean) => `${withJosa(n, "은/는")} 회복하면 ${pol ? "내려가요" : "올라가요"} — 회복 스탯 + 고른 단계 주사위만큼. 단계는 플레이어가 롤플을 보고 골라요.`,
    healErr: "회복 스탯과 단계 주사위를 다시 골라 주세요",
    say: (item: boolean, turn: number, wipe: string) => `턴 ${turn}분 · ${wipe} · 아이템 ${item ? "씀" : "안 씀"}`,
  },
} as const;
