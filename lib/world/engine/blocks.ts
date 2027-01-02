/**
 * 블록 · 진입의 모양과 읽기(W4-① · D6b 5-2 · 5-3 · 22장 B — 시안 World-Blocks `BT`의 열쇠 그대로 · D11 13-3).
 *
 * - 블록 = { id, t, v: {…}, br: [{ k, ch: [블록…] }] }. 진입 하나의 블록은 **나무 모양 한 묶음**으로 저장해요(D6b 17장 1번).
 * - 블록 종류 27가지의 열쇠는 배포 뒤 못 바꿔요. 이 엔진이 지금 돌리는 것은 `BLOCKS_ON`이고, 나머지는 "아무 일도 안 하는 자리"로 지나가요(D6b 8-2 · 15-3).
 * - 읽기(readEntry · readBlocks)는 저장 · 붙여넣기 · 세계관 파일 · 백업이 다 지나는 문이에요. 모르는 칸은 떨어져 나가고, 틀린 값은 처음 값이 돼요.
 */
import { ENTRY_KINDS, ROLL_KINDS, type EntryKind, type RollKind } from "../keys";
import { ENTRY_LIMITS as L, FLOW as FL, HAPPEN as H } from "../limits";
import { isClock } from "../letters";
import { fitPut, type Shot } from "../fit";
import { isEffect } from "./effects";
import type { Effect } from "./types";
import { readDie, type Die } from "../rollRules";
import { lineText } from "../text-clean";
import { readCond, readConds, type Cond } from "./cond";

/** 블록 종류 27(★ 시안 `BT`의 차례) */
export const BLOCK_KINDS = [
  "text", "choice", "rand",
  "roll", "prob", "cond", "vote", "puzzle",
  "battle", "effect", "gain", "lose", "move", "quest", "shop", "board", "edu", "gift", "flag", "letter", "bgm", "draw",
  "timer", "time", "ending", "pause", "end",
] as const;
export type BlockKind = (typeof BLOCK_KINDS)[number];
/** 이 엔진이 지금 돌리는 블록(묶음마다 더해요 — 빠짐 검사의 목록은 tests/world/feature/cover.ts) */
export const BLOCKS_ON: readonly BlockKind[] = ["text", "choice", "rand", "roll", "prob", "cond", "end", "effect", "gain", "lose", "flag", "bgm", "vote", "puzzle", "timer", "time", "ending", "pause", "move", "shop", "gift", "quest", "board", "edu", "letter", "draw", "battle"];
/**
 * 칸은 읽고 검사하지만 아직 안 돌리는 블록(W4-② — 그 블록이 부르는 시스템이 생기는 묶음에서 돌아요 · D11-W4-2 2장 ①).
 * 흐름에서는 아무 일도 안 하고 지나가요(GM에게만 한 줄).
 */
export const BLOCKS_LATER: readonly BlockKind[] = [];
/** 갈림길의 갈래 열쇠(★) — 선택지 · 확률은 번호("0" …) + 확률의 "rest"(나머지) */
export const ROLL_BRANCHES = ["ok", "fail", "great", "fumble"] as const;
export type RollBranch = (typeof ROLL_BRANCHES)[number];
export const COND_BRANCHES = ["yes", "no"] as const;
/** 전투의 갈래(★ — 시안 "이기면 · 지면 · 도주하면") */
export const BATTLE_BRANCHES = ["win", "lose", "flee"] as const;
export const PROB_REST = "rest";
/** 투표가 "이 방의 캐릭터"일 때 하나뿐인 갈래 — "뽑힌 캐릭터에게"(★ · 시안 `brInit`) */
export const VOTE_PICKED = "picked";
/** 퍼즐 입력의 갈래 — 맞히면 / 틀리면(★) */
export const PUZZLE_BRANCHES = ["ok", "fail"] as const;
/** 제한시간의 갈래 — "끝나면 (나중에)"(★) */
export const TIMER_AFTER = "after";

/** 한 번만 실행: 아니요 / 캐릭터마다 / 대화방마다 / 세계 전체 */
export const ONCE = ["no", "char", "room", "world"] as const;
export type Once = (typeof ONCE)[number];
/** 말하는 이: 시스템 계정 / MPC(+ 표정) / 이름 직접 쓰기 */
export const SPEAKS = ["acct", "mpc", "name"] as const;
/** 보이는 대상: 모두 / 누른 사람 / 판정한 사람 / 판정 결과가 이 갈래인 사람 / 조건에 맞는 사람(플래그 · 아이템 · 특성) */
export const SEES = ["all", "presser", "roller", "branch", "cond"] as const;
export type Sees = (typeof SEES)[number];
export const TW = ["flag", "item", "trait"] as const;
export type Tw = (typeof TW)[number];
/** 글 조각 — 굵게 · 색(테마 색 넷 가운데 — 태그를 받지 않아요 · D11-W4-1 12장 6번) */
export const RICH_COLORS = ["point", "ink", "face", "bg"] as const;
export type RichColor = (typeof RICH_COLORS)[number];
export type Rich = { t: string; b?: true; c?: RichColor };
export type Speak = { who: (typeof SPEAKS)[number]; mpc: string; face: string; wname: string };
export type Aim = { to: Sees; tw: Tw; twn: string };
/**
 * 받는 사람 · 대상 다섯(★ 시안 `WHO5` · D6b 22장 C): 누른 사람 / 같은 방 전원 / 방에서 정한 사람 / 판정 결과가 이 갈래인 사람 / 조건에 맞는 사람.
 * "같은 방 전원" = 받는 전원(그 순간 방에 든 살아 있는 캐릭터 · 다른 방에 묶여 있어도 받음 — D11 6장)
 */
export const WHO5 = ["presser", "room", "picked", "branch", "cond"] as const;
export type Who5 = (typeof WHO5)[number];
export type Target = { who: Who5; /** 적는 열쇠가 to인 블록(얻기 · 퀘스트 · 편지 · 뽑기)은 그 열쇠도 같이 — 읽은 것을 다시 저장해도 받는 사람이 그대로예요 */ to?: Who5; tw: Tw; twn: string };
/** 개수 칸 — "3" · "1d3" · "2d6+1"(사람마다 따로 굴려요) */
export type { Amt } from "./types";
import type { Amt } from "./types";

type Common = { memo: string; once: Once };
/** 글 · 엔딩에 덧붙인 그림이나 영상(W9-④) — 둘 가운데 하나만. pic_fit = 그림의 맞춤 · clip = 영상(원본의 크기까지) */
export type Shown = { pic: string | null; pic_fit?: Shot; clip: { file: string; w: number; h: number } | null };
export type TextV = Common & Speak & Aim & { body: Rich[]; dest: "room" | "all" } & Shown;
export type ChoiceV = Common & { q: string; opts: { t: string; c: Cond | null }[]; who: "presser" | "major"; hideMode: "hide" | "lock"; lockMsg: string; lim: number; limU: "s" | "m"; tdef: number };
export type RandV = Common & Speak & Aim & { list: { t: string; w: number }[] };
export type RollV = Common & {
  kind: RollKind; stat: string; dc: number; dice: Die | null; who: "presser" | "picked" | "each" | "coop"; coop: number; rule: "any" | "half" | "all"; hide: boolean; hmsg: string; crit: boolean;
};
export type ProbV = Common & { rows: { p: number }[] };
export type CondV = Common & Cond;
/* ── 일어나는 일(W4-② · D6b 22장 B + D11 13-3 — 열쇠는 시안 `BT` 그대로) ── */
/** [효과] — 효과 줄은 목록 관리와 같은 한 줄(D6b 5-6 · 자리 규칙은 퀘스트 보상과 같게 — D11-W4-2 6장 1번). 줄의 대상은 늘 "나"(= 받는 캐릭터) */
export type EffectBV = Common & { list: Effect[] } & Target;
export const GAIN_KINDS = ["item", "explore", "coin", "info", "recipe", "handout", "pet", "act"] as const;
export type GainKind = (typeof GAIN_KINDS)[number];
export type GainV = Common & { kind: GainKind; name: string; title: string; body: string; cnt: Amt; rare: boolean } & Target;
/** name = 아이템 번호 · 행동 횟수면 그 종류(ACTS — 얻기도 같아요 · W9-⑤-나 확인 고침) */
export const LOSE_KINDS = ["item", "coin", "act"] as const;
export type LoseV = Common & { kind: (typeof LOSE_KINDS)[number]; name: string; cnt: Amt } & Target;
/** [플래그] — to = 범위가 "그 캐릭터만"일 때 누구 것을(D11 7장 13번 — 방에서 정한 사람은 없어요) */
export const FLAG_TO = ["presser", "room", "branch", "cond"] as const;
export type FlagV = Common & { name: string; on: boolean; to: (typeof FLAG_TO)[number]; tw: Tw; twn: string };
/** [브금 바꾸기] — yt · list = 유튜브 영상 · 플리 번호(주소는 저장 안 함 — D5 11장 11번) */
export const BGM_MODES = ["set", "world", "off"] as const;
export type BgmV = Common & { mode: (typeof BGM_MODES)[number]; yt: string; list: string; title: string; scope: "room" | "world"; fade: "now" | "slow" };
/* ── 흐름 블록(W4-③ · D6b 22장 B — 열쇠는 시안 `BT`를 영어로 · D11-W4-3 3장) ── */
/** [투표] — cand: 직접 쓴 항목 / 이 방의 캐릭터 · tie: 무작위 / 다시 투표 / GM이 정함 · closeBy: 시간 / 모두 투표하면 / 둘 중 먼저 · close = 분 */
export type VoteV = Common & { q: string; cand: "list" | "chars"; opts: string[]; tie: "rand" | "again" | "gm"; open: boolean; abst: boolean; closeBy: "time" | "all" | "first"; close: number };
/** [퍼즐 입력] — tries 0 = 무제한 · hintWhen: 처음부터 / N번 틀린 뒤 */
export type PuzzleV = Common & { q: string; ans: string[]; tries: number; hint: string; hintWhen: "start" | "after"; hintN: number };
/** [제한시간] — stop: 끝까지 감 / 플래그가 켜지면(stopFlag) */
export type TimerV = Common & { label: string; min: number; minU: "s" | "m"; show: boolean; lock: boolean; stop: "run" | "flag"; stopFlag: string };
/** [시간 넘기기] — 일차 +1 / 다음 시간대 / 정한 시간대로(tod) · 잠자기로 치기 · 알림 문구({일차} {시간대}) */
export type TimeV = Common & { mode: "day" | "next" | "set"; tod: string; sleep: boolean; msg: string };
/** [엔딩] — name = 목록 관리 › 엔딩의 번호 · body · pic = 이 장면에서 덧붙이는 글 · 그림 · to = 받는 사람(누구의 본 엔딩에 들어가나) */
export type EndingV = Common & { name: string; body: string; to: "room" | "presser" | "world" } & Shown;
/** [잠깐 멈춤] — 초 · "…" 점 표시 */
export type PauseV = Common & { sec: number; dots: boolean };
/* 칸 읽기 · 검사만(도는 것은 그 시스템의 묶음) */
export type BattleV = Common & { foes: { n: string; c: Amt }[]; fstat: string; fdc: number; intro: string };
export const MOVE_WHO = ["room", "split", "presser", "branch"] as const;
export type MoveV = Common & { place: string; who: (typeof MOVE_WHO)[number] };
export type QuestV = Common & { mode: "give" | "done"; quest: string } & Target;
export type ShopV = Common & { shop: string; tab: "buy" | "sell" };
/** fac = 진입 종류 "시설"의 끝에 엔진이 이어 붙인 것(그 시설의 창 — W7-② · 저장된 블록에서는 안 읽어요) */
export type BoardV = Common & { board: string; fac?: string };
/** quest = MPC 진입이 끝에 저절로 붙이는 "퀘스트 탭으로 열기"(W6-② — 저장된 블록에는 없는 칸이라 읽을 때 떨어져요) */
export type MpcV = Common & { mpc: string; quest?: true };
/** [편지](W7-③) — from = 보내는 MPC · 도착: by "wait"면 wait시간 뒤(0 = 바로) · "at"이면 그다음에 오는 그 시각(실제 시간 "HH:MM" — 2026-12-23에 더함) */
export type LetterV = Common & { from: string; body: string; item: string; icnt: Amt; by: "wait" | "at"; wait: number; at: string } & Target;
export type DrawV = Common & { table: string; n: number } & Target;
export type Branch = { k: string; ch: Block[] };
type B<T extends BlockKind, V> = { id: string; t: T; v: V; br: Branch[] };
export type Block =
  | B<"text", TextV>
  | B<"choice", ChoiceV>
  | B<"rand", RandV>
  | B<"roll", RollV>
  | B<"prob", ProbV>
  | B<"cond", CondV>
  | B<"end", Common>
  | B<"effect", EffectBV>
  | B<"gain", GainV>
  | B<"lose", LoseV>
  | B<"flag", FlagV>
  | B<"bgm", BgmV>
  | B<"battle", BattleV>
  | B<"move", MoveV>
  | B<"quest", QuestV>
  | B<"shop", ShopV>
  | B<"board", BoardV>
  | B<"edu" | "gift", MpcV>
  | B<"letter", LetterV>
  | B<"draw", DrawV>
  | B<"vote", VoteV>
  | B<"puzzle", PuzzleV>
  | B<"timer", TimerV>
  | B<"time", TimeV>
  | B<"ending", EndingV>
  | B<"pause", PauseV>;

/** 진입(D6b 5-2 · 22장 B 진입 줄) — place = 장소의 번호(장소가 생기는 W5 전에는 늘 null) */
export type Entry = {
  id: string; place: string | null; name: string; kind: EntryKind; open: string;
  conds: Cond[]; hide: "hide" | "lock"; lock: string;
  cnt: "none" | "n" | "daily"; cntBy: "char" | "room" | "world"; cntN: number; dayBase: "real" | "day";
  tod: string; act: string; actN: number; noGift: boolean; ord: number; blocks: Block[]; rev: number;
  /** 덜 채움(W9-④) — 노는 화면에는 없는 진입이에요(GM에게도) */
  draft: boolean;
};

const ID = /^[A-Za-z0-9_-]{1,64}$/;
/** 보이지 않는 조작 글자(줄바꿈 · 탭은 남김 — text-clean.ts와 같은 글자) */
const CTRL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
const obj = (x: unknown): Record<string, unknown> => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const one = <T extends string>(x: unknown, list: readonly T[], d: T): T => ((list as readonly unknown[]).includes(x) ? (x as T) : d);
const int = (x: unknown, lo: number, hi: number, d: number): number => (typeof x === "number" && Number.isInteger(x) && x >= lo && x <= hi ? x : d);
const text = (x: unknown, max: number): string => (typeof x === "string" ? (lineText(x, max) ?? lineText(x.slice(0, max), max) ?? "") : "");
const id = (x: unknown): string => (typeof x === "string" && ID.test(x) ? x : "");

/** 글 블록의 내용 — 조각 목록(굵게 · 색). 옛 모양(그냥 글)도 받아요 */
export function readRich(raw: unknown): Rich[] {
  if (typeof raw === "string") return raw ? [{ t: raw.slice(0, L.body) }] : [];
  if (!Array.isArray(raw)) return [];
  let left = L.body;
  const out: Rich[] = [];
  for (const x of raw.slice(0, L.runs)) {
    const r = obj(x);
    if (typeof r.t !== "string" || !r.t || left <= 0) continue;
    const t = r.t.replace(/\r\n?/g, "\n").replace(CTRL, "").slice(0, left);
    if (!t) continue;
    left -= t.length;
    out.push({ t, ...(r.b === true ? { b: true as const } : {}), ...((RICH_COLORS as readonly unknown[]).includes(r.c) ? { c: r.c as RichColor } : {}) });
  }
  return out;
}
export const richText = (r: readonly Rich[]): string => r.map((x) => x.t).join("");

const common = (v: Record<string, unknown>): Common => ({ memo: text(v.memo, L.memo), once: one(v.once, ONCE, "no") });
const speak = (v: Record<string, unknown>, d: Speak["who"]): Speak => ({ who: one(v.who, SPEAKS, d), mpc: id(v.mpc), face: text(v.face, 20), wname: text(v.wname, L.wname) });
const aim = (v: Record<string, unknown>, key: "to"): Aim => ({ to: one(v[key], SEES, "all"), tw: one(v.tw, TW, "flag"), twn: id(v.twn) });
/** to로 적는 블록에 who만 있는 것 = 예전에 읽은 채로 저장된 것(백업 되살리기 · 도는 흐름의 사본) */
const target = (v: Record<string, unknown>, key: "to" | "who"): Target => {
  const who = one(v[key] ?? v.who, WHO5, "presser");
  return { who, ...(key === "to" ? { to: who } : {}), tw: one(v.tw, TW, "flag"), twn: id(v.twn) };
};

const AMT = /^\s*(\d{1,6})\s*$|^\s*(\d{1,2})?\s*[dD]\s*(\d{1,3})\s*(?:([+-])\s*(\d{1,4}))?\s*$/;
/** 개수 칸 읽기 — 숫자 또는 주사위(1d3 · 2d6+1). 틀리면 null */
export function readAmt(raw: unknown, max: number = H.cnt): Amt | null {
  if (typeof raw === "number") return Number.isInteger(raw) && raw >= 0 && raw <= max ? { n: raw, m: 0, add: 0 } : null;
  if (raw && typeof raw === "object") {
    const o = raw as Record<string, unknown>;
    return readAmt(o.m ? `${String(o.n)}d${String(o.m)}${Number(o.add) ? (Number(o.add) > 0 ? `+${String(o.add)}` : String(o.add)) : ""}` : o.n, max);
  }
  const t = typeof raw === "string" ? AMT.exec(raw) : null;
  if (!t) return null;
  if (t[1] !== undefined) {
    const n = Number(t[1]);
    return n <= max ? { n, m: 0, add: 0 } : null;
  }
  const n = t[2] ? Number(t[2]) : 1;
  const m = Number(t[3]);
  const add = t[5] ? Number(t[5]) * (t[4] === "-" ? -1 : 1) : 0;
  if (n < 1 || n > H.dice.n || m < 2 || m > H.dice.m || Math.abs(add) > H.dice.add || n * m + add > max) return null;
  return { n, m, add };
}
/** 개수 칸을 글로(편집기 · 카드) — "3" · "1d3" · "2d6+1" */
export const amtText = (a: Amt): string => (a.m ? `${a.n}d${a.m}${a.add ? (a.add > 0 ? `+${a.add}` : String(a.add)) : ""}` : String(a.n));
const amt = (x: unknown, max: number = H.cnt, d = 1): Amt => readAmt(x, max) ?? { n: d, m: 0, add: 0 };
/** 효과 줄 — 모양만 봐요(종류 · 크기). 세계의 스탯 · 켠 상태와 맞는지는 엔진이 돌 때 그 세계로 다시 봐요(validEffect) */
export function readEffects(raw: unknown): Effect[] {
  if (!Array.isArray(raw)) return [];
  const out: Effect[] = [];
  for (const x of raw.slice(0, H.effects)) {
    const r = obj(x);
    if (!isEffect(r.k)) continue;
    const s = JSON.stringify(r);
    if (s.length > 2000) continue;
    out.push({ ...(JSON.parse(s) as Effect), tg: "me" });
  }
  return out;
}
/** 덧붙인 그림 · 영상 — 영상이 있으면 영상만 */
const shownOf = (v: Record<string, unknown>): Shown => {
  const c = obj(v.clip);
  const file = id(c.file);
  if (file) return { pic: null, clip: { file, w: int(c.w, 0, 100_000, 0), h: int(c.h, 0, 100_000, 0) } };
  const pic = id(v.pic) || null;
  const { fit } = pic ? fitPut(v.pic_fit) : {};
  return { pic, clip: null, ...(fit ? { pic_fit: fit } : {}) };
};
/** 유튜브 번호 — 영상 11자 · 플리 10 ~ 64자(lib/media/youtube.ts와 같은 모양) */
const ytId = (x: unknown): string => (typeof x === "string" && /^[A-Za-z0-9_-]{11}$/.test(x) ? x : "");
const listId = (x: unknown): string => (typeof x === "string" && /^[A-Za-z0-9_-]{10,64}$/.test(x) ? x : "");

/** 블록 하나의 값(v)을 종류마다 읽어요 */
function readV(t: BlockKind, raw: unknown): Block["v"] {
  const v = obj(raw);
  const c = common(v);
  switch (t) {
    case "text":
      return { ...c, ...speak(v, "acct"), ...aim(v, "to"), body: readRich(v.body), dest: v.dest === "all" ? "all" : "room", ...shownOf(v) } satisfies TextV;
    case "choice": {
      const opts = (Array.isArray(v.opts) ? v.opts : []).slice(0, L.opts.max).map((o) => {
        const r = obj(o);
        const cond = r.c ? readCond(r.c) : null;
        return { t: text(r.t, L.opt), c: cond && cond.what === "flag" ? cond : null };
      });
      return {
        ...c, q: text(v.q, L.q), opts, who: v.who === "major" ? "major" : "presser", hideMode: v.hideMode === "lock" ? "lock" : "hide", lockMsg: text(v.lockMsg, L.lock),
        lim: int(v.lim, L.lim.min, L.lim.max, 0), limU: v.limU === "s" ? "s" : "m", tdef: int(v.tdef, 0, L.opts.max - 1, 0),
      } satisfies ChoiceV;
    }
    case "rand":
      return {
        ...c, ...speak(v, "mpc"), ...aim(v, "to"),
        list: (Array.isArray(v.list) ? v.list : []).slice(0, L.lines.max).map((x) => ({ t: text(obj(x).t, L.line), w: int(obj(x).w, L.weight.min, L.weight.max, 1) })).filter((x) => x.t),
      } satisfies RandV;
    case "roll":
      return {
        ...c, kind: one(v.kind, ROLL_KINDS, "search"), stat: id(v.stat), dc: int(v.dc, L.dc.min, L.dc.max, 8), dice: v.dice === "" || v.dice === null || v.dice === undefined ? null : readDie(v.dice),
        who: one(v.who, ["presser", "picked", "each", "coop"] as const, "presser"), coop: int(v.coop, L.coop.min, L.coop.max, 2),
        rule: one(v.rule, ["any", "half", "all"] as const, "any"), hide: v.hide === true, hmsg: text(v.hmsg, L.hmsg), crit: v.crit === true,
      } satisfies RollV;
    case "prob":
      return { ...c, rows: (Array.isArray(v.rows) ? v.rows : []).slice(0, L.probs.max).map((x) => ({ p: int(obj(x).p, 0, 100, 0) })) } satisfies ProbV;
    case "cond": {
      // 무엇을 볼지만 고르고 이름을 아직 안 고른 줄은 고른 종류를 들고 있어요(쓰다 만 블록 — W9-④). 도는 흐름에서는 "아니면"으로 가요(condOpen)
      const k = readCond(v, true);
      return { ...c, ...(k ?? { what: "flag", name: "", st: "on", cmp: "eq", val: 0 }) } satisfies CondV;
    }
    case "end":
      return c;
    case "effect":
      return { ...c, list: readEffects(v.list), ...target(v, "who") } satisfies EffectBV;
    case "gain": {
      const kind = one(v.kind, GAIN_KINDS, "item");
      return {
        ...c, kind, name: kind === "info" || kind === "coin" ? "" : id(v.name), title: kind === "info" ? text(v.title, H.title) : "", body: kind === "info" ? text(v.body, H.body) : "",
        cnt: amt(v.cnt, kind === "coin" ? H.coin : H.cnt), rare: kind === "explore" && v.rare === true, ...target(v, "to"),
      } satisfies GainV;
    }
    case "lose": {
      const kind = one(v.kind, LOSE_KINDS, "item");
      return { ...c, kind, name: kind === "coin" ? "" : id(v.name), cnt: amt(v.cnt, kind === "coin" ? H.coin : H.cnt), ...target(v, "who") } satisfies LoseV;
    }
    case "flag":
      return { ...c, name: id(v.name), on: v.on !== false, to: one(v.to, FLAG_TO, "presser"), tw: one(v.tw, TW, "flag"), twn: id(v.twn) } satisfies FlagV;
    case "bgm": {
      const mode = one(v.mode, BGM_MODES, "set");
      const yt = mode === "set" ? ytId(v.yt) : "";
      const list = mode === "set" ? listId(v.list) : "";
      return { ...c, mode, yt, list, title: mode === "set" ? text(v.title, H.bgmTitle) : "", scope: v.scope === "world" ? "world" : "room", fade: v.fade === "now" ? "now" : "slow" } satisfies BgmV;
    }
    case "battle":
      return {
        ...c, foes: (Array.isArray(v.foes) ? v.foes : []).slice(0, H.foes).map((x) => ({ n: id(obj(x).n), c: amt(obj(x).c, H.cnt) })).filter((x) => x.n),
        fstat: id(v.fstat), fdc: int(v.fdc, L.dc.min, L.dc.max, 7), intro: text(v.intro, H.body),
      } satisfies BattleV;
    case "move":
      return { ...c, place: id(v.place), who: one(v.who, MOVE_WHO, "room") } satisfies MoveV;
    case "quest":
      return { ...c, mode: v.mode === "done" ? "done" : "give", quest: id(v.quest), ...target(v, "to") } satisfies QuestV;
    case "shop":
      return { ...c, shop: id(v.shop), tab: v.tab === "sell" ? "sell" : "buy" } satisfies ShopV;
    case "board":
      return { ...c, board: id(v.board) } satisfies BoardV;
    case "edu":
    case "gift":
      return { ...c, mpc: id(v.mpc) } satisfies MpcV;
    case "letter":
      return { ...c, from: id(v.from), body: text(v.body, H.body), item: id(v.item), icnt: amt(v.icnt, H.cnt), by: v.by === "at" && isClock(v.at) ? "at" : "wait", wait: int(v.wait, 0, H.wait, 0), at: isClock(v.at) ? v.at : "", ...target(v, "to") } satisfies LetterV;
    case "draw":
      return { ...c, table: id(v.table), n: int(v.n, H.draw.min, H.draw.max, 1), ...target(v, "to") } satisfies DrawV;
    case "vote": {
      const cand = v.cand === "chars" ? "chars" : "list";
      const opts = cand === "list" ? (Array.isArray(v.opts) ? v.opts : []).slice(0, FL.vote.opts.max).map((o) => text(o, FL.vote.opt)) : [];
      return {
        ...c, q: text(v.q, FL.vote.q), cand, opts, tie: one(v.tie, ["rand", "again", "gm"] as const, "rand"), open: v.open !== false, abst: v.abst === true,
        closeBy: one(v.closeBy, ["time", "all", "first"] as const, "time"), close: int(v.close, FL.vote.close.min, FL.vote.close.max, 30),
      } satisfies VoteV;
    }
    case "puzzle":
      return {
        ...c, q: text(v.q, L.q), ans: (Array.isArray(v.ans) ? v.ans : []).slice(0, FL.puzzle.ans.max).map((a) => text(a, FL.puzzle.ansLen)).filter((a) => a.trim()),
        tries: int(v.tries, FL.puzzle.tries.min, FL.puzzle.tries.max, 3), hint: text(v.hint, FL.puzzle.hint), hintWhen: v.hintWhen === "after" ? "after" : "start", hintN: int(v.hintN, FL.puzzle.hintN.min, FL.puzzle.hintN.max, 1),
      } satisfies PuzzleV;
    case "timer":
      return {
        ...c, label: text(v.label, FL.timer.label), min: int(v.min, FL.timer.n.min, FL.timer.n.max, 10), minU: v.minU === "s" ? "s" : "m", show: v.show === true, lock: v.lock !== false,
        stop: v.stop === "flag" ? "flag" : "run", stopFlag: v.stop === "flag" ? id(v.stopFlag) : "",
      } satisfies TimerV;
    case "time": {
      const mode = one(v.mode, ["day", "next", "set"] as const, "day");
      return { ...c, mode, tod: mode === "set" ? id(v.tod) : "", sleep: mode !== "day" && v.sleep === true, msg: text(v.msg, FL.time.msg) } satisfies TimeV;
    }
    case "ending":
      return { ...c, name: id(v.name), body: typeof v.body === "string" ? v.body.replace(/\r\n?/g, "\n").replace(CTRL, "").slice(0, FL.ending.body) : "", ...shownOf(v), to: one(v.to, ["room", "presser", "world"] as const, "room") } satisfies EndingV;
    case "pause":
      return { ...c, sec: int(v.sec, FL.pause.min, FL.pause.max, 2), dots: v.dots !== false } satisfies PauseV;
    default: {
      // 아직 안 돌리는 블록 — 글자 · 수 · 켜고 끄기 · 그 묶음의 줄만 들고 다녀요(크기는 사본 끝이 막아요)
      const keep: Record<string, unknown> = { ...c };
      for (const [k, x] of Object.entries(v).slice(0, 40)) if (k !== "memo" && k !== "once" && /^[A-Za-z]{1,12}$/.test(k)) keep[k] = JSON.parse(JSON.stringify(x ?? null)) as unknown;
      return keep as Common;
    }
  }
}

/** 갈래의 열쇠 모양 — 그 블록이 가질 수 있는 갈래만 남겨요 */
function branchKeys(b: Pick<Block, "t" | "v">): readonly string[] | null {
  switch (b.t) {
    case "choice":
      return (b.v as ChoiceV).opts.map((_, i) => String(i));
    case "roll":
      return ROLL_BRANCHES;
    case "prob":
      return [...(b.v as ProbV).rows.map((_, i) => String(i)), PROB_REST];
    case "cond":
      return COND_BRANCHES;
    case "battle":
      return BATTLE_BRANCHES;
    case "vote":
      return (b.v as VoteV).cand === "chars" ? [VOTE_PICKED] : (b.v as VoteV).opts.map((_, i) => String(i));
    case "puzzle":
      return PUZZLE_BRANCHES;
    case "timer":
      return [TIMER_AFTER];
    case "time":
    case "ending":
    case "pause":
      return [];
    case "text":
    case "rand":
    case "end":
    case "effect":
    case "gain":
    case "lose":
    case "flag":
    case "bgm":
    case "move":
    case "quest":
    case "shop":
    case "board":
    case "edu":
    case "gift":
    case "letter":
    case "draw":
      return [];
    default:
      return null; // 아직 안 돌리는 블록 — 갈래 열쇠의 모양만 봐요
  }
}

type Count = { n: number; ids: Set<string> };
/** 블록 목록을 읽어요 — 깊이 · 개수 · 번호 겹침을 넘는 것은 버려요 */
export function readBlocks(raw: unknown, depth = 0, count: Count = { n: 0, ids: new Set() }): Block[] {
  if (!Array.isArray(raw) || depth > L.depth) return [];
  const out: Block[] = [];
  for (const x of raw) {
    if (count.n >= L.blocks) break;
    const r = obj(x);
    const bid = id(r.id);
    if (!bid || count.ids.has(bid) || !(BLOCK_KINDS as readonly unknown[]).includes(r.t)) continue;
    count.n++;
    count.ids.add(bid);
    const t = r.t as BlockKind;
    const v = readV(t, r.v);
    const keys = branchKeys({ t, v } as Block);
    const br: Branch[] = [];
    for (const y of Array.isArray(r.br) ? r.br.slice(0, 16) : []) {
      const k = obj(y).k;
      if (typeof k !== "string" || !/^[A-Za-z0-9_-]{1,16}$/.test(k) || (keys && !keys.includes(k)) || br.some((z) => z.k === k)) continue;
      br.push({ k, ch: readBlocks(obj(y).ch, depth + 1, count) });
    }
    out.push({ id: bid, t, v, br } as Block);
  }
  return out;
}

/** w_entries의 한 줄을 읽어요(data = 칸 묶음 · 모르는 칸은 떨어져 나가요) */
export function readEntry(row: { id: string; place_id: string | null; name: string; kind: string; ord: number; rev: number; data: unknown }): Entry {
  const d = obj(row.data);
  return {
    id: row.id, place: row.place_id, name: text(row.name, L.name), kind: one(row.kind, ENTRY_KINDS, "search"), open: id(d.open),
    conds: readConds(d.conds), hide: d.hide === "lock" ? "lock" : "hide", lock: text(d.lock, L.lock),
    cnt: one(d.cnt, ["none", "n", "daily"] as const, "none"), cntBy: one(d.cntBy, ["char", "room", "world"] as const, "char"), cntN: int(d.cntN, L.cntN.min, L.cntN.max, 1),
    dayBase: d.dayBase === "day" ? "day" : "real", tod: id(d.tod), act: id(d.act), actN: int(d.actN, L.actN.min, L.actN.max, 1), noGift: d.noGift === true, draft: d.draft === true,
    ord: row.ord, blocks: readBlocks(d.blocks), rev: row.rev,
  };
}
/** 저장할 칸 묶음(w_entries.data) — 이름 · 종류 · 장소 · 차례는 표의 칸이라 빼요 */
export const entryData = (e: Entry): Record<string, unknown> => ({
  open: e.open, conds: e.conds, hide: e.hide, lock: e.lock, cnt: e.cnt, cntBy: e.cntBy, cntN: e.cntN, dayBase: e.dayBase, tod: e.tod, act: e.act, actN: e.actN, noGift: e.noGift, ...(e.draft ? { draft: true } : {}), blocks: e.blocks,
});

/** 블록 나무를 차례로 돌아요(검사 · 한 번만 열쇠 · 빠짐 검사) */
export function walk(list: readonly Block[], fn: (b: Block) => void): void {
  for (const b of list) {
    fn(b);
    for (const br of b.br) walk(br.ch, fn);
  }
}
/** 그 블록 나무에 "모든 대화방 공지" 글이 있나 — 있으면 문이 세계의 열린 방을 모두 먼저 잠가요(잠금의 차례 · D11 6장) */
export function hasNotice(list: readonly Block[]): boolean {
  let yes = false;
  walk(list, (b) => void (yes ||= (b.t === "text" && b.v.dest === "all") || (b.t === "time" && b.v.mode === "day") || (b.t === "ending" && b.v.to === "world")));
  return yes;
}
