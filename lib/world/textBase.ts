/**
 * 거점 · 공동 창고의 글(W7-② · 시안 World-Sys `sxBaseV` · `sxStoreV` · World-Set "공동 창고" · D11-W7-2 5장 · 7장).
 * 시안에 없어 이 묶음이 정한 글은 〈 〉로 D11-W7-2에 적었어요. 조사는 lib/text/josa.ts 하나로만 · 숫자는 limits에서.
 */

const num = (n: number) => n.toLocaleString("ko-KR");
type Count = { n: string; c: number };
type Lack = { n: string; have: number; need: number };
const list = (x: readonly Count[]) => x.map((i) => `${i.n} ×${num(i.c)}`).join(" · ");
const quoted = (names: readonly string[]) => names.map((n) => `"${n}"`).join(" · ");
const times = (n: string, c: number) => `${n} ×${num(c)}`;

export const ET = {
  /** 걸린 효과의 출처 이름 — 시설 이름은 안 적어요(구경꾼도 보는 겉이라 · Y113) */
  fxHead: "시설 효과",

  /* 시설 진입(누를 수 없을 때의 글 — 진입에 적은 잠긴 글이 없을 때) */
  entry: {
    none: (n: string) => `${n} — 아직 짓지 않음`,
    off: "지금은 사용할 수 없는 시설",
  },
  /* GM에게만 가는 줄 */
  gm: {
    off: "거점 시스템 꺼짐 — 시설 창 열기 건너뜀",
    gone: "목록에 없거나 숨긴 시설 — 창 열기 건너뜀",
    none: (n: string) => `이 장소에 ${n} 없음 — 창 열기 건너뜀`,
    cost: (cost: string, from: "inv" | "box") => `비용: ${cost || "없음"} · ${from === "box" ? "공동 창고에서" : "요청한 캐릭터의 가방에서"}`,
  },

  /* 대화방 줄 */
  line: {
    /** 방 모두에게 — 〈박웅이 작업대를 지었어요 · 제작 성공률 +5% · 새 진입 "무기 손질"이 생겼어요〉 */
    built: (who: string, n: string, lv: number, eff: string, news: readonly string[]) =>
      [
        lv === 1 ? `${who} — ${n} 건설 완료` : `${who} — ${n} ${num(lv)}레벨 달성`,
        eff,
        news.length ? `새 진입 ${quoted(news)} 해금` : "",
      ].filter((x) => x).join(" · "),
    /* 그 사람(과 GM 쪽)에게만 */
    put: (who: string, n: string, c: number) => `${who} — 공동 창고에 ${c > 1 ? `${n} ${num(c)}개` : n} 넣음`,
    dropped: (who: string, items: readonly Count[]) => `${who} — 공동 창고의 ${list(items.slice(0, 5))}${items.length > 5 ? ` 외 ${num(items.length - 5)}가지` : ""} 버림`,
    took: (who: string, n: string, c: number) => `${who} — 공동 창고에서 ${c > 1 ? `${n} ${num(c)}개` : n} 꺼냄`,
  },

  /* 대화방 카드 */
  card: {
    head: (n: string, lv: number) => `[시설] ${n} · ${num(lv)}레벨`,
    sub: { craft: "이 시설에서 만들 수 있는 것 확인.", farm: "이 시설에서 키우는 칸 확인.", base: "이 시설의 레벨과 효과 확인." },
    open: { craft: "제작창 열기", farm: "키우기창 열기", base: "거점창 열기" },
    watch: "이 방에 있는 캐릭터만 열기 가능",
  },
  ask: {
    head: (what: "build" | "take", who: string, n: string, c: number) =>
      what === "build" ? `[승인] ${who} — ${c === 1 ? `${n} 건설 요청` : `${n} ${num(c)}레벨 상승 요청`}` : `[승인] ${who} — 공동 창고에서 ${times(n, c)} 꺼내기 요청`,
    wait: "GM 승인 대기 중",
    ok: "승인",
    no: "거절",
    cancel: "요청 취소",
    st: { wait: "기다리는 중", ok: "승인됨", no: "거절됨", cancel: "취소함", void: "저절로 취소됨" },
    note: "비용과 물건은 승인하는 순간 차감.",
    sent: "GM에게 승인 요청 완료",
    did: { ok: "승인 완료", no: "거절 완료", cancel: "요청 취소 완료" },
    fail: "실패 · 다시 시도",
  },

  /* 거점창 */
  base: {
    title: "거점",
    pick: "누구로 지을까",
    at: (place: string) => `${place}의 시설`,
    away: "베이스캠프에 있는 대화방에서만 이용 가능 — 시설은 베이스캠프마다 따로 건설.",
    none: "이 베이스캠프에 지을 수 있는 시설 없음.",
    zero: "아직 짓지 않음",
    lvOf: (lv: number, max: number) => `${num(lv)} / ${num(max)}레벨`,
    lv: (lv: number) => `${num(lv)}레벨`,
    max: "최대",
    noEff: "효과 없음",
    row: { now: "지금", next: (lv: number) => (lv === 1 ? "지으면" : `다음 ${num(lv)}레벨`), cost: "비용", cond: "짓는 조건 · 누가", max: "최대 레벨" },
    news: (names: readonly string[]) => `새 진입 ${quoted(names)}`,
    /** mine = 자기 창에서 보는 글("내 돈") · GM이 보는 부탁 카드에는 안 붙여요 */
    cost: (items: readonly Count[], coin: number, coinN: string, mine = true) => [list(items), coin ? `${num(coin)}${coinN}${mine ? "(내 돈)" : ""}` : ""].filter((x) => x).join(" + ") || "없음",
    cond: { none: "없음", ok: "충족", no: "미충족" },
    who: { all: "누구나", gm: "GM 승인" },
    pay: "비용 내는 곳",
    from: { inv: "내 가방", box: "공동 창고" },
    build: "짓기",
    up: (lv: number) => `${num(lv)}레벨로 올리기`,
    ask: "GM에게 요청하기",
    built: (n: string) => `${n} 건설 완료`,
    upped: (n: string, lv: number) => `${n} ${num(lv)}레벨 달성`,
    waiting: (who: string) => `${who}의 요청 — GM 승인 대기 중`,
    why: {
      lack: (from: "inv" | "box", x: readonly Lack[]) => `${from === "box" ? "공동 창고" : "내 가방"} — ${x.map((i) => `${i.n} ${num(i.have)}/${num(i.need)}`).join(", ")} 부족`,
      coin: (have: number, need: number, coinN: string) => `${coinN} 부족 (${num(have)}/${num(need)})`,
      cond: "아직 지을 수 없음",
      fac: (n: string, lv: number) => `${n} ${num(lv)}레벨부터 건설 가능`,
      gone: "지금 지을 수 없는 시설",
    },
    foot: "시설 효과는 이 베이스캠프에 있는 동안 적용.",
    footPay: "비용의 돈은 항상 내 돈으로, 물건은 고른 한 곳에서 모두 차감.",
  },

  /* 공동 창고창 */
  store: {
    title: "공동 창고",
    pick: "누구의 가방",
    tabList: "공동 창고의 탭",
    tabs: { out: (n: number, max: number) => `창고 ${num(n)}/${num(max)}`, in: "내 가방에서 넣기" },
    cell: (n: string, c: number) => `${n} ${num(c)}개`,
    blank: "빈 칸",
    grid: { out: "창고의 칸", in: "내 가방의 칸" },
    times,
    left: (n: number) => `반쯤 쓴 것 · 남은 횟수 ${num(n)}`,
    count: (n: number) => `${num(n)}개`,
    less: "하나 줄이기",
    more: "하나 늘리기",
    all: "전부",
    close: "닫기",
    take: "꺼내기",
    put: "창고에 넣기",
    ask: "GM에게 요청하기",
    took: "꺼내기 완료",
    did: "창고에 넣기 완료",
    dropped: "버리기 완료",
    why: {
      camp: "베이스캠프 대화방에서만 넣기 · 꺼내기 가능",
      nogive: "양도 불가 물건 — 넣기 불가",
      quest: "진행 중인 퀘스트에 건넬 물건 — 넣기 불가",
      held: "교환 대기 중인 물건",
    },
    empty: "창고 비어 있음.",
    emptyBag: "가방 비어 있음.",
    log: (n: number) => `기록 ${num(n)}`,
    logNone: "넣고 꺼낸 기록 없음.",
    /** 기록 한 줄 — 누가 · 무엇을 */
    did1: (k: "put" | "take" | "drop" | "pay", items: readonly Count[], fac: string) => (k === "pay" ? `${fac} 비용으로 ${list(items)} 사용` : `${list(items)} ${k === "put" ? "넣음" : k === "drop" ? "버림" : "꺼냄"}`),
    day: (label: string) => label,
    foot: (take: "all" | "gm", where: "any" | "camp") => `꺼내기: ${take === "gm" ? "GM 승인" : "누구나"} · 버리기: ${take === "gm" ? "GM만" : "누구나"} · ${where === "camp" ? "베이스캠프에서만" : "어디서나"} 넣기 · 꺼내기 가능. 기록은 항상 남음.`,
  },

  /* 키우기창의 베이스캠프 칸(W7-①의 창에 더해요) */
  farm: {
    carry: "데리고 다니는 칸",
    camp: (place: string) => `${place}의 칸`,
    noCamp: { crop: "이 베이스캠프에는 작물을 키우는 시설 없음.", ani: "이 베이스캠프에는 가축을 키우는 시설 없음." },
    away: (x: readonly { place: string; n: number }[]) => x.map((a) => `${a.place}에 거둘 것 ${num(a.n)}칸`).join(" · "),
    foot: { crop: (base: number, plus: number) => `이곳의 작물 칸 = 기본 ${num(base)}칸${plus > 0 ? ` + 시설 ${num(plus)}칸` : plus < 0 ? ` − ${num(-plus)}칸` : ""}. 이 베이스캠프에 있을 때만 심기 · 거두기 가능.`, ani: (base: number) => `이곳의 가축 칸 = 기본 ${num(base)}칸. 이 베이스캠프에 있을 때만 넣기 · 거두기 가능.` },
  },
  /* 제작창 — 시설 진입으로 열었을 때 */
  craft: { only: (n: string) => `${n}에서 만드는 것만 표시 중.`, all: "모두 보기" },

  /* 세계 설정 › 시스템 › 공동 창고(시안 World-Set 글) */
  set: {
    off: "시스템 › 켜기에서 \"공동 창고\"가 꺼져 있어요. 켜야 창고창이 보여요.",
    n: "칸 수",
    slot: "칸",
    where: "쓰는 곳",
    whereName: { any: "어디서나", camp: "베이스캠프에서만" },
    take: "꺼내기",
    takeName: { all: "누구나", gm: "GM 승인" },
    takeNote: { all: "참여자는 누구나 바로 꺼내요. 넣고 뺀 기록은 늘 남아요.", gm: "꺼내려면 GM에게 부탁하는 카드가 떠요. GM이 승인하는 순간 가방에 들어가요." },
    note: "세계에 하나이고 모든 참여자가 같이 써요. 칸 수를 줄여도 이미 든 것은 그대로예요.",
    err: "공동 창고 설정의 값이 맞지 않아요",
    say: (n: number, where: "any" | "camp", take: "all" | "gm") => `${num(n)}칸 · ${where === "camp" ? "베이스캠프에서만" : "어디서나"} · ${take === "gm" ? "GM 승인" : "누구나"}`,
  },
};
