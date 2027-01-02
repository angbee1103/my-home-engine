/**
 * 흐름 블록의 카드(W4-③ · D6b 7장 · 시안 World-Cards "투표" · "퍼즐 입력" · "제한시간" · "이동 · 장소 · 시간" · "뽑기 · 엔딩") — 서버(블록 엔진)와 화면이 같은 모양을 써요.
 *
 * - 카드는 **겉**만 실어요: 그 줄을 읽는 사람 모두가 봐도 되는 것.
 *   - 익명 투표: 누가 무엇을 골랐나는 카드 어디에도 없어요(개수만 — GM도 · P4). 내 표는 읽는 문 · 답한 문으로 그 사람에게만 가요(Y57).
 *   - 퍼즐: 정답은 겉에 없고 GM 덧칸에만(Y58). 힌트는 나오는 때가 된 뒤에만 겉에 실려요.
 *   - 제한시간: 멈추는 플래그의 이름은 GM 덧칸에만(P2 · Y58).
 * - 메시지 종류(★): vote · puzzle · timer · ending · day · pause · send(W5-①) · mpc(W6-①) · quest · board(W6-②) · base · ask(W7-②) · letter · radio(W7-③) · gacha · skill(W7-⑤) · battle(W8-①) · info · handout(W10-①-가)(lib/world/keys.ts `FLOW_KINDS`).
 */
import type { FlowKind } from "./keys";
import { DEX, HAPPEN, SKILL } from "./limits";
import { HAND_OPEN, type HandOpen } from "./handouts";
import { readBattle, type BattleCard } from "./battleCard";
import { readHunt, type HuntCard } from "./huntCard";
import { readMutAsk, type MutAskCard } from "./mutCard";
import { readSparCard, type SparAskCard } from "./sparCard";
import { fitPut, type Shot } from "./fit";
import { readShown, type ShownCard } from "./runCards";

type Who = { id: string; n: string };
/** 투표 카드 — opts의 n = 블록의 후보 번호(캐릭터 투표면 그 캐릭터의 차례) · id = 캐릭터 투표의 캐릭터 */
export type VoteCard = {
  v: 1; t: "vote"; run: string; block: string; q: string;
  cand: "list" | "chars"; opts: { n: number; t: string; id?: string }[];
  open: boolean; abst: boolean; closeBy: "time" | "all" | "first";
  /** 후보마다 표 수 · 기권 수 · 낸 사람 수 · 낼 수 있는 사람(행동하는 전원) */
  tally: number[]; abstN: number; voted: number; voters: Who[];
  /** 공개 투표만: 누가 무엇을(-1 = 기권) — 익명이면 늘 빈 목록 */
  picks: { id: string; n: string; pick: number }[];
  /** 마감되는 때(시간 마감이 아니면 null) · 몇 번째 투표(동점이라 다시면 2부터) */
  ends: string | null; round: number;
  /** 기다림 / 정해짐 / 동점이라 GM이 정할 때까지 기다림 / 결과 없이 끝남 */
  st: "wait" | "done" | "gm" | "void";
  /** 정해진 후보(캐릭터 투표가 동점이면 여럿) · how = 어떻게 정해졌나 */
  win: number[]; how: "" | "votes" | "rand" | "gm" | "none";
};
/** 퍼즐 카드 — left = 남은 기회(무제한이면 null · 방이 같이) */
export type PuzzleCard = {
  v: 1; t: "puzzle"; run: string; block: string; q: string;
  tries: number; left: number | null; wrong: number;
  /** 힌트(나오는 때가 됐을 때만) · 나오기까지 더 틀려야 하는 수(힌트가 없거나 이미 나왔으면 0) */
  hint: string | null; hintIn: number;
  st: "wait" | "ok" | "fail" | "void";
  /** 맞힌 캐릭터 */
  by: Who | null;
};
/** 제한시간 시작 카드 */
export type TimerCard = {
  v: 1; t: "timer"; label: string; secs: number; ends: string; show: boolean; lock: boolean;
  /** 끝나기 몇 초 전에 화면이 알림 줄을 그리나(분 단위 120 · 초 단위 10 — 저장하지 않는 줄 · D11-W4-3 6장 5번) */
  warn: number;
  /** 도는 중 / 멈춤(플래그) / 끝남 / GM이 멈춤 · 바뀜(새 제한시간이 덮음) */
  st: "run" | "stop" | "end" | "void";
};
/** 엔딩 카드 — card = 목록 관리 › 엔딩의 카드 글 · extra = 이 장면에서 덧붙인 글 */
export type EndingCard = { v: 1; t: "ending"; name: string; /** 카드 그림(W9-②-나 — 옛 카드에는 없음) */ pic: string | null; fit?: Shot; card: string; extra: string; to: "room" | "presser" | "world"; who: Who[] } & ShownCard;
/** 일차 띠 — day = 새 일차(화면이 세계 설정의 표기로 그려요) */
export type DayCard = { v: 1; t: "day"; day: number };
/** 잠깐 멈춤 — 다음 줄을 sec초 뒤에 보여 줘요(dots = 그동안 "…") · 다 지나면 아무것도 안 그려요 */
export type PauseCard = { v: 1; t: "pause"; sec: number; dots: boolean };
/**
 * 떼어 보낼 사람 정하기([이동 · 방에서 정한 사람들] — W5-① · D11-W5-1 6장 6번 · "받을 사람 정하기"와 같은 틀) — place = 도착 장소 이름 · cands = 고를 수 있는 캐릭터(방에 든 살아 있는 사람)
 * sent = 떠난 사람(정해진 뒤) · st: 기다림 / 보냄 / 결과 없이 끝남
 */
export type SendCard = { v: 1; t: "send"; run: string; block: string; place: string; cands: Who[]; sent: Who[]; st: "wait" | "done" | "void" };
/**
 * MPC 창을 여는 카드([상점 열기] · [선물 받기] · 진입 종류 "상점" — W6-① · 시안 World-Cards "MPC 창 · 상점 · 선물") — mpc = MPC 번호 · name = 그 MPC 이름 ·
 * what = 상점 / 선물 · tab = 처음 보일 탭 · by = 블록을 누른 캐릭터(그 사람 화면에서 창이 바로 열려요 — 없으면 GM이 누름).
 * 카드에는 겉만(가격 · 재고 · 호감도는 창을 여는 문이 그 사람 몫만 — Y86 · Y90). 누가 · 언제까지 쓰나는 서버가 사고팔 때마다 봐요(D11-W6-1 2장 ③)
 */
export type MpcCard = { v: 1; t: "mpc"; mpc: string; name: string; what: "shop" | "gift" | "edu" | "quest"; tab: "buy" | "sell" | "gift" | "edu" | "quest"; by: string | null };
/**
 * 퀘스트를 받음 · 완료(W6-② · 시안 World-Cards `sQuest`) — 방 모두가 보는 것만: 이름 · 받은 캐릭터 · 완수 조건의 글 · 보상(물건 · 화폐 · 효과).
 * 진행도 · 호감도 보상 · 초대는 안 실어요(그 캐릭터의 주인 · GM 쪽만 — P5 · Y100)
 */
export type QuestCard = { v: 1; t: "quest"; st: "got" | "done"; name: string; who: Who[]; goals: string[]; rew: string[] };
/** 게시판을 여는 카드([게시판 열기] — W6-②) — place = 카드가 생긴 때의 방의 장소(방이 떠나면 이 카드로는 못 받아요 — Y94) · by = 블록을 누른 캐릭터 */
export type BoardCard = { v: 1; t: "board"; board: string; name: string; place: string; by: string | null };
/** 시설을 여는 카드(진입 종류 "시설" — W7-②) — what = 열리는 창(그 시설의 제작 / 키우기 / 거점) · lv = 누른 때의 레벨 · by = 누른 캐릭터(그 사람 화면에서 바로 열려요) */
export type BaseCard = { v: 1; t: "base"; fac: string; name: string; lv: number; what: "craft" | "farm" | "base"; by: string | null };
/**
 * GM의 승인을 기다리는 부탁(W7-② · D11-W7-2 2장 ②) — build = 시설 짓기(n = 되려는 레벨 · 방 모두에게) / take = 공동 창고에서 꺼내기(n = 개수 · 부탁한 캐릭터와 GM 쪽에게만 간 줄 — Y113).
 * 비용 · 어디서 내는지는 GM 덧칸에만(겉에 안 실어요). st: 기다림 / 승인 / 거절 / 부탁한 사람이 취소 / 저절로 취소(방을 떠남 · 그사이 다른 사람이 지음 …)
 */
export type AskCard = { v: 1; t: "ask"; what: "build" | "take"; who: Who; name: string; n: number; st: "wait" | "ok" | "no" | "cancel" | "void" };
/** 편지가 바로 도착함([편지] 블록 — W7-③ · 받은 캐릭터와 GM 쪽에게만 간 줄) — body = 앞부분만(나머지는 편지창에서) · att = 같이 온 것의 글 */
export type LetterCard = { v: 1; t: "letter"; from: string; to: Who; body: string; more: boolean; att: string };
/**
 * 무전(W7-③ · 시안 World-Cards) — dir: in 받는 방 / out 보낸 방 · room = 상대 방의 이름(모두가 볼 수 있는 방일 때만 — 아니면 kind로 "비공개 대화방" · "다른 곳" · Y128)
 * text = 그 방에 보이는 글(지지직이면 받는 방은 가린 글 — 원래 글은 GM 덧칸에만 · Y130) · fx = 지지직 연출
 */
export type RadioCard = { v: 1; t: "radio"; dir: "in" | "out"; who: Who; room: string; kind: "open" | "closed" | "hidden"; text: string; fx: boolean };
/** 뽑기 표의 한 줄 — n = 물건(분류 전체면 "○○ 가운데 하나") · c = 개수 · r · k = 희귀도의 이름과 색 · p = % */
export type GachaRate = { n: string; c: number; r: string; k: string; p: number };
/**
 * 뽑기(W7-⑤ · 시안 World-Cards "뽑기" · D11-W7-4 2장 ④) — 방 모두가 보는 것만: 표 이름 · 확률 · 비용 · 누가 뽑을 수 있나 · 결과.
 * st: open 비용이 있어서 본인이 눌러 뽑는 카드 / done 결과(보상이면 바로). who = 뽑을 수 있는 사람(done이면 뽑은 사람 하나) · n = 한 번 누를 때 뽑는 수 · place = 카드가 생긴 때의 방의 장소(방이 떠나면 못 뽑아요) ·
 * sure = 천장(N번 안에 그 희귀도 이상 — 남은 수는 그 사람과 GM 쪽에게만 문으로) · rows = 결과(t = 같은 것이 나온 수) · fx = 상자가 열리는 연출
 */
export type GachaCard = {
  v: 1; t: "gacha"; st: "open" | "done"; table: string; name: string; n: number; place: string; who: Who[]; cost: string; sure: { n: number; r: string } | null;
  rates: GachaRate[]; rows: { n: string; c: number; r: string; k: string; t: number }[]; fx: boolean;
};
/**
 * 스킬을 씀(W7-⑤ · 시안 World-Cards · 확정 2026-12-24) — pic = 그 스킬의 그림(주인이 넣은 것 · 없으면 null).
 * 글은 head 세계의 대사(이름을 넣은 뒤) → say 주인의 대사 → desc 설명 → fx 바뀐 것(사람마다 한 줄). 빈 것은 안 그려요. head가 없으면(옛 카드) 줄의 글로
 */
export type SkillCard = { v: 1; t: "skill"; who: Who; name: string; pic: string | null; fit?: Shot; head: string; say: string; desc: string; fx: string[] };
/**
 * 정보 · 핸드아웃(W10-①-가 · 시안 World-Cards 5번 · D11-W10-1) — 정보와 비밀 아닌 핸드아웃은 방 전체에, 비밀 핸드아웃(sec)은 받은 사람 · GM 쪽에게만 가는 줄에 실려요(남에게는 줄도 없음 — Y216).
 * how = 공개 방법(화면의 설명) · self = 본인 공개가 켜진 핸드아웃 · shown = 받은 사람이 스스로 공개한 카드(방 전체)
 */
export type InfoCard = { v: 1; t: "info"; name: string; body: string; who: Who[] };
export type HandCard = { v: 1; t: "handout"; id: string; name: string; body: string; pic: string | null; fit?: Shot; sec: boolean; how: HandOpen; self: boolean; shown: boolean; who: Who[] };
export type FlowCard = InfoCard | HandCard | VoteCard | PuzzleCard | TimerCard | EndingCard | DayCard | PauseCard | SendCard | MpcCard | QuestCard | BoardCard | BaseCard | AskCard | LetterCard | RadioCard | GachaCard | SkillCard | BattleCard | HuntCard | MutAskCard | SparAskCard;

const obj = (x: unknown): Record<string, unknown> | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null);
const str = (x: unknown, max = 400): string => (typeof x === "string" ? x.slice(0, max) : "");
const num = (x: unknown, d = 0): number => (typeof x === "number" && Number.isFinite(x) ? x : d);
const nums = (x: unknown): number[] => (Array.isArray(x) ? x.slice(0, 60).filter((n): n is number => typeof n === "number" && Number.isFinite(n)) : []);
const who = (x: unknown): Who | null => {
  const o = obj(x);
  return o && typeof o.id === "string" ? { id: str(o.id, 80), n: str(o.n, 40) } : null;
};
const whos = (x: unknown): Who[] => (Array.isArray(x) ? x.slice(0, 60).map(who).filter((y): y is Who => y !== null) : []);
const one = <T extends string>(x: unknown, list: readonly T[], d: T): T => ((list as readonly unknown[]).includes(x) ? (x as T) : d);

/** 저장된 · 채널로 온 흐름 카드를 읽어요 — 그 줄의 종류와 카드의 t가 맞을 때만(모르는 모양이면 null — 화면은 "볼 수 없는 카드" 한 줄) */
export function readFlow(kind: string, raw: unknown): FlowCard | null {
  const c = obj(raw);
  if (!c || c.v !== 1 || c.t !== kind) return null;
  switch (kind as FlowKind) {
    case "vote":
      return {
        v: 1, t: "vote", run: str(c.run, 80), block: str(c.block, 80), q: str(c.q, 200), cand: c.cand === "chars" ? "chars" : "list",
        opts: (Array.isArray(c.opts) ? c.opts : []).slice(0, 60).map(obj).filter((o): o is Record<string, unknown> => !!o && typeof o.n === "number").map((o) => ({ n: o.n as number, t: str(o.t, 60), ...(typeof o.id === "string" ? { id: str(o.id, 80) } : {}) })),
        open: c.open === true, abst: c.abst === true, closeBy: one(c.closeBy, ["time", "all", "first"] as const, "time"),
        tally: nums(c.tally), abstN: num(c.abstN), voted: num(c.voted), voters: whos(c.voters),
        picks: c.open === true ? (Array.isArray(c.picks) ? c.picks : []).slice(0, 60).map((x) => ({ ...(who(x) ?? { id: "", n: "" }), pick: num(obj(x)?.pick, -1) })).filter((x) => x.id) : [],
        ends: typeof c.ends === "string" ? c.ends : null, round: num(c.round, 1), st: one(c.st, ["wait", "done", "gm", "void"] as const, "void"),
        win: nums(c.win), how: one(c.how, ["", "votes", "rand", "gm", "none"] as const, ""),
      };
    case "puzzle":
      return {
        v: 1, t: "puzzle", run: str(c.run, 80), block: str(c.block, 80), q: str(c.q, 200), tries: num(c.tries), left: c.left === null ? null : num(c.left), wrong: num(c.wrong),
        hint: typeof c.hint === "string" ? str(c.hint, 200) : null, hintIn: num(c.hintIn), st: one(c.st, ["wait", "ok", "fail", "void"] as const, "void"), by: who(c.by),
      };
    case "timer":
      return {
        v: 1, t: "timer", label: str(c.label, 40), secs: num(c.secs), ends: str(c.ends, 40), show: c.show === true, lock: c.lock === true, warn: num(c.warn, 120),
        st: one(c.st, ["run", "stop", "end", "void"] as const, "void"),
      };
    case "ending":
      return { v: 1, t: "ending", name: str(c.name, 40), pic: typeof c.pic === "string" ? str(c.pic, 120) : null, ...fitPut(c.fit), ...readShown(c), card: str(c.card, 2000), extra: str(c.extra, 2000), to: one(c.to, ["room", "presser", "world"] as const, "room"), who: whos(c.who) };
    case "day":
      return { v: 1, t: "day", day: Math.max(1, Math.floor(num(c.day, 1))) };
    case "pause":
      return { v: 1, t: "pause", sec: Math.min(60, Math.max(0, num(c.sec))), dots: c.dots !== false };
    case "send":
      return { v: 1, t: "send", run: str(c.run, 80), block: str(c.block, 80), place: str(c.place, 40), cands: whos(c.cands), sent: whos(c.sent), st: one(c.st, ["wait", "done", "void"] as const, "void") };
    case "mpc":
      return { v: 1, t: "mpc", mpc: str(c.mpc, 80), name: str(c.name, 40), what: one(c.what, ["shop", "gift", "edu", "quest"] as const, "shop"), tab: one(c.tab, ["buy", "sell", "gift", "edu", "quest"] as const, "buy"), by: typeof c.by === "string" ? str(c.by, 80) : null };
    case "quest": {
      const texts = (x: unknown): string[] => (Array.isArray(x) ? x.slice(0, 40).map((y) => str(y, 80)).filter((y) => y) : []);
      return { v: 1, t: "quest", st: c.st === "done" ? "done" : "got", name: str(c.name, 40), who: whos(c.who), goals: texts(c.goals), rew: texts(c.rew) };
    }
    case "board":
      return { v: 1, t: "board", board: str(c.board, 80), name: str(c.name, 20), place: str(c.place, 80), by: typeof c.by === "string" ? str(c.by, 80) : null };
    case "base":
      return { v: 1, t: "base", fac: str(c.fac, 80), name: str(c.name, 40), lv: num(c.lv), what: one(c.what, ["craft", "farm", "base"] as const, "base"), by: typeof c.by === "string" ? str(c.by, 80) : null };
    case "ask": {
      const w = who(c.who);
      return w ? { v: 1, t: "ask", what: c.what === "take" ? "take" : "build", who: w, name: str(c.name, 40), n: num(c.n, 1), st: one(c.st, ["wait", "ok", "no", "cancel", "void"] as const, "void") } : null;
    }
    case "letter": {
      const w = who(c.to);
      return w ? { v: 1, t: "letter", from: str(c.from, 60), to: w, body: str(c.body, 400), more: c.more === true, att: str(c.att, 80) } : null;
    }
    case "radio": {
      const w = who(c.who);
      const kind = one(c.kind, ["open", "closed", "hidden"] as const, "hidden");
      return w ? { v: 1, t: "radio", dir: c.dir === "out" ? "out" : "in", who: w, room: kind === "open" ? str(c.room, 40) : "", kind, text: str(c.text, 200), fx: c.fx === true } : null;
    }
    case "gacha": {
      const list = (x: unknown, max: number): Record<string, unknown>[] => (Array.isArray(x) ? x.slice(0, max).map(obj).filter((o): o is Record<string, unknown> => !!o) : []);
      const row = (o: Record<string, unknown>) => ({ n: str(o.n, 40), c: num(o.c, 1), r: str(o.r, 20), k: str(o.k, 12) });
      const s = obj(c.sure);
      return {
        v: 1, t: "gacha", st: c.st === "open" ? "open" : "done", table: str(c.table, 80), name: str(c.name, 40), n: Math.max(1, num(c.n, 1)), place: str(c.place, 80), who: whos(c.who), cost: str(c.cost, 60),
        sure: s && typeof s.r === "string" ? { n: num(s.n, 1), r: str(s.r, 20) } : null, rates: list(c.rates, 40).map((o) => ({ ...row(o), p: num(o.p) })), rows: list(c.rows, 99).map((o) => ({ ...row(o), t: Math.max(1, num(o.t, 1)) })), fx: c.fx === true,
      };
    }
    case "skill": {
      const w = who(c.who);
      return w ? { v: 1, t: "skill", who: w, name: str(c.name, 40), pic: typeof c.pic === "string" ? str(c.pic, 120) : null, ...fitPut(c.fit), head: str(c.head, 200), say: str(c.say, SKILL.say * 2), desc: str(c.desc, SKILL.desc * 2), fx: (Array.isArray(c.fx) ? c.fx : []).slice(0, 60).map((x) => str(x, 300)).filter((x) => x) } : null;
    }
    case "info":
      return { v: 1, t: "info", name: str(c.name, 80), body: str(c.body, HAPPEN.body * 2), who: whos(c.who) };
    case "handout":
      return {
        v: 1, t: "handout", id: str(c.id, 120), name: str(c.name, 80), body: str(c.body, DEX.body * 2), pic: typeof c.pic === "string" ? str(c.pic, 120) : null, ...fitPut(c.fit),
        sec: c.sec !== false, how: one(c.how, HAND_OPEN, "never"), self: c.self === true, shown: c.shown === true, who: whos(c.who),
      };
    case "battle":
      return readBattle(c);
    case "hunt":
      return readHunt(c);
    case "mutask":
      return readMutAsk(c);
    case "sparask":
      return readSparCard(c);
    default:
      return null;
  }
}
