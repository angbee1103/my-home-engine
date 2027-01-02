/**
 * 도감 · 핸드아웃 · 정보 · 배울 곳의 글(W10-①-가 · 시안 World-Rec `dxV` · World-Cards 5번 · 11-3 `KD.ho` · D11-W10-1). 화면 시스템 문구는 명사로 끝나게.
 * 조사는 lib/text/josa.ts 하나로만 · 숫자는 limits에서.
 */
import { josa, withJosa } from "@/lib/text/josa";
import type { DexHow, HandOpen } from "./handouts";

const num = (n: number) => n.toLocaleString("ko-KR");
/** "3 / 7"(숨김이거나 GM이면 수 하나만) */
const nm = (a: number, b: number | null) => (b === null ? num(a) : `${num(a)}/${num(b)}`);
const VIEW = { all: "모두", info: "정보", ho: "핸드아웃", enemy: "적", item: "아이템" } as const;
export type DexViewKey = keyof typeof VIEW;

export const DT = {
  title_hand: "핸드아웃",
  /* 대화방의 카드 · 줄 */
  card: {
    info: (n: string) => `[정보] ${n}`,
    hand: (n: string) => `[핸드아웃] ${n}`,
    sec: (n: string) => `[비밀 핸드아웃] ${n}`,
    got: (who: string) => `${who} 획득`,
    to: (who: string) => `${who} 받음`,
    dex: "도감에 기록됨",
    secTag: (who: string) => `${who}만 열람 가능`,
    gm: " · GM도 열람 가능",
    how: { all: "", flag: "플래그가 켜지면 모두에게 공개", never: "끝까지 비밀" } satisfies Record<HandOpen, string>,
    self: "본인 공개 가능",
    shown: (who: string) => `${withJosa(who, "이/가")} 공개`,
    open: "도감에서 보기",
    textInfo: (who: string, n: string) => `${who} — 정보 "${n}" 획득`,
    textHand: (who: string, n: string) => `${who} — 핸드아웃 "${n}" 받음`,
    textShown: (who: string, n: string) => `${who} — 핸드아웃 "${n}" 공개`,
  },
  line: {
    flag: (n: string) => `비밀 핸드아웃 "${n}" 모두에게 공개됨`,
    infoFx: (n: string) => `정보 "${n}" 획득`,
    handFx: (n: string) => `핸드아웃 "${n}" 받음`,
  },
  gm: {
    infoGone: "내용 없는 정보 — 건너뜀",
    infoHad: (who: string, n: string) => `${who} — 이미 아는 정보 "${n}", 그대로`,
    handOff: "핸드아웃 시스템 꺼짐 — 건너뜀",
    handGone: "목록에 없는 핸드아웃 — 건너뜀",
    handHad: (who: string, n: string) => `${who} — 이미 받은 핸드아웃 "${n}", 그대로`,
    hand: (n: string) => `핸드아웃 "${n}"`,
    info: (n: string) => `정보 "${n}"`,
    fxGone: "목록에 없는 정보나 핸드아웃 — 효과 건너뜀",
  },

  /* 도감창 */
  title: "도감",
  pick: "누구의 도감",
  tabList: "도감의 탭",
  tabs: { lore: "세계관", info: (a: number, b: number | null) => `정보 ${nm(a, b)}`, end: (a: number, b: number) => `엔딩 ${num(a)}/${num(b)}` },
  loreNone: "세계관 소개 없음.",
  loreFoot: "세계 설정 › 세계관 소개에 적은 글.",
  view: "보기",
  views: (k: DexViewKey, a: number, b: number | null) => `${VIEW[k]} ${nm(a, b)}`,
  find: "이름으로 찾기",
  found: (q: string, n: number) => `"${q}" 찾은 것 ${num(n)}`,
  noFound: (q: string) => `"${q}"${josa(q, "이/가")} 들어간 것 없음.`,
  cat: "아이템 종류",
  catAll: "모두",
  none: { all: "아직 얻은 것 없음.", info: "아직 얻은 정보 없음.", ho: "받은 핸드아웃 없음.", enemy: "아직 만난 적 없음.", item: "아직 얻은 아이템 없음.", end: "아직 본 엔딩 없음." },
  foot: {
    all: "정보 · 핸드아웃 · 적 · 아이템 모음.",
    info: "이야기를 하다 얻은 정보 모음.",
    ho: "비밀 핸드아웃은 받은 사람과 GM만, 공개되면 모두 열람 가능.",
    enemy: "전투나 추적자로 한 번 만나면 기록. 체력과 공격 수치는 비공개.",
    item: "한 번이라도 가방에 들어온 아이템 모음. 다 써도 기록 유지.",
    end: "본 엔딩 카드 모음. 엔딩 뒤에도 이야기는 계속.",
  },
  hide: { q: "못 얻은 것은 ???로 표시.", hide: "못 얻은 것은 숨김.", gm: "GM은 아직 아무도 못 얻은 것까지 열람 가능." } satisfies Record<DexHow | "gm", string>,
  unk: "???",
  unkSub: { info: "아직 못 얻은 정보", enemy: "아직 못 만난 적", item: "아직 못 얻은 아이템", end: "아직 못 본 엔딩" },
  sub: {
    info: "정보",
    ho: (sec: boolean) => `핸드아웃 · ${sec ? "비밀" : "공개"}`,
    enemy: "적",
    tracker: "추적자",
    item: (cat: string) => `아이템${cat ? ` · ${cat}` : ""}`,
  },
  mark: { sec: "비밀", tracker: "추적자" },
  have: (n: number) => `지금 ${num(n)}개`,
  rows: { at: "얻은 곳", met: "만난 곳", seen: "본 곳", kill: "물리친 수", cat: "종류", have: "지금 가진 수", got: "얻은 캐릭터", metBy: "만난 캐릭터", seenBy: "본 캐릭터", to: "받은 캐릭터", how: "공개 방법", now: "지금" },
  kill: (n: number) => `${num(n)}마리`,
  nobody: "아직 없음",
  state: { open: "공개됨 — 모두 열람 가능", sec: "비밀 — 받은 사람과 GM만 열람 가능" },
  how: (k: HandOpen, flag: string, self: boolean) => `${k === "all" ? "비밀 아님" : k === "flag" ? (flag ? `플래그 "${flag}"${josa(flag, "이/가")} 켜지면 공개` : "플래그가 켜지면 공개") : "끝까지 비밀"}${self ? " · 본인 공개 가능" : ""}`,
  reveal: "공개하기",
  revealAsk: "공개하면 이 세계 사람 모두가 이 핸드아웃을 열람 가능. 되돌리기 불가.",
  revealNo: "그만두기",
  revealed: "핸드아웃 공개 완료",
  revealOff: "본인 공개가 꺼진 핸드아웃",
  fail: "도감을 불러오지 못함",
  act: "핸드아웃을 공개하지 못함",
  readOnly: { watch: "구경 중 — 세계관과 공개된 핸드아웃만 열람 가능.", gm: "GM 모드 — 모든 캐릭터의 도감 열람 중." },

  /* 배울 곳(성장창) */
  learn: {
    tab: (n: number) => `배울 곳 ${num(n)}`,
    none: "가 본 곳의 훈련과 교육이 여기 기록됨.",
    foot: "그 장소에서 본 훈련과 교육 칸을 연 MPC의 교육 기록. 마지막으로 본 내용 그대로 표시.",
    at: (place: string, n: string) => (place ? `${place} — ${n}` : n),
    train: "훈련",
    edu: "교육",
    use: (n: number) => `행동 횟수(훈련) ${num(n)}`,
    res: (t: string) => `지난번 결과: ${t}`,
    unk: "해 보면 결과가 기록됨",
  },

  /* 목록 관리 › 핸드아웃 › [캐릭터에게 주기] */
  give: {
    btn: "캐릭터에게 주기",
    title: (n: string) => `"${n}" 주기`,
    sub: "고른 캐릭터에게 바로 전달. 비밀이면 받은 사람과 GM에게만 표시되고, 다른 사람에게는 받았다는 줄도 없음.",
    subAll: "고른 캐릭터에게 바로 전달. 비밀이 아닌 핸드아웃이라 그 대화방의 모두에게 카드가 보임.",
    pick: "받을 캐릭터",
    had: "이미 받음",
    none: "받을 수 있는 캐릭터 없음.",
    go: (n: number) => (n ? `${num(n)}명에게 주기` : "캐릭터 선택"),
    close: "닫기",
    done: (n: number) => `${num(n)}명에게 전달 완료`,
    save: "저장한 뒤에 줄 수 있음.",
    fail: "핸드아웃을 주지 못함",
  },

  /* 세계 설정 › 시스템별 설정 › 도감 */
  set: {
    dex: "도감 설정",
    end: "엔딩 수집 설정",
    head: "도감에서 못 얻은 것",
    headEnd: "안 본 엔딩",
    key: { info: "정보", enemy: "적", item: "아이템", end: "엔딩" },
    how: { q: "물음표", hide: "숨김" } satisfies Record<DexHow, string>,
    sub: "물음표는 얻은 수와 전체 수, ???로 표시. 숨김은 전체 수도 비공개.",
    subEnd: "본 엔딩 수와 전체 수는 늘 표시. 숨김은 ??? 줄만 제외.",
    off: (n: string) => `${n} 끈 세계 — 적어 두면 켰을 때 적용.`,
  },
} as const;
