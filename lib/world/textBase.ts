/**
 * 거점 · 공동 창고의 글(W7-② · 시안 World-Sys `sxBaseV` · `sxStoreV` · World-Set "공동 창고" · D11-W7-2 5장 · 7장).
 * 시안에 없어 이 묶음이 정한 글은 〈 〉로 D11-W7-2에 적었어요. 조사는 lib/text/josa.ts 하나로만 · 숫자는 limits에서.
 */
import { josa, withJosa } from "@/lib/text/josa";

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
    none: (n: string) => `${withJosa(n, "을/를")} 아직 안 지었어요`,
    off: "지금은 쓸 수 없는 시설이에요",
  },
  /* GM에게만 가는 줄 */
  gm: {
    off: "거점 시스템이 꺼져 있어서 시설 창을 열지 않고 지나갔어요",
    gone: "목록에 없거나 숨긴 시설이라 창을 열지 않고 지나갔어요",
    none: (n: string) => `이 장소에는 아직 ${withJosa(n, "을/를")} 안 지어서 창을 열지 않고 지나갔어요`,
    cost: (cost: string, from: "inv" | "box") => `비용: ${cost || "없음"} · ${from === "box" ? "공동 창고에서" : "부탁한 캐릭터의 가방에서"}`,
  },

  /* 대화방 줄 */
  line: {
    /** 방 모두에게 — 〈박웅이 작업대를 지었어요 · 제작 성공률 +5% · 새 진입 "무기 손질"이 생겼어요〉 */
    built: (who: string, n: string, lv: number, eff: string, news: readonly string[]) =>
      [
        lv === 1 ? `${withJosa(who, "이/가")} ${withJosa(n, "을/를")} 지었어요` : `${withJosa(who, "이/가")} ${withJosa(n, "을/를")} ${num(lv)}레벨로 올렸어요`,
        eff,
        news.length ? `새 진입 ${quoted(news)}${josa(news.at(-1)!, "이/가")} 열렸어요` : "",
      ].filter((x) => x).join(" · "),
    /* 그 사람(과 GM 쪽)에게만 */
    put: (who: string, n: string, c: number) => `${withJosa(who, "이/가")} 공동 창고에 ${withJosa(c > 1 ? `${n} ${num(c)}개` : n, "을/를")} 넣었어요.`,
    took: (who: string, n: string, c: number) => `${withJosa(who, "이/가")} 공동 창고에서 ${withJosa(c > 1 ? `${n} ${num(c)}개` : n, "을/를")} 꺼냈어요.`,
  },

  /* 대화방 카드 */
  card: {
    head: (n: string, lv: number) => `[시설] ${n} · ${num(lv)}레벨`,
    sub: { craft: "이 시설에서 만들 수 있는 것을 봐요.", farm: "이 시설에서 키우는 칸을 봐요.", base: "이 시설의 레벨과 효과를 봐요." },
    open: { craft: "제작창 열기", farm: "키우기창 열기", base: "거점창 열기" },
    watch: "이 방에 든 캐릭터만 열 수 있어요",
  },
  ask: {
    head: (what: "build" | "take", who: string, n: string, c: number) =>
      what === "build" ? `[승인] ${withJosa(who, "이/가")} ${c === 1 ? `${withJosa(n, "을/를")} 지으려고 해요` : `${withJosa(n, "을/를")} ${num(c)}레벨로 올리려고 해요`}` : `[승인] ${withJosa(who, "이/가")} 공동 창고에서 ${withJosa(times(n, c), "을/를")} 꺼내려고 해요`,
    wait: "GM의 승인을 기다리고 있어요",
    ok: "승인",
    no: "거절",
    cancel: "부탁 취소",
    st: { wait: "기다리는 중", ok: "승인됨", no: "거절됨", cancel: "취소함", void: "저절로 취소됨" },
    note: "비용과 물건은 승인하는 순간 나가요.",
    sent: "GM에게 부탁했어요 · 승인하면 돼요",
    did: { ok: "승인했어요", no: "거절했어요", cancel: "부탁을 취소했어요" },
    fail: "하지 못했어요 · 다시 해 주세요",
  },

  /* 거점창 */
  base: {
    title: "거점",
    pick: "누구로 지을까",
    at: (place: string) => `${place}의 시설`,
    away: "베이스캠프에 있는 대화방에서 열려요 — 시설은 베이스캠프마다 따로 지어요.",
    none: "이 베이스캠프에 지을 수 있는 시설이 없어요.",
    zero: "아직 안 지었어요",
    lvOf: (lv: number, max: number) => `${num(lv)} / ${num(max)}레벨`,
    lv: (lv: number) => `${num(lv)}레벨`,
    max: "최대",
    noEff: "효과 없음",
    row: { now: "지금", next: (lv: number) => (lv === 1 ? "지으면" : `다음 ${num(lv)}레벨`), cost: "비용", cond: "짓는 조건 · 누가", max: "최대 레벨" },
    news: (names: readonly string[]) => `새 진입 ${quoted(names)}`,
    /** mine = 자기 창에서 보는 글("내 돈") · GM이 보는 부탁 카드에는 안 붙여요 */
    cost: (items: readonly Count[], coin: number, coinN: string, mine = true) => [list(items), coin ? `${num(coin)}${coinN}${mine ? "(내 돈)" : ""}` : ""].filter((x) => x).join(" + ") || "없음",
    cond: { none: "없음", ok: "맞아요", no: "아직 안 맞아요" },
    who: { all: "누구나", gm: "GM 승인" },
    pay: "비용 내는 곳",
    from: { inv: "내 가방", box: "공동 창고" },
    build: "짓기",
    up: (lv: number) => `${num(lv)}레벨로 올리기`,
    ask: "GM에게 부탁하기",
    built: (n: string) => `${withJosa(n, "을/를")} 지었어요`,
    upped: (n: string, lv: number) => `${withJosa(n, "이/가")} ${num(lv)}레벨이 됐어요`,
    waiting: (who: string) => `${withJosa(who, "이/가")} 부탁해서 GM의 승인을 기다리고 있어요`,
    why: {
      lack: (from: "inv" | "box", x: readonly Lack[]) => `${from === "box" ? "공동 창고에" : "내 가방에"} ${x.map((i) => `${i.n} ${num(i.have)}/${num(i.need)}`).join(", ")} — 모자라요`,
      coin: (have: number, need: number, coinN: string) => `${withJosa(coinN, "이/가")} 모자라요 (${num(have)}/${num(need)})`,
      cond: "아직 지을 수 없어요",
      fac: (n: string, lv: number) => `${n} ${num(lv)}레벨부터 지을 수 있어요`,
      gone: "지금 지을 수 없는 시설이에요",
    },
    foot: "시설 효과는 이 베이스캠프에 있는 동안 걸려요.",
    footPay: "비용의 돈은 늘 내 돈으로 내고, 물건은 고른 한 곳에서 모두 내요.",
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
    ask: "GM에게 부탁하기",
    took: "꺼냈어요",
    did: "창고에 넣었어요",
    why: {
      camp: "베이스캠프 대화방에서만 넣고 빼요",
      nogive: "주고받을 수 없는 물건이라 넣을 수 없어요",
      quest: "진행 중인 퀘스트에 건네야 하는 물건이라 넣을 수 없어요",
      held: "교환을 기다리는 물건이에요",
    },
    empty: "창고가 비어 있어요.",
    emptyBag: "가방이 비어 있어요.",
    log: (n: number) => `기록 ${num(n)}`,
    logNone: "아직 넣고 뺀 기록이 없어요.",
    /** 기록 한 줄 — 누가 · 무엇을 */
    did1: (k: "put" | "take" | "pay", items: readonly Count[], fac: string) => (k === "pay" ? `${fac} 비용으로 ${withJosa(list(items), "을/를")} 썼어요` : `${withJosa(list(items), "을/를")} ${k === "put" ? "넣었어요" : "꺼냈어요"}`),
    day: (label: string) => label,
    foot: (take: "all" | "gm", where: "any" | "camp") => `꺼내기: ${take === "gm" ? "GM 승인" : "누구나"} · ${where === "camp" ? "베이스캠프에서만" : "어디서나"} 넣고 빼요. 넣고 뺀 기록은 늘 남아요.`,
  },

  /* 키우기창의 베이스캠프 칸(W7-①의 창에 더해요) */
  farm: {
    carry: "데리고 다니는 칸",
    camp: (place: string) => `${place}의 칸`,
    noCamp: { crop: "이 베이스캠프에는 아직 작물을 키우는 시설이 없어요.", ani: "이 베이스캠프에는 아직 가축을 키우는 시설이 없어요." },
    away: (x: readonly { place: string; n: number }[]) => x.map((a) => `${a.place}에 거둘 것 ${num(a.n)}칸`).join(" · "),
    foot: { crop: (base: number, plus: number) => `이곳의 작물 칸 = 기본 ${num(base)}칸${plus > 0 ? ` + 시설 ${num(plus)}칸` : plus < 0 ? ` − ${num(-plus)}칸` : ""}. 이 베이스캠프에 있을 때만 심고 거둬요.`, ani: (base: number) => `이곳의 가축 칸 = 기본 ${num(base)}칸. 이 베이스캠프에 있을 때만 넣고 거둬요.` },
  },
  /* 제작창 — 시설 진입으로 열었을 때 */
  craft: { only: (n: string) => `${n}에서 만드는 것만 보고 있어요.`, all: "모두 보기" },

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
