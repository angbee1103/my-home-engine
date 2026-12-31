/** 실시간 화면의 "셈"(W2-② · D11-W2-2) — 화면 · 서비스와 떼어 시험해요(tests/unit/world-live.test.ts) */
import { withJosa } from "@/lib/text/josa";
import { readDice } from "./dice";
import { FLOW_KINDS, MSG_SCOPES } from "./keys";
import { TYPING } from "./limits";
import { readMedia } from "./media";
import { readTrade } from "./trade";
import { readChoice, readGive, readJudge, readRichCard, shownPart } from "./runCards";
import { readFlow } from "./flowCards";
import { EFFECTS } from "./engine/effects";
import type { FaceNews, FxView, LiveLine, MsgLine } from "./types";
import { PT } from "./textPlay";
import { fitPut } from "./fit";

/** 채널로 온 것은 남이 만들었을 수도 있는 값으로 봐요 — 모양이 맞을 때만 받아요(칸은 이것뿐) */
export function readMsg(raw: unknown): MsgLine | null {
  const l = raw as Partial<Record<keyof MsgLine, unknown>> | null | undefined;
  if (!l || typeof l !== "object") return null;
  const str = (v: unknown): v is string => typeof v === "string";
  const orNull = (v: unknown) => v === null || str(v);
  if (![l.id, l.kind, l.name, l.text, l.at].every(str) || ![l.by, l.char, l.gone, l.rev].every(orNull) || !(MSG_SCOPES as readonly unknown[]).includes(l.scope)) return null;
  if (typeof l.edited !== "boolean" || !Array.isArray(l.to) || !l.to.every(str)) return null;
  const { id, kind, by, char, name, text, scope, at, edited, gone, rev, to } = l as MsgLine;
  const out: MsgLine = { id, kind, by, char, name, text, scope, at, edited, gone, rev, to, dice: kind === "dice" ? readDice(l.dice) : null, trade: kind === "trade" ? readTrade(l.trade) : null, media: readMedia(l.media) };
  // 진입의 카드(W4-①) — 칸 모양을 다시 봐요. GM 덧칸은 채널로 안 와요(와도 버려요)
  if (kind === "choice") out.choice = gone ? null : readChoice(l.choice);
  if (kind === "judge") out.judge = gone ? null : readJudge(l.judge);
  if (kind === "item") out.give = gone ? null : readGive(l.give);
  if ((FLOW_KINDS as readonly unknown[]).includes(kind)) out.flow = gone ? null : readFlow(kind, l.flow);
  if (kind === "acct" && Array.isArray(l.rich)) {
    const r = readRichCard({ v: 1, rich: l.rich, notice: l.notice === true, pic: l.pic, fit: l.fit, shot: l.shot, sfit: l.sfit, clip: l.clip });
    if (r) Object.assign(out, { rich: r.rich, ...(r.notice ? { notice: true } : {}), ...(r.pic ? { pic: r.pic, ...(r.fit ? { fit: r.fit } : {}) } : {}), ...shownPart(r) });
  }
  return out;
}
export function readLine(p: unknown): LiveLine | null {
  const o = p as { l?: unknown; prev?: unknown } | null;
  const l = readMsg(o?.l);
  return l && (o!.prev === null || typeof o!.prev === "string") ? { l, prev: o!.prev as string | null } : null;
}
/** 바뀐 줄(고침 · 지움 · 공개) — 바뀐 때가 꼭 있어야 해요 */
export function readFix(p: unknown): MsgLine | null {
  const l = readMsg((p as { l?: unknown } | null)?.l);
  return l?.rev ? l : null;
}
const scores = (x: unknown): x is Record<string, number> => !!x && typeof x === "object" && !Array.isArray(x) && Object.values(x).every((n) => typeof n === "number");
const fxOk = (f: Partial<FxView> | null): f is FxView =>
  !!f && typeof f.id === "string" && typeof f.k === "string" && Object.hasOwn(EFFECTS, f.k) && typeof f.pick === "string" && typeof f.amt === "number" && typeof f.from === "string" && typeof f.ends === "string" && (f.left === null || typeof f.left === "number") && (f.until === null || typeof f.until === "string") && (f.uses === undefined || typeof f.uses === "number") && (f.cast === undefined || (Array.isArray(f.cast) && f.cast.length === 2 && f.cast.every((x) => typeof x === "number")));
/** 바뀐 겉들(막대 · 점수 · 장착 · 걸린 효과) — 모양이 틀린 것은 빼요 */
export function readFaces(p: unknown): FaceNews[] {
  const list = (p as { c?: unknown } | null)?.c;
  if (!Array.isArray(list)) return [];
  return list.flatMap((x): FaceNews[] => {
    const n = x as Partial<FaceNews> | null;
    const f = n?.face;
    if (!n || typeof n.id !== "string" || !f || !scores(f.bars) || !scores(f.stats) || !scores(f.traits) || !Array.isArray(f.fx) || !Array.isArray(f.worn) || !scores(n.stats) || !scores(n.traits)) return [];
    const worn = f.worn.flatMap((w) => (w && typeof w.slot === "string" && typeof w.at === "number" && typeof w.n === "string" ? [{ slot: w.slot, at: w.at, n: w.n, pic: typeof w.pic === "string" ? w.pic : null, ...fitPut(w.fit) }] : []));
    // 생존 게이지(W7-④) — 있을 때만(끈 세계에는 칸이 없어요)
    const gauges = Array.isArray(f.gauges) ? f.gauges.flatMap((g) => (g && typeof g.id === "string" && typeof g.n === "string" && typeof g.v === "number" ? [{ id: g.id, n: g.n, v: g.v }] : [])) : [];
    // 상태이상(W8-①-나) — 있을 때만
    const text = (v: unknown): v is string => typeof v === "string";
    const ails = Array.isArray(f.ails) ? f.ails.flatMap((a) => (a && text(a.id) && text(a.n) && text(a.mark) && text(a.d) && text(a.eff) && text(a.act) && typeof a.lv === "number" ? [{ id: a.id, n: a.n, mark: a.mark, d: a.d, eff: a.eff, act: a.act, lv: a.lv, left: typeof a.left === "number" ? a.left : null, until: text(a.until) ? a.until : null }] : [])) : [];
    // 변이 · 광기 증상(W8-②-나) — 있을 때만
    const m = f.mut;
    const mut = m && text(m.n) && text(m.until) && text(m.eff) ? { n: m.n, until: m.until, eff: m.eff } : null;
    const mads = Array.isArray(f.mads) ? f.mads.flatMap((a) => (a && text(a.id) && text(a.n) && text(a.t) && text(a.eff) ? [{ id: a.id, n: a.n, t: a.t, eff: a.eff, left: typeof a.left === "number" ? a.left : null, until: text(a.until) ? a.until : null }] : [])) : [];
    return [{ id: n.id, face: { bars: f.bars, stats: f.stats, traits: f.traits, worn, fx: f.fx.filter(fxOk), end: typeof f.end === "string" ? f.end : null, ...(gauges.length ? { gauges } : {}), ...(ails.length ? { ails } : {}), ...(mut ? { mut } : {}), ...(mads.length ? { mads } : {}) }, stats: n.stats, traits: n.traits, ...(typeof n.dead === "boolean" ? { dead: n.dead } : {}) }];
  });
}
export function readTyping(p: unknown): { c: string; on: boolean } | null {
  const o = p as { c?: unknown; on?: unknown } | null;
  return o && typeof o.c === "string" && typeof o.on === "boolean" ? { c: o.c, on: o.on } : null;
}

/**
 * 온 줄이 "받은 데까지"(cursor)에 이어지나:
 * have = 이미 받은 때 · next = 바로 이어짐(여기까지 받은 것으로) · gap = 사이에 빠진 글이 있음(놓친 글을 받아야 해요)
 */
export function fits(cursor: string | undefined, got: LiveLine): "have" | "next" | "gap" {
  if (cursor !== undefined && got.l.at <= cursor) return "have";
  return got.prev === null || (cursor !== undefined && got.prev <= cursor) ? "next" : "gap";
}

/**
 * 앞 글이 비어서 기다리는 줄들을 봐요 — 이제 이어지면 그만큼 "받은 데까지"를 옮기고, 아직 빈 것은 남겨요.
 * (같은 순간에 올라온 글은 차례가 바뀌어 올 수 있어요 — 조금 뒤 앞 글이 오면 서버에 안 물어도 돼요)
 */
export function settle(cursor: string | undefined, held: readonly LiveLine[]): { cursor: string | undefined; held: LiveLine[] } {
  const left: LiveLine[] = [];
  for (const x of [...held].sort((a, b) => (a.l.at < b.l.at ? -1 : 1))) {
    const how = fits(cursor, x);
    if (how === "next") cursor = x.l.at;
    else if (how === "gap") left.push(x);
  }
  return { cursor, held: left };
}

/** "하나가 쓰는 중…" · "하나, 두울이 쓰는 중…" · 많으면 "4명이 쓰는 중…" — 아무도 없으면 빈 글 */
export function typingText(names: readonly string[]): string {
  if (!names.length) return "";
  return PT.typing(names.length > TYPING.names ? `${names.length}명이` : withJosa(names.join(", "), "이/가"));
}

/**
 * 내가 쓰는 중임을 언제 알리나 — 글자마다가 아니라: 쓰기 시작할 때 · 오래 쓰면 beatSec마다 · idleSec 쉬거나 다 지우면 "멈췄어요".
 * 글을 보냈을 때는 따로 안 알려요(글이 닿으면 받는 쪽이 지워요).
 */
export function typingOut(say: (c: string, on: boolean) => void) {
  let now: { c: string; at: number } | null = null;
  let idle: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    clearTimeout(idle);
    if (now) say(now.c, false);
    now = null;
  };
  return {
    write: (c: string, text: string) => {
      if (!text.trim()) return stop();
      if (now && now.c !== c) stop();
      const t = Date.now();
      if (!now || t - now.at >= TYPING.beatSec * 1000) {
        say(c, true);
        now = { c, at: t };
      }
      clearTimeout(idle);
      idle = setTimeout(stop, TYPING.idleSec * 1000);
    },
    /** 글을 보냈어요 — 알리지 않고 처음부터 */
    sent: () => {
      clearTimeout(idle);
      now = null;
    },
    stop,
  };
}

/** 남이 쓰는 중인 캐릭터 — 소식이 끊겨도 showSec 뒤에는 사라져요 */
export function typingIn(changed: (chars: string[]) => void) {
  const at = new Map<string, ReturnType<typeof setTimeout>>();
  const tell = () => changed([...at.keys()]);
  const off = (c: string) => {
    if (!at.has(c)) return;
    clearTimeout(at.get(c));
    at.delete(c);
    tell();
  };
  return {
    got: (c: string, on: boolean) => {
      if (!on) return off(c);
      const had = at.has(c);
      clearTimeout(at.get(c));
      at.set(c, setTimeout(() => off(c), TYPING.showSec * 1000));
      if (!had) tell();
    },
    off,
    clear: () => {
      if (!at.size) return;
      at.forEach((t) => clearTimeout(t));
      at.clear();
      tell();
    },
  };
}
