/**
 * 진입이 대화에 내놓는 카드(W4-① · D6b 7장 · 시안 World-Cards "선택지" · "판정") — 서버(블록 엔진)와 화면이 같은 모양을 써요.
 *
 * - 카드는 **겉**만 실어요: 그 줄을 읽는 사람 모두가 봐도 되는 것. 숨긴 선택지는 겉에 아예 없고, 잠긴 선택지는 글과 잠긴 문구만.
 * - 판정의 숫자(주사위 · 스탯 · 보정 · 성공수치)는 "결과 보여 주기 = 계산까지"이고 숨긴 판정이 아닐 때만 겉에 있어요.
 *   그 밖에는 겉에서 빠지고 **GM 덧칸**(app.w_message_gm — GM 쪽만 읽어요)에만 있어요.
 * - 캐릭터 번호 · 이름은 세계 안을 읽는 사람이 이미 보는 것이라 실어요(누가 고를 차례인지 화면이 알게). 쓴 계정은 없어요.
 */
import { readRich, type Rich, type Shown } from "./engine/blocks";
import { ROLL_KINDS, type RollKind } from "./keys";
import { fitPut, type Shot } from "./fit";

export type RollRes = "great" | "ok" | "fail" | "fumble";
/** 선택지 카드 — opts의 n = 블록에서의 원래 번호(고를 때 이 번호로) · lock = 잠긴 선택지의 문구(못 눌러요) */
export type ChoiceCard = {
  v: 1; run: string; block: string; q: string;
  opts: { n: number; t: string; lock?: string }[];
  who: "presser" | "major";
  /** 누른 사람이 고를 때 그 캐릭터(GM이 누른 흐름이면 null = GM이 골라요) */
  by: { id: string; n: string } | null;
  /** 다수결: 누가 무엇을 골랐나(공개 — 시안) · 고를 수 있는 캐릭터 */
  votes: { id: string; n: string; pick: number }[];
  voters: { id: string; n: string }[];
  /** 고른 선택지(끝났을 때) · 상태: 기다림 / 골랐어요 / 시간이 끝나 정해짐 / 결과 없이 끝남 */
  pick: number | null;
  st: "wait" | "done" | "time" | "void";
  /** 제한시간이 끝나는 때(없으면 null) · tie = 다수결이 동점이라 다시 골라요 */
  ends: string | null;
  tie: boolean;
};
/** 판정 한 사람의 굴림 — 숫자는 겉에 실어도 될 때만(아니면 null) */
export type JudgeRoll = { id: string; n: string; dice: number[] | null; stat: number | null; bonus: number | null; total: number | null; res: RollRes | null };
/** 판정 카드 */
export type JudgeCard = {
  v: 1; run: string; block: string;
  mode: "presser" | "picked" | "each" | "coop";
  kind: RollKind;
  /** 스탯 이름(스탯 없이 주사위만이면 빈 글) · 성공수치(겉에 실어도 될 때만) */
  label: string;
  dc: number | null;
  /** 주사위(예: 1D10) — 겉에 실어도 될 때만 */
  die: string | null;
  rolls: JudgeRoll[];
  /** 전원 각자: 아직 안 굴린 캐릭터 / 협동: 모인 캐릭터와 필요한 인원 */
  need: { id: string; n: string }[];
  joined: { id: string; n: string }[];
  coop: number;
  rule: "any" | "half" | "all";
  /** 방의 결과(숨긴 판정이면 null) · hidden = 숨긴 판정 */
  res: RollRes | null;
  hidden: boolean;
  st: "wait" | "done" | "void";
};
/** GM 덧칸 — 성공 기준과 굴린 숫자 · 어느 진입의 어느 블록에서 나왔나(D6b 7장) */
export type JudgeGm = { entry: string; block: string; dc: number; die: string; rolls: { id: string; n: string; dice: number[]; stat: number; bonus: number; total: number; res: RollRes }[]; res: RollRes | null };
export type GmNote = { entry: string; block: string } & ({ t: "judge"; judge: JudgeGm } | { t: "note"; text: string });

const obj = (x: unknown): Record<string, unknown> | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : null);
const str = (x: unknown, max = 400): string => (typeof x === "string" ? x.slice(0, max) : "");
const who = (x: unknown): { id: string; n: string } | null => {
  const o = obj(x);
  return o && typeof o.id === "string" ? { id: o.id, n: str(o.n, 40) } : null;
};
const list = (x: unknown) => (Array.isArray(x) ? x.slice(0, 60).map(who).filter((y): y is { id: string; n: string } => y !== null) : []);
const RES: readonly RollRes[] = ["great", "ok", "fail", "fumble"];
const res = (x: unknown): RollRes | null => (RES.includes(x as RollRes) ? (x as RollRes) : null);
const nums = (x: unknown): number[] | null => (Array.isArray(x) ? x.slice(0, 20).filter((n): n is number => typeof n === "number") : null);
const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);

/** 저장된 선택지 카드를 읽어요(모르는 모양이면 null — 화면은 "볼 수 없는 카드" 한 줄) */
export function readChoice(raw: unknown): ChoiceCard | null {
  const c = obj(raw);
  if (!c || c.v !== 1 || !Array.isArray(c.opts)) return null;
  return {
    v: 1, run: str(c.run, 80), block: str(c.block, 80), q: str(c.q),
    opts: c.opts.slice(0, 16).map((o) => obj(o)).filter((o): o is Record<string, unknown> => !!o && typeof o.n === "number").map((o) => ({ n: o.n as number, t: str(o.t, 80), ...(typeof o.lock === "string" ? { lock: str(o.lock, 120) } : {}) })),
    who: c.who === "major" ? "major" : "presser", by: who(c.by),
    votes: (Array.isArray(c.votes) ? c.votes : []).slice(0, 60).map((x) => ({ ...who(x)!, pick: num(obj(x)?.pick) ?? -1 })).filter((x) => typeof x.id === "string"),
    voters: list(c.voters), pick: num(c.pick), st: (["wait", "done", "time", "void"] as const).includes(c.st as never) ? (c.st as ChoiceCard["st"]) : "void",
    ends: typeof c.ends === "string" ? c.ends : null, tie: c.tie === true,
  };
}
export function readJudge(raw: unknown): JudgeCard | null {
  const c = obj(raw);
  if (!c || c.v !== 1 || !Array.isArray(c.rolls)) return null;
  return {
    v: 1, run: str(c.run, 80), block: str(c.block, 80),
    mode: (["presser", "picked", "each", "coop"] as const).includes(c.mode as never) ? (c.mode as JudgeCard["mode"]) : "presser",
    kind: (ROLL_KINDS as readonly unknown[]).includes(c.kind) ? (c.kind as RollKind) : "search",
    label: str(c.label, 40), dc: num(c.dc), die: typeof c.die === "string" ? str(c.die, 12) : null,
    rolls: c.rolls.slice(0, 60).map((x) => {
      const r = obj(x) ?? {};
      return { id: str(r.id, 80), n: str(r.n, 40), dice: nums(r.dice), stat: num(r.stat), bonus: num(r.bonus), total: num(r.total), res: res(r.res) };
    }),
    need: list(c.need), joined: list(c.joined), coop: num(c.coop) ?? 0, rule: c.rule === "half" || c.rule === "all" ? c.rule : "any",
    res: res(c.res), hidden: c.hidden === true, st: c.st === "wait" || c.st === "done" ? c.st : "void",
  };
}
export function readGmNote(raw: unknown): GmNote | null {
  const c = obj(raw);
  if (!c) return null;
  const base = { entry: str(c.entry, 40), block: str(c.block, 80) };
  if (c.t === "note") return { ...base, t: "note", text: str(c.text, 200) };
  const j = obj(c.judge);
  if (c.t !== "judge" || !j) return null;
  return {
    ...base, t: "judge",
    judge: {
      entry: str(j.entry, 40), block: str(j.block, 80), dc: num(j.dc) ?? 0, die: str(j.die, 12), res: res(j.res),
      rolls: (Array.isArray(j.rolls) ? j.rolls : []).slice(0, 60).map((x) => {
        const r = obj(x) ?? {};
        return { id: str(r.id, 80), n: str(r.n, 40), dice: nums(r.dice) ?? [], stat: num(r.stat) ?? 0, bonus: num(r.bonus) ?? 0, total: num(r.total) ?? 0, res: res(r.res) ?? "fail" };
      }),
    },
  };
}

/**
 * 얻기 · 잃기 · 효과 카드(메시지 종류 ★ `item` — W4-② · 시안 World-Cards "얻기 · 잃기 · 효과") — 받을 사람을 정할 때 · 받은 뒤.
 * rows = 받은 사람마다 한 줄(개수 · 바뀐 수치 — 화폐 잔액 · 가방 칸 수는 안 실어요 · Y53) · cands = 받을 사람 정하기에서 고를 수 있는 캐릭터(받는 전원)
 */
export type GiveCard = {
  v: 1; run: string; block: string; act: "gain" | "lose" | "fx" | "quest" | "letter" | "draw";
  head: string;
  rows: { id: string; n: string; t: string }[];
  cands: { id: string; n: string }[];
  st: "wait" | "done" | "void";
};
export function readGive(raw: unknown): GiveCard | null {
  const c = obj(raw);
  if (!c || c.v !== 1 || !Array.isArray(c.rows)) return null;
  return {
    v: 1, run: str(c.run, 80), block: str(c.block, 80), act: c.act === "lose" || c.act === "fx" || c.act === "quest" || c.act === "letter" || c.act === "draw" ? c.act : "gain", head: str(c.head, 120),
    rows: c.rows.slice(0, 60).map((x) => obj(x)).filter((x): x is Record<string, unknown> => !!x && typeof x.id === "string").map((x) => ({ id: str(x.id, 80), n: str(x.n, 40), t: str(x.t, 200) })),
    cands: list(c.cands), st: c.st === "wait" || c.st === "done" ? c.st : "void",
  };
}

/** 이야기 블록 줄의 카드 칸(시스템 계정 · MPC · 이름 직접 줄) — 글 조각 · 공지인가 */
export type RichCard = { v: 1; rich: Rich[]; notice?: true; /** 말하는 MPC의 그림(W9-②-나) · 시스템 계정의 줄이면 글 위의 그림(들어갈 때 지문 — W9-③) */ pic?: string; fit?: Shot } & ShownCard;
/** 블록이 덧붙인 그림이나 영상(★ W9-④ — [글] · [엔딩]의 카드가 같이 써요). 누가 볼 수 있나 = 그 줄을 읽을 수 있는 사람(0056 `w_card_pics`) */
export type ShownCard = { shot?: string; sfit?: Shot; clip?: { file: string; w: number; h: number } };
const FILE = /^[A-Za-z0-9_-]{1,120}$/;
export const shownCard = (v: Partial<Shown>): ShownCard | null => (v.clip ? { clip: v.clip } : v.pic ? { shot: v.pic, ...(v.pic_fit ? { sfit: v.pic_fit } : {}) } : null);
/** 그 카드에서 덧붙인 것만 */
export const shownPart = (c: ShownCard): ShownCard => ({ ...(c.shot ? { shot: c.shot, ...(c.sfit ? { sfit: c.sfit } : {}) } : {}), ...(c.clip ? { clip: c.clip } : {}) });
export function readShown(c: Record<string, unknown>): ShownCard {
  const k = obj(c.clip);
  const size = (x: unknown) => Math.min(100_000, Math.max(0, Math.round(num(x) ?? 0)));
  if (k && typeof k.file === "string" && FILE.test(k.file)) return { clip: { file: k.file, w: size(k.w), h: size(k.h) } };
  const { fit } = fitPut(c.sfit);
  return typeof c.shot === "string" && FILE.test(c.shot) ? { shot: c.shot, ...(fit ? { sfit: fit } : {}) } : {};
}
export function readRichCard(raw: unknown): ({ rich: Rich[]; notice: boolean; pic: string | null; fit?: Shot } & ShownCard) | null {
  const c = obj(raw);
  if (!c || c.v !== 1) return null;
  const rich = readRich(c.rich);
  const add = readShown(c);
  return rich.length || add.shot || add.clip ? { rich, notice: c.notice === true, pic: typeof c.pic === "string" && FILE.test(c.pic) ? c.pic : null, ...fitPut(c.fit), ...add } : null;
}
