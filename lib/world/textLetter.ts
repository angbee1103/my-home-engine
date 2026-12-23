/**
 * 편지 · 통신(무전) · 성장의 글(W7-③ · 시안 World-Sys `sxMailV` `sxCmpV` `sxTrainV` · World-Play 무전 창 · World-Set · World-Cards · D11-W7-3).
 * 시안에 없어 이 묶음이 정한 글은 〈 〉로 D11-W7-3에 적었어요. 조사는 lib/text/josa.ts 하나로만 · 숫자는 limits에서.
 */
import { stampText } from "@/lib/text/date";
import { josa, withJosa } from "@/lib/text/josa";
import type { CommFault, CommSet } from "./comms";
import type { LetterSet } from "./letters";
import { COMM, GROWTH, LETTER } from "./limits";
import { spanText } from "./textCraft";

const num = (n: number) => n.toLocaleString("ko-KR");
const MIN = 60_000;
export const timesOf = (n: string, c: number) => `${n} ×${num(c)}`;
/** "14:05" → "오후 2:05"까지 안 바꾸고 그대로(기록 · 알림과 같은 24시간 글) */
const whenText = (iso: string) => stampText(iso);

export const LT = {
  /* 이름 */
  of: (n: string) => `${n}의 편지`,
  fromQuest: (q: string) => `"${q}"에서 온 편지`,

  /* 대화방 줄 · 카드([편지] 블록이 바로 보낸 것 — 받은 사람과 GM 쪽에게만) */
  card: {
    head: (from: string, to: string) => `[편지] ${from} → ${to}`,
    mine: "나에게 온 편지",
    gm: (to: string) => `${to}에게 · GM도 봐요`,
    att: (what: string) => `같이 온 것: ${what}`,
    open: "편지함 열기",
    text: (from: string, to: string) => `${from}에게서 ${to}에게 편지가 왔어요`,
  },
  gm: {
    off: "편지 시스템이 꺼져 있어서 편지를 보내지 않고 건너뛰었어요",
    empty: "내용이 비어서 편지를 보내지 않고 건너뛰었어요",
    noItem: "목록에 없는 아이템이라 편지에 넣지 않았어요",
    /** 남는 줄이라 "도착까지 N분" 대신 때만 적어요 */
    sent: (from: string, to: string, iso: string) => `${from} → ${to} 편지 · ${whenText(iso)}에 도착`,
    noFrom: "보내는 MPC가 목록에 없어서 시스템 계정 이름으로 보냈어요",
  },

  /* 편지창 */
  pane: {
    title: "편지",
    pick: "누구의 편지",
    tabList: "편지창의 탭",
    tabs: { in: (n: number, fresh: number) => `받은 ${num(n)}${fresh ? ` · 새 ${num(fresh)}` : ""}`, out: (n: number) => `보낸 ${num(n)}`, new: "쓰기" },
    fresh: (n: number) => `새 편지 ${num(n)}`,
    old: (n: number) => `읽은 편지 ${num(n)}`,
    none: { fresh: "새 편지가 없어요.", old: "읽은 편지가 없어요.", out: "보낸 편지가 없어요." },
    mark: { fresh: "안 읽음", way: "가는 중" },
    to: (n: string) => `→ ${n}`,
    row: { from: "보낸 이", to: "받는 이", sent: "보낸 때", came: "도착", att: "같이 온 것", attOut: "같이 보낸 것" },
    mpc: (n: string) => `${n} (MPC)`,
    came: "도착했어요",
    way: (iso: string | null, now: number) => (iso === null ? "다음 시간대에 도착해요" : `${whenText(iso)} · 도착까지 ${spanText(Date.parse(iso) - now)}`),
    waySub: (iso: string | null, now: number) => (iso === null ? "다음 시간대에 도착" : `도착까지 ${spanText(Date.parse(iso) - now)}`),
    taken: (what: string) => `${what} · 받았어요`,
    take: "같이 온 것 받기",
    took: "편지와 같이 온 것을 받았어요",
    why: { full: "가방에 자리가 모자라요", dead: "사망한 캐릭터는 받을 수 없어요", away: "이 캐릭터의 주인만 받아요" },
    foot: (s: LetterSet, tzOn: boolean) =>
      `${s.when === "min" ? `편지는 ${spanText(s.m * MIN)} 뒤에 도착해요` : s.when === "tz" && tzOn ? "편지는 보낸 대화방의 시간대가 바뀔 때 도착해요" : s.when === "pick" ? "편지는 보내는 사람이 정한 때에 도착해요" : "편지는 보내면 바로 도착해요"}. 받는 사람과 GM만 봐요.`,
  },

  /* 쓰기 */
  write: {
    to: "받는 사람",
    toPick: "고르기",
    dead: (n: string) => `${n} (사망)`,
    title: "제목",
    body: "내용",
    count: (n: number) => `${num(n)} / ${num(LETTER.body)}`,
    att: "같이 보낼 물건",
    attNone: "없음",
    attOf: (n: string, c: number) => `${n} (${num(c)}개)`,
    n: "개수",
    when: "도착하는 때",
    now: "바로",
    at: "때 정하기",
    date: "날짜",
    time: "시각",
    atNote: `실제 시간이에요. 지금부터 ${LETTER.pickDays}일 안에서 골라요.`,
    send: "보내기",
    sent: (to: string, when: string, att: boolean) => `${to}에게 편지를 보냈어요 — ${when}${att ? " (같이 보낸 물건은 가방에서 빠졌어요)" : ""}`,
    whenSay: (iso: string | null, now: number) => (iso === null ? "다음 시간대에 도착해요" : Date.parse(iso) <= now + 1000 ? "바로 도착했어요" : `${whenText(iso)}에 도착해요`),
    why: {
      away: "대화방에 든 캐릭터로만 써요",
      to: "받는 사람을 골라요",
      title: "제목을 써요",
      body: "내용을 써요",
      at: "도착하는 날짜와 시각을 골라요",
      past: "지난 때예요 — 앞으로 올 때를 골라요",
      far: `지금부터 ${LETTER.pickDays}일 안에서 골라요`,
      busy: "다른 대화방의 진행에 묶여 있어서 물건은 못 붙여요 — 같이 보낼 물건을 \"없음\"으로 바꾸면 글만 보낼 수 있어요",
      dead: "사망한 캐릭터에게는 물건을 못 보내요 — 글만 보낼 수 있어요",
    },
    none: "이 세계에 편지를 받을 다른 캐릭터가 없어요.",
  },

  /* 세계 설정 › 시스템 › 편지(시안 World-Set 글) */
  set: {
    off: "시스템 › 켜기에서 \"편지\"가 꺼져 있어요. 켜야 편지창이 보여요.",
    when: "도착 시간",
    whenName: { now: "바로", min: "N분 뒤", tz: "다음 시간대", pick: "보내는 사람이 정함" },
    whenNote: {
      now: "보내면 바로 도착해요.",
      min: "보내고 나서 이만큼(실제 시간) 뒤에 도착해요.",
      tz: "편지를 보낸 대화방의 시간대가 한 번 바뀌면 도착해요. 그 방이 완료되거나 지워지면 바로 도착해요.",
      pick: `쓰는 사람이 [바로] 또는 도착할 날짜와 시각(실제 시간)을 골라요. 지금부터 ${LETTER.pickDays}일 안까지예요.`,
    },
    tzOff: "시간대가 꺼져 있어서 \"다음 시간대\"는 못 골라요.",
    m: "도착까지",
    min: "분",
    att: "물건 넣기 허용",
    attSub: "편지에 아이템을 넣어 보낼 수 있어요",
    note: "GM이 [편지] 블록이나 퀘스트로 보내는 편지는 여기 설정과 상관없이 블록에 적은 때에 도착해요.",
    err: "편지 설정의 값이 맞지 않아요",
    say: (s: LetterSet) => `${s.when === "min" ? spanText(s.m * MIN) + " 뒤" : LT.set.whenName[s.when]} · 물건 ${s.att ? "허용" : "막음"}`,
  },
};

export const CMT = {
  menu: "무전",
  menuSub: "다른 대화방으로 한마디 보내기",
  /* 대화방 줄 */
  line: {
    in: (who: string, room: string) => `[무전] ${who} · ${room}에서`,
    out: (who: string, room: string) => `[무전] ${who} → ${room}`,
    room: (n: string) => `${n} 대화방`,
    hidden: "다른 곳",
    closed: "비공개 대화방",
    static: "지지직",
    gm: (t: string) => `원래 글: ${t}`,
  },
  /* 무전 창 */
  box: {
    title: "무전",
    who: (n: string) => `${withJosa(n, "으로/로")} 보내요`,
    to: "보낼 대화방",
    none: "보낼 수 있는 다른 대화방이 없어요.",
    text: "할 말",
    count: (n: number) => `${num(n)} / ${COMM.text}`,
    send: "보내기",
    close: "닫기",
    sent: (room: string) => `${room} 대화방에 무전을 보냈어요`,
    loading: "불러오는 중…",
    fail: "보내지 못했어요 · 다시 해 주세요",
    why: {
      to: "보낼 대화방을 골라요",
      text: "할 말을 써요",
      comm_item: (n: string) => `"${n}"${josa(n, "이/가")} 가방에 있어야 보낼 수 있어요.`,
      comm_here: (places: string) => `여기서는 안 닿아요${places ? ` — 닿는 곳: ${places}` : "."}`,
      comm_day: (day: number) => `오늘 보낼 수 있는 무전(하루 ${num(day)}번)을 다 썼어요 — 밤 12시에 다시 채워져요.`,
      no_money: (need: number, have: number, coin: string) => `${withJosa(coin, "이/가")} 모자라요 — 보낼 때마다 ${num(need)}${coin}, 지금 ${num(have)}${coin}${josa(coin, "이에요/예요")}.`,
      comm_bat: (n: string) => `${withJosa(n, "이/가")} 없어요 — 보낼 때마다 1개 써요.`,
    },
    far: { comm_empty: "지금 아무도 없는 방", comm_far: "안 닿는 곳", comm_noitem: (n: string) => `${withJosa(n, "이/가")} 없는 방` },
    lim: {
      none: "보내기 제한이 없어요.",
      day: (left: number, max: number) => `오늘 남은 무전 ${num(left)} / ${num(max)}번 (밤 12시마다 채워져요)`,
      coin: (need: number, have: number, coin: string) => `보낼 때마다 ${num(need)}${coin} · 지금 ${num(have)}${coin}`,
      bat: (n: string, have: number) => `보낼 때마다 ${n} 1개 · 지금 ${num(have)}개`,
    },
    use: { any: "", item: (n: string) => `보내는 쪽 · 받는 쪽 모두 "${n}"${josa(n, "이/가")} 있어야 닿아요.`, place: (places: string) => `정해 둔 장소끼리만 닿아요${places ? `: ${places}` : "."}` },
  },
  /* 세계 설정 › 시스템 › 통신(시안 World-Set 글) */
  set: {
    off: "시스템 › 켜기에서 \"통신\"이 꺼져 있어요. 켜야 입력 칸의 + 메뉴에 무전이 보여요.",
    n: "수단 이름",
    nPh: "예: 무전기",
    use: "쓰는 때",
    useName: { any: "언제나", item: "아이템이 있을 때", place: "정해 둔 장소끼리" },
    useNote: {
      any: "어디서나 다른 대화방의 캐릭터에게 보내요.",
      item: "보내는 캐릭터와 받는 방의 캐릭터가 모두 이 아이템을 가져야 해요(보내도 줄지 않아요).",
      place: "보내는 방과 받는 방이 모두 고른 장소에 있어야 해요. 두 곳 이상 골라요.",
    },
    turn: "통신으로 보낸 글은 턴에 안 세요.",
    item: "쓰는 아이템",
    itemPick: "아이템 고르기",
    pl: "닿는 장소",
    plNone: "아직 장소가 없어요.",
    lim: "보내기 제한",
    limName: { none: "없음", day: "하루 N번", coin: "보낼 때마다 화폐", bat: "보낼 때마다 아이템 1개" },
    limNote: {
      none: "몇 번이든 보내요.",
      day: "캐릭터마다 하루(실제 날짜, 밤 12시에 다시 채워짐)에 이만큼 보내요. 받는 건 제한이 없어요.",
      coin: "한 번 보낼 때마다 보내는 캐릭터의 화폐가 이만큼 줄어요. 모자라면 못 보내고 까닭이 떠요. 받는 쪽은 안 내요.",
      bat: "한 번 보낼 때마다 보내는 캐릭터의 이 아이템이 1개 줄어요. 없으면 못 보내고 까닭이 떠요.",
    },
    day: "하루에",
    dayU: "번",
    coin: "한 번에",
    bat: "쓸 아이템 (예: 배터리)",
    fx: "받는 방의 연출",
    fxName: { bubble: "말풍선", static: "지지직 (잡음)" },
    fxNote: { bubble: "받는 방에 글이 그대로 떠요.", static: "받는 방에서 글 일부가 가려져 보여요. 보낸 사람과 GM은 다 봐요." },
    err: { name: "수단 이름을 써 주세요", item: "쓰는 아이템을 골라 주세요", place: "닿는 장소를 두 곳 이상 골라 주세요", bat: "보낼 때 쓸 아이템을 골라 주세요" } satisfies Record<CommFault, string>,
    errAny: "통신 설정의 값이 맞지 않아요",
    say: (c: CommSet) => `${c.n} · ${CMT.set.useName[c.use]} · ${c.lim === "day" ? `하루 ${num(c.day)}번` : CMT.set.limName[c.lim]} · ${CMT.set.fxName[c.fx]}`,
  },
};

export const GT = {
  title: "성장",
  pick: "누구의 성장",
  tabList: "성장창의 탭",
  tabs: { stat: "스탯", log: (n: number) => `기록 ${num(n)}` },
  find: "스탯 이름으로 찾기",
  left: (left: number, max: number) => `오늘 남은 훈련 ${num(left)} / ${num(max)}번 (행동 횟수 "훈련")`,
  free: "훈련은 몇 번이든 할 수 있어요.",
  stats: (max: number) => `주스탯 (최대 ${num(max)})`,
  traits: (max: number) => `특성 (최대 ${num(max)})`,
  val: (v: number, max: number) => `${num(v)} / ${num(max)}`,
  noStat: "찾는 주스탯이 없어요.",
  noTrait: "찾는 특성이 없어요.",
  where: "훈련하는 곳",
  at: (place: string, name: string) => (place ? `${place} · ${name}` : name),
  act: (n: number) => `진입 · 행동 횟수(훈련) ${num(n)}`,
  noWhere: "지금 갈 수 있는 곳에는 훈련하는 진입이 없어요.",
  foot: "훈련은 그 장소의 진입 버튼으로 해요. 교육은 MPC의 [교육 받기]에서 받아요.",
  kind: { train: "훈련", edu: "교육" },
  row: (k: "train" | "edu", n: string) => `${GT.kind[k]} · ${n}`,
  none: "오르지 않았어요",
  cost: (n: number) => `행동 횟수(훈련) ${num(n)}`,
  fail: "실패",
  noLog: "아직 훈련 · 교육 기록이 없어요.",
  logFoot: `최근 ${GROWTH.log}줄까지 남아요.`,
};

/** 제어판 › 멤버 › 세계형 › 〈제때 오는 알림〉 — 1분 예약의 점검 줄 */
export const WKT = {
  card: "제때 오는 알림",
  hint: "제작이 끝나거나 편지가 도착하는 때에, 아무도 홈을 열지 않아도 알림이 가게 해요. DB가 1분마다 끝난 것이 있는지 보고, 있을 때만 이 홈을 한 번 불러요.",
  st: {
    ok: "켜져 있고 잘 닿아요",
    wait: "켜져 있어요. 아직 이 홈에 닿은 적이 없어요 — 홈을 올린 뒤 몇 분 기다렸다가 다시 확인해 주세요. 계속 이러면 홈 주소가 로그인한 사람에게만 열리게 막혀 있을 수 있어요.",
    stale: "켜져 있지만 하루 넘게 이 홈에 안 닿았어요 — 홈 주소가 바뀌었으면 홈을 다시 올려 주세요.",
    off: "아직 안 켜졌어요 — 홈을 다시 올리면 켜 봐요.",
    nourl: "이 홈의 주소를 몰라서 안 켰어요 — 배포한 홈에서만 켜져요.",
    absent: "이 DB에는 1분 예약에 쓰는 기능이 없어요.",
    denied: "DB가 1분 예약을 못 켜게 막았어요.",
  },
  hit: (at: string) => `마지막으로 닿은 때: ${at}`,
  still: "그동안에도 알림은 와요 — 누군가 그 세계를 열 때 그때까지 끝난 것을 한꺼번에 알려요.",
  again: "다시 확인",
  running: "확인하는 중…",
  ran: (at: string) => `방금 확인했어요 · ${at}`,
  ranNo: "확인하지 못했어요. 잠시 뒤에 다시 눌러 주세요.",
};
