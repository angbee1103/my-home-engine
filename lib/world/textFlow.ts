/**
 * 흐름 블록(W4-③)의 화면 글 — 투표 · 퍼즐 · 제한시간 · 일차 · 엔딩 · 잠깐 멈춤 카드와 세계 설정 › 시간 · 시스템.
 * 기준: 시안 World-Cards(`sVote` `sPuzzle` `sTimer`) · World-Play 머리줄 · World-Set 시간 · 시스템 구역(`SYSG` `SYSD`) · D11-W4-3 4장.
 */
import { withJosa } from "@/lib/text/josa";
import type { SysKey } from "./keys";

/** 시스템 다섯 묶음(★ 시안 `SYSG`의 차례 — 열쇠는 keys.ts SYSTEMS) */
export const SYS_GROUPS: readonly { k: string; n: string; list: readonly SysKey[] }[] = [
  { k: "base", n: "기본 놀이", list: ["search", "explore", "battle", "spar", "heal", "map"] },
  { k: "make", n: "모으기 · 만들기", list: ["craft", "farm", "shop", "quest", "base", "storage", "gacha"] },
  { k: "ppl", n: "사람 사이", list: ["pair", "bond", "letter", "comm", "vote", "handout"] },
  { k: "rec", n: "기록", list: ["dex", "journal", "endings"] },
  { k: "more", n: "더 하기", list: ["pet", "growth", "madness", "ailment", "timer", "gauge", "puzzle"] },
];
/** 시스템 이름 · 한 줄 설명(시안 `SYSD`) */
export const SYS_NAME: Record<SysKey, [string, string]> = {
  search: ["조사", "장소의 조사 버튼 · 판정"],
  explore: ["탐색", "보상 표에서 뽑기"],
  battle: ["전투", "턴 · 적 · 추적자"],
  spar: ["대련", "캐릭터끼리 겨루기 (전투가 켜져 있어야 해요)"],
  heal: ["회복", "서로 상태를 낮추거나 채우기"],
  map: ["지도", "세계 지도와 장소 핀"],
  craft: ["제작", "레시피 · 등급"],
  farm: ["키우기", "작물 · 가축 칸"],
  shop: ["상점", "MPC 가게"],
  quest: ["퀘스트", "게시판 · 보상"],
  base: ["거점", "시설 레벨"],
  storage: ["공동 창고", "같이 쓰는 보관함"],
  gacha: ["뽑기", "확률 상자"],
  pair: ["페어", "같이 노는 캐릭터"],
  bond: ["유대 · 스킬", "유대 단계 · 협동 스킬"],
  letter: ["편지", "캐릭터끼리 편지"],
  comm: ["통신", "무전 · 전화"],
  vote: ["투표", "모두 고르기"],
  handout: ["핸드아웃", "비밀 쪽지"],
  dex: ["도감", "세계관 · 얻은 정보"],
  journal: ["일지", "사람마다 쓰는 글"],
  endings: ["엔딩 수집", "본 엔딩 N/M"],
  pet: ["펫", "캐릭터당 한 마리"],
  growth: ["성장", "스탯 올리기"],
  madness: ["정신력 · 광기", "광기 증상 표 (상태에서 정신력을 켜야 해요)"],
  ailment: ["상태이상", "출혈 같은 상태"],
  timer: ["제한시간", "블록에서 시작하는 카운트다운"],
  gauge: ["생존 게이지", "배고픔 같은 게이지"],
  puzzle: ["퍼즐", "답 입력 블록"],
};

export const FT = {
  /* 세계 설정 › 시간(시안 World-Set `sTime`) */
  time: {
    dayTgl: "일차 표시",
    daySub: "화면 위 · 대화방에 일차가 보여요",
    fmt: "일차 표기",
    fmtName: { n: "1일차", day: "DAY 1", own: "직접" },
    own: "직접 쓴 표기 (N 자리에 숫자)",
    ownPh: "예: 제N막",
    ownErr: "직접 쓴 일차 표기에 N을 넣어 주세요 (예: 제N막)",
    now: "화면 위 시간 표시",
    off: "일차 표시 없음",
    live: "바꾸면 지금 일차는 그대로이고 보이는 모양만 바뀌어요.",
  },
  /* 세계 설정 › 시스템 › 켜기(시안 `sSysOn`) */
  sys: {
    groups: "시스템 묶음",
    count: (on: number, all: number) => `${on}/${all}`,
    sparWhy: "전투를 먼저 켜야 해요",
    madWhy: "캐릭터 규칙 › 상태에서 정신력을 켜야 해요",
    live: "끄면 그 버튼만 사라지고 지금까지의 기록은 남아요. 하고 있는 전투는 끝난 뒤에 꺼져요.",
    later: "아직 만들지 않은 시스템은 켜 두어도 버튼이 생기지 않아요. 시스템마다 따로 정할 것은 그 시스템이 생길 때 열려요.",
    err: "전투를 끈 채로 대련을 켜거나, 정신력 상태 없이 정신력 · 광기를 켤 수 없어요.",
  },
  /* 대화 속 카드(시안 World-Cards) */
  vote: {
    tag: "투표",
    again: "(다시 투표)",
    open: "공개",
    anon: "익명",
    chars: "후보: 이 방의 캐릭터",
    byAll: "마감: 모두 투표하면",
    byTime: (t: string) => `마감 ${t}`,
    byFirst: (t: string) => `마감 ${t} · 모두 투표하면 먼저`,
    abst: "기권 가능",
    wait: "기다려요",
    n: (k: number) => `${k}표`,
    abstN: (k: number) => `기권 ${k}`,
    voted: (k: number, all: number) => `${k} / ${all}명 냈어요`,
    skip: "기권하기",
    mine: (who: string) => `내 캐릭터마다 한 표 · 지금 투표할 캐릭터: ${who}`,
    myPick: (t: string) => `내 표: ${t}`,
    noChar: "투표할 내 캐릭터가 이 방에 없어요.",
    result: (t: string, k: number) => `결과: ${t} (${k}표) → 결과 갈래로 이어져요`,
    picked: (names: string, tie: boolean) => `뽑힌 캐릭터: ${names}${tie ? " (동점 — 동점인 캐릭터 모두에게 적용)" : ""} → "뽑힌 캐릭터에게" 갈래로 가요`,
    rand: (t: string) => `결과: ${t} (무작위) → 결과 갈래로 이어져요`,
    gmWait: "동점이에요 — GM이 정할 때까지 기다려요",
    gmPick: "동점이에요. 이어 갈 후보를 골라 주세요.",
    void: "끝난 진행이에요.",
    ends: (t: string) => `남은 시간 ${t}`,
    who: (n: string, t: string) => `${n} → ${t}`,
    abstWord: "기권",
  },
  puzzle: {
    tag: "퍼즐",
    left: (n: number) => `남은 기회 ${n}번 (방이 같이)`,
    free: "기회 제한 없음",
    ok: "풀었어요",
    fail: "잠겼어요",
    void: "끝난 진행이에요.",
    input: "정답을 써요 (띄어쓰기 · 대소문자 상관없어요)",
    send: "확인",
    hint: "힌트 보기",
    hintHide: "힌트 접기",
    hintAfter: (n: number) => `힌트 (${n}번 틀린 뒤에 열려요)`,
    by: (n: string) => `${withJosa(n, "이/가")} 맞혔어요`,
    noChar: "답을 낼 내 캐릭터가 이 방에 없어요.",
  },
  timer: {
    tag: "제한시간 시작",
    run: "도는 중",
    stop: "멈춤",
    end: "끝남",
    void: "끝난 진행이에요",
    left: (t: string) => `남은 시간 ${t}`,
    lock: "이 방은 시간이 도는 동안 다른 장소로 이동할 수 없어요.",
    bound: "이 방 캐릭터는 다른 방에서 행동을 못 해요(대화는 자유).",
    stopped: "시간이 멈췄어요. \"끝나면\" 갈래는 실행 안 돼요.",
    ended: "시간이 끝났어요. \"끝나면\" 갈래가 실행돼요.",
    chip: (t: string) => `제한시간 ${t}`,
    warn: (t: string) => `제한시간 ${t} 남았어요.`,
    gmStop: "제한시간 멈추기",
    gmStopAsk: "제한시간을 멈출까요?",
    gmStopBody: "\"끝나면\" 갈래는 실행되지 않아요. 방에 한 줄이 남아요.",
    gmStopDone: "제한시간을 멈췄어요",
    secs: (s: number) => (s >= 60 ? `${Math.floor(s / 60)}분${s % 60 ? ` ${s % 60}초` : ""}` : `${s}초`),
  },
  ending: {
    tag: "엔딩",
    to: { room: "받는 사람: 이 방 전원", presser: "받는 사람: ", world: "받는 사람: 세계 전체" },
  },
  day: { band: (label: string) => label },
  pause: { label: "잠깐 멈춤" },
};

/** 남은 시간 mm:ss(1시간이 넘으면 h:mm:ss) */
export function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}
