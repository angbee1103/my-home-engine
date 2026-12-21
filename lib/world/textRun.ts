/**
 * 블록 엔진의 화면 글(W4-①) — 진입 버튼 줄 · 선택지 카드 · 판정 카드 · GM의 "진행 중" · 세계 설정 › 판정 · 주사위 · 블록 연습실.
 * 따옴표 안은 시안 · 기획서의 글, 그 밖은 D11-W4-1이 정한 글이에요. 조사는 lib/text/josa.ts 하나로만 붙여요. 숫자는 limits에서.
 */
import { josa } from "@/lib/text/josa";
import type { EntryKind, RollKind } from "./keys";
import { ROLL_RULES } from "./limits";
import type { RollRes } from "./runCards";

export const ENTRY_KIND_NAME: Record<EntryKind, string> = { search: "조사", explore: "탐색", mpc: "MPC", act: "행동", shop: "상점", board: "게시판", facility: "시설" };
export const ROLL_KIND_NAME: Record<RollKind, string> = { search: "조사", explore: "탐색", craft: "제작", flee: "도주", summon: "소환", heal: "회복", battle: "전투" };
export const RES_NAME: Record<RollRes, string> = { great: "대성공", ok: "성공", fail: "실패", fumble: "대실패" };

export const RT = {
  /* 진입 버튼 줄(시안 World-Play) */
  bar: "할 수 있는 것",
  fold: "접기",
  unfold: "펼치기",
  all: "전체 목록",
  allTitle: "이 방에서 할 수 있는 것",
  none: "지금 이 방에서 누를 수 있는 것이 없어요",
  left: (n: number) => `남은 ${n}번`,
  leftDay: (n: number) => `오늘 ${n}번`,
  gone: "다 씀",
  locked: "잠김",
  busy: (name: string) => `"${name}" 진행 중 — 끝나면 누를 수 있어요`,
  asWho: "누구로 누를까요",
  asGm: "GM으로 누르기",
  pressed: (name: string) => `"${name}"`,
  stuck: "행동할 수 없는 상태라 이번 턴은 그냥 지나갔어요",
  /* GM의 진행 중 표시 */
  running: "진행 중",
  runBy: (who: string | null) => (who ? `${who}${josa(who, "이/가")} 누름` : "GM이 누름"),
  runWait: { choice: "선택을 기다리는 중", roll: "판정을 기다리는 중", pick: "받을 사람을 기다리는 중", vote: "투표를 기다리는 중", puzzle: "정답을 기다리는 중", send: "떼어 보낼 사람을 기다리는 중" } as const,
  forceEnd: "강제로 끝내기",
  forceAsk: (name: string) => `"${name}"${josa(name, "을/를")} 결과 없이 끝낼까요? 어느 갈래로도 가지 않아요.`,
  forceDone: "진행을 끝냈어요",
  /* 선택지 카드 */
  choice: "선택지",
  pick: "고르기",
  picked: "골랐어요",
  byPresser: (who: string) => `${who}${josa(who, "이/가")} 골라요`,
  byGm: "GM이 골라요",
  byMajor: "다수결",
  votes: (n: number, of: number) => `${n} / ${of}명 골랐어요`,
  tie: "동점이에요 — 다시 골라요",
  timeLeft: (s: number) => (s >= 60 ? `${Math.floor(s / 60)}분 ${s % 60}초 남음` : `${s}초 남음`),
  timeUp: "시간이 끝나 정해졌어요",
  done: "정해졌어요",
  void: "끝난 진행이에요",
  lockedOpt: "잠김",
  /* 판정 카드 */
  judge: (label: string) => `${label ? `${label} ` : ""}판정`,
  goal: (n: number) => `${n} 이상이면 성공`,
  roll: "굴리기",
  rolled: "굴렸어요",
  waitEach: (names: string) => `기다리는 사람: ${names}`,
  rule: { any: "한 명이라도 성공하면", half: "절반 넘게 성공하면", all: "모두 성공하면" } as const,
  pickWho: "누가 판정할지 골라요",
  joinCoop: "같이 하기",
  coopNeed: (n: number, of: number) => `${n} / ${of}명 모였어요`,
  hidden: (who: string) => `${who}${josa(who, "이/가")} 판정을 했어요 (결과는 숨겨져 있어요)`,
  hiddenShort: "결과는 숨겨져 있어요",
  gmNums: "GM만 보는 숫자",
  gmShow: "숫자 보기",
  gmOnly: "GM에게만",
  calc: (dice: readonly number[], stat: number, bonus: number, total: number) => `${dice.join(" + ")}${stat ? ` + 스탯 ${stat}` : ""}${bonus ? ` ${bonus > 0 ? "+" : "−"} 보정 ${Math.abs(bonus)}` : ""} = ${total}`,
  notice: "공지",
  /* 막힘 */
  fail: "하지 못했어요 · 다시 해 주세요",

  /* 세계 설정 › 판정 · 주사위(시안 World-Set dice) */
  set: {
    sec: "판정 · 주사위",
    secSub: "주사위 · 종류별 · 대성공 · 협동",
    subs: { die: "주사위", kind: "종류별", crit: "대성공 · 협동" } as const,
    die: (s: string) => `기본 주사위 · ${s}`,
    dieN: "주사위 개수",
    dieNUnit: "개",
    dieM: "주사위 면",
    succ: "기본 성공수치",
    succNote: "주사위 + 스탯이 이 값 이상이면 성공이에요. 블록마다 따로 정할 수 있어요.",
    show: "결과 보여 주기",
    showName: { calc: "계산까지", res: "결과만" } as const,
    anim: "주사위 연출 (모양은 디자인 테마)",
    on: "켬",
    off: "끔",
    hideNote: "숨긴 판정은 블록마다 켜요. 판정한 사람에게는 감춘 문구만, 숫자는 GM만 봐요.",
    live: "진행 중: 다음 판정부터 바뀌어요. 이미 굴린 결과는 그대로예요.",
    kindNote: (s: string) => `비워 두면 기본 주사위(${s})를 써요. 꺼진 시스템은 흐리게 보여요.`,
    kindSame: (s: string) => `기본 따름 (${s})`,
    critTgl: "대성공 · 대실패 쓰기",
    critSub: "켜면 블록에 갈림길 두 개(대성공 · 대실패)가 더 생겨요",
    critHi: "대성공",
    fumLo: "대실패",
    critHiSay: (v: number, max: number) => `주사위 ${v}${v >= max ? "" : " 이상"}`,
    fumLoSay: (v: number) => `주사위 ${v} 이하`,
    critErr: "대성공은 주사위 최고값 안에서, 대실패는 대성공보다 작게 정해 주세요.",
    coop: "협동 판정",
    coopName: { a: "두 사람 스탯 합 + 주사위 하나", b: "각자 스탯 + 주사위를 합침" } as const,
    coopNote: { a: "두 사람 스탯을 더하고 주사위는 한 번만 굴려요.", b: "두 사람이 각자 스탯 + 주사위를 굴려서 합쳐요." } as const,
    battleLater: "전투 크리티컬은 전투를 만드는 묶음에서 열려요.",
    range: `${ROLL_RULES.succ.min} ~ ${ROLL_RULES.succ.max}`,
  },

  /* 블록 연습실(시험용 홈의 GM만 — 28 문서 8-2) */
  lab: {
    open: "블록 연습실 열기",
    flag: "연습 플래그 켜기 / 끄기",
    opened: (n: number) => `연습 진입 ${n}개를 이 세계에 놓았어요`,
    flagged: (on: boolean) => (on ? "연습 플래그를 켰어요" : "연습 플래그를 껐어요"),
  },
} as const;
