/**
 * 전투 · 회복 · 사망의 글(W8-① · 시안 World-Battle · World-Set · D11 8-1 · D11-W8-1). 조사는 lib/text/josa.ts 하나로만.
 * 시안의 "쓰러짐"은 〈사망〉이에요(전투 중에도 체력 0 = 사망 — D11 8-1).
 */
import { josa, withJosa } from "@/lib/text/josa";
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
      `${who} → ${foe} · ${gun} 쏨 — ${how} · 피해 ${num(dmg)} · 체력 ${num(hp)} / ${num(max)} · ${ammo} ${num(left)}발 남음`,
    best: "급소에 맞음! 최대 피해",
    miss: (who: string, foe: string, gun: string, ammo: string, left: number) => `${who} → ${foe} · ${gun} 쏨 — 빗나감 · ${ammo} ${num(left)}발 남음`,
    strike: (who: string, foe: string, gun: string, calc: string, dmg: number, hp: number, max: number, full: boolean) => `${who} → ${foe} · ${withJosa(gun, "으로/로")} 타격 — ${full ? `${calc} = ` : ""}피해 ${num(dmg)} · 체력 ${num(hp)} / ${num(max)}`,
    foeDead: (foe: string, say: string) => `${foe} — ${say || "쓰러졌어요"}`,
    foeHit: (foe: string, who: string, atk: number, def: string, dmg: number, hp: number, more: string, full: boolean) =>
      `${foe} → ${who} — ${full ? `공격 ${num(atk)} − 방어 ${def} · ` : ""}${dmg ? `피해 ${num(dmg)}${more ? ` · ${more}` : ""} · 체력 ${num(hp)}` : "막았어요"}`,
    noDef: "0 (안 냄)",
    foeDo: (foe: string, what: string) => `${foe} — ${what}`,
    foeHeal: (n: number, hp: number, max: number) => `체력 +${num(n)} (${num(hp)} / ${num(max)})`,
    dodge: (foe: string, who: string) => `${foe} → ${who} — 피했어요`,
    cutBy: (p: number) => (p > 0 ? `받는 피해 −${num(p)}%` : `받는 피해 +${num(-p)}%`),
    cover: (who: string, to: string) => `${withJosa(who, "이/가")} ${withJosa(to, "을/를")} 대신해서 맞아요`,
    counter: (who: string, foe: string, dmg: number, hp: number, max: number) => `${who} → ${foe} · 반격 — 피해 ${num(dmg)} · 체력 ${num(hp)} / ${num(max)}`,
    petHit: (pet: string, who: string, foe: string, dmg: number, hp: number, max: number) => `${pet} (${who}의 펫) → ${foe} — 피해 ${num(dmg)} · 체력 ${num(hp)} / ${num(max)}`,
    foePet: (foe: string, pet: string, who: string, dmg: number, hp: number, max: number) => `${foe} → ${pet} (${who}의 펫) — 피해 ${num(dmg)} · ${hp > 0 ? `체력 ${num(hp)} / ${num(max)}` : `${withJosa(pet, "이/가")} 쓰러져 떠났어요`}`,
    skill: (who: string, n: string, say: string, what: string) => `${who} — 스킬 "${n}"${say ? ` · “${say.replace(/\s+/g, " ")}”` : ""}${what ? ` · ${what}` : ""}`,
    skillNo: (who: string, n: string) => `${who} — ${n ? `스킬 "${n}"${josa(n, "을/를")}` : "그 스킬을"} 쓸 수 없었어요`,
    late: (who: string, hit: boolean) => `${who} — 시간 안에 안 내서 ${hit ? "공격을 그대로 받아요" : "공격하지 않았어요"}`,
    stun: (who: string) => `${who} — 움직일 수 없어요`,
    item: (who: string, item: string, to: string | null, what: string) => `${who} — ${withJosa(item, "을/를")} ${to ? `${to}에게 ` : ""}썼어요${what ? ` · ${what}` : ""}`,
    itemNo: (who: string, item: string) => `${who} — ${item || "그 물건"}${josa(item || "그 물건", "을/를")} 쓸 수 없었어요`,
    healNo: (who: string) => `${who} — 회복할 것이 없었어요`,
    flee: (who: string, calc: string, dc: number, ok: boolean, full: boolean) => `${who} 도주 판정${full ? ` — ${calc} ${ok ? "≥" : "<"} ${num(dc)}` : ""} → ${ok ? "빠져나갔어요" : "못 빠져나갔어요"}`,
    dead: (who: string) => `${withJosa(who, "이/가")} 사망했어요`,
    meet: (foe: string, who: string, what: string) => `${withJosa(foe, "와/과")} 마주쳤어요 — ${who} ${what}`,
  },
  /* 적에게 한 일 */
  foe: {
    hp: (n: string, by: number, hp: number, max: number) => `${n} 체력 ${by < 0 ? "−" : "+"}${num(Math.abs(by))} (${num(hp)} / ${num(max)})`,
    dodge: (foe: string, who: string) => `${who} → ${foe} — 피했어요`,
    cut: (n: number) => `${num(n)} 막음`,
    back: (n: string, p: number) => `받은 피해의 ${num(p)}%를 ${n}에게 돌려줘요`,
    stun: (n: string) => `${n} — 움직이지 못해요`,
  },
  end: { win: "이겼어요", lose: "모두 쓰러졌어요", flee: "빠져나왔어요" } as const,
  endOf: (t: string) => `[전투 끝] ${t}`,
  wake: (names: string, place: string, hp: number) => `${withJosa(names, "이/가")} ${place ? `${place}에서 ` : ""}깨어났어요. (체력 ${num(hp)})`,
  dead: (who: string) => `[사망] ${withJosa(who, "이/가")} 사망했어요. 이 방의 글은 계속 읽을 수 있어요.`,

  /* GM에게만 */
  gm: {
    off: "시스템이 꺼져 있어서 전투를 건너뛰었어요",
    hp: "체력을 끈 세계라 전투를 건너뛰었어요",
    none: "나올 적이 없어서 전투를 건너뛰었어요",
    gone: "적 목록에 없는 적은 빼고 시작했어요",
    alone: "싸울 수 있는 캐릭터가 없어서 전투를 건너뛰었어요",
    wipe: "깨어날 장소가 없어서 이 자리에서 깨어났어요",
  },
  pause: { on: (r: number, left: number) => `[전투 일시정지] GM이 멈췄어요. (라운드 ${num(r)} · 남은 시간 ${mmss(left)})`, off: "[전투 다시 시작] 멈춘 자리에서 이어서 해요. 이미 낸 행동은 그대로예요." },

  /* 회복 */
  heal: {
    line: (who: string, to: string, bar: string, lv: number, stat: string, sv: number, die: string, d: number, plus: string, sum: number, was: number, now: number) =>
      `[회복] ${who}${who === to ? "" : ` → ${to}`} · ${bar} ${num(lv)}단계 — ${stat} ${num(sv)} + ${die} (${num(d)})${plus} = ${num(sum)} · ${num(was)} → ${num(now)}`,
    title: "회복",
    menu: "회복",
    what: "무엇을",
    who: "누구를",
    lv: "단계",
    lvOf: (i: number, die: string) => `${num(i)}단계 · ${die}`,
    me: (n: string) => `${n} (나)`,
    calc: (stat: string, sv: number, die: string, pol: boolean) => `${stat} ${num(sv)} + ${die}만큼 ${pol ? "내려가요" : "올라가요"}`,
    now: (n: string, v: number) => `지금 ${n} ${num(v)} / ${BAR.max}`,
    go: "회복하기",
    close: "회복 창 닫기",
    full: "더 회복할 것이 없어요",
    by: (n: string) => `${withJosa(n, "이/가")} 회복해요`,
    lvN: (i: number) => `${num(i)}단계`,
    menuSub: "이 방의 캐릭터를 회복해요 · 단계는 롤플을 보고 골라요",
    fail: "회복하지 못했어요",
    late: "그사이 밀린 일이 있어서 먼저 정리했어요 — 다시 눌러 주세요",
    busy: "전투 중에는 입력창 위 행동 줄에서 회복해요",
  },

  /* 라운드 카드 · 막대 · 행동 줄 */
  card: {
    live: "진행 중", paused: "멈춤", over: "끝남", void: "끝난 진행",
    left: (s: number) => `남은 ${mmss(s)}`,
    inN: (a: number, b: number) => `낸 사람 ${num(a)}/${num(b)}`,
    prev: (r: number) => (r > 1 ? "지난 라운드" : "마주침"),
    res: (r: number) => `라운드 ${num(r)} 결과`,
    hint: "적을 눌러 공격 대상을 골라요. 안 고르면 무작위예요.",
    foe: "적", ally: "우리 편",
    hp: (v: number, max: number) => `체력 ${num(v)} / ${num(max)}`,
    bar: (n: string, v: number) => `${n} ${num(v)}`,
    atk: (t: string, n: number) => `공격 ${t}${n > 1 ? ` · ${num(n)}번` : ""}`,
    foeDown: "쓰러짐",
    pet: (n: string, hp: number, max: number) => `${n} · 체력 ${num(hp)} / ${num(max)}`,
    st: { think: "고르는 중", in: "냈어요", fled: "도주했어요", dead: "사망", gone: "떠났어요" } as const,
    aim: (n: string, on: boolean) => (on ? `${n}, 공격 대상으로 고름` : `${withJosa(n, "을/를")} 공격 대상으로 고르기`),
    pause: "전투 일시정지",
    resume: "다시 시작",
    go: "지금 라운드 카드로 가기",
  },
  act: {
    label: (n: string) => `전투 행동 · ${n}`,
    who: "누구의 행동",
    tabs: "행동 고르기",
    tab: { hit: "공격", item: "아이템", heal: "회복", skill: "스킬", flee: "도주" } as const,
    how: "무엇으로",
    ammo: "탄환",
    shoot: (g: string) => `${withJosa(g, "으로/로")} 쏘기`,
    strike: (g: string) => `${withJosa(g, "으로/로")} 타격`,
    weapon: (w: string) => (w ? `${withJosa(w, "으로/로")} 공격` : "맨손으로 공격"),
    has: (n: number) => `탄환 ${num(n)}발 있음`,
    noAmmo: (hit: string) => `탄환이 없어요 · 피해 ${hit}`,
    rounds: (n: string, c: number) => `${n} ${num(c)}발`,
    dmg: (t: string) => `피해 ${t}`,
    shotSay: (range: string, n: string, c: number) => `피해 ${range} · 스탯과 상관없어요 · 쏘면 ${n} ${num(c)} → ${num(c - 1)}발`,
    strikeSay: (range: string) => `탄환이 없어서 총으로 때려요 · 피해 ${range}`,
    crit: { range: "크리티컬 = 주사위 최고값", pct: (p: string) => `크리티컬 ${p}%`, both: (p: string) => `크리티컬 = 최고값 또는 ${p}%` },
    pickItem: "쓸 아이템",
    noItems: "전투에서 쓸 수 있는 아이템이 없어요",
    itemOf: (n: string, c: number) => `${n} ×${num(c)}`,
    toWho: "누구에게",
    itemNote: "아이템을 쓰면 이번 라운드에는 공격하지 않아요.",
    pickSkill: "쓸 스킬",
    noSkills: "전투에서 쓸 수 있는 스킬이 없어요",
    toMany: (max: number, now: number) => `누구에게 (${num(now)} / ${num(max)}명)`,
    foesMany: (max: number, now: number) => `어느 적 (${num(now)} / ${num(max)}마리)`,
    down: "누구를 부활",
    noDown: "이 방에 부활시킬 사람이 없어요",
    skillNote: "스킬을 쓰면 이번 라운드에는 공격하지 않아요. 횟수와 비용은 결과가 날 때 줄어요.",
    skillSay: (eff: string, cnt: string, cost: string) => [eff, cnt, cost && cost !== "없음" ? `비용 ${cost}` : ""].filter(Boolean).join(" · "),
    fleeSay: (stat: string, sv: number, die: string, dc: number) => `${stat} ${num(sv)} + ${die} ≥ ${num(dc)}이면 빠져나가요. 성공한 사람만 빠져요.`,
    target: "대상", any: "무작위",
    submit: "행동 내기",
    again: "다시 고르기",
    sent: "냈어요 · 다른 사람을 기다려요",
    paused: "GM이 전투를 멈췄어요",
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
    wear: "총기 칸에 끼기",
    ammoNote: "탄환만으로는 쓸 수 없어요. 맞는 총을 끼고 전투에서 쏠 때 한 발씩 줄어요.",
  },
  slot: "총기",

  /* 세계 설정 › 시스템 */
  set: {
    battle: "전투 설정", heal: "회복 설정",
    item: ["전투 중 아이템 쓰기", "켜면 행동 하나로 아이템을 써요"],
    pet: ["펫도 전투에 나와요", "직접 공격하는 펫이 라운드마다 한 번 같이 때리고, 맞을 수도 있어요"], petOff: "펫 시스템이 꺼져 있어요 — 켜면 돼요",
    atk: "공격 스탯", def: "방어 스탯", first: (n: string) => `첫 주스탯 (${n})`,
    turn: "턴 제한시간", min: "분",
    miss: "시간 안에 안 내면", missOf: { skip: "공격 안 함", hit: "공격을 그대로 받음" },
    wipe: "전멸하면", wipeOf: { rule: "사망 그대로", faint: "정한 장소에서 깨어남" }, wipeNote: "전투 블록의 \"지면\" 갈래가 비어 있을 때만 봐요.",
    wipeTo: "깨어날 장소", wipePick: "장소 고르기", wipeHp: "깨어날 때 체력",
    log: "결과 줄", logOf: { full: "계산까지", short: "결과만" },
    crHow: "발동", crHowOf: { range: "주사위 최고값", pct: "확률", both: "둘 다" }, crPct: "크리티컬 확률",
    crEff: "효과", crEffOf: { x2: "피해 ×2", add: "주사위 하나 더" },
    err: "깨어날 장소를 골라 주세요",
    healOn: (n: string) => `${n} 회복`, whoOf: { all: "누구나", off: "못 함" },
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
