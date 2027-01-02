/**
 * 흐름 블록(W4-③ · D6b 8장 · 기획서 6장 · D11-W4-3 3 · 6장) — 투표 · 퍼즐 입력 · 제한시간 · 시간 넘기기 · 엔딩 · 잠깐 멈춤.
 *
 * run.ts의 판 위에서만 돌아요(DB · 시계 · 주사위를 직접 몰라요). 기다리는 블록(투표 · 퍼즐)은 흐름 줄의 "기다림"에 답을 들고 있다가
 * 정해지는 거래에서 지워요 — 그래서 익명 투표의 "누가 무엇을"은 마감하면 어디에도 안 남아요(P20 · D11-W4-3 6장 1번).
 */
import { liveFresh, sleepOver } from "./lively";
import { endOf } from "./sheet";
import { AT } from "../textAil";
import { changeText } from "./happen";
import { lineText } from "../text-clean";
import { dayLine, tzFit, tzLine, tzName, tzNext, tzOf } from "../day";
import { FLOW } from "../limits";
import { shownCard } from "../runCards";
import type { DayCard, EndingCard, PauseCard, PuzzleCard, TimerCard, VoteCard } from "../flowCards";
import { TIMER_AFTER, VOTE_PICKED, type Block, type EndingV, type PauseV, type PuzzleV, type TimeV, type TimerV, type VoteV } from "./blocks";
import { actors, alive, asOf, blockOf, emit, enter, flagOn, gmNote, go, next, sys1, voidRun, type Board, type Run, type RunRes, type Wait } from "./run";
import type { Change, Kit } from "./types";
import { josa } from "@/lib/text/josa";

/** 방마다 하나인 제한시간(w_timers 한 줄) — after = "끝나면" 갈래의 사본 · card = 시작 카드의 줄 번호와 겉 */
export type Timer = {
  id: string; label: string; secs: number; ends: number; show: boolean; lock: boolean; stop: string;
  card: string; face: TimerCard; presser: string | null; entry: string; name: string; after: Block[]; rev: number;
  /** 제한시간을 시작한 흐름이 보고 있던 일차 — "끝나면" 갈래의 일차 +1도 이 일차일 때만(R7 · D11-W4-3 6장 9번 · D11-review-4 3장 ④). 없으면(앞 판의 줄) 끝날 때의 일차 */
  day?: number;
};
export type VoteWait = Extract<Wait, { t: "vote" }>;
export type PuzzleWait = Extract<Wait, { t: "puzzle" }>;

const nameOf = (b: Board, id: string) => b.chars.find((c) => c.id === id)?.name ?? "";

/* ── 투표 ── */

function voteCard(b: Board, run: Run, id: string, v: VoteV, w: VoteWait, st: VoteCard["st"], win: number[] = [], how: VoteCard["how"] = ""): VoteCard {
  const real = Object.values(w.votes);
  return {
    v: 1, t: "vote", run: run.id, block: id, q: v.q, cand: v.cand,
    opts: w.names.map((t, n) => (v.cand === "chars" ? { n, t, id: w.ids[n]! } : { n, t })),
    open: v.open, abst: v.abst, closeBy: v.closeBy,
    tally: w.names.map((_, i) => real.filter((p) => p === i).length), abstN: real.filter((p) => p === -1).length, voted: real.length,
    voters: actors(b).map((c) => ({ id: c.id, n: c.name })),
    // 익명이면 누가 무엇을 = 카드에 아예 없음(GM에게도 — P4)
    picks: v.open ? Object.entries(w.votes).map(([c, p]) => ({ id: c, n: nameOf(b, c), pick: p })) : [],
    ends: w.ends ? new Date(w.ends).toISOString() : null, round: w.round, st, win, how,
  };
}
export function startVote(b: Board, kit: Kit, run: Run, blk: Extract<Block, { t: "vote" }>): void {
  const v = blk.v;
  if (!b.sys.vote) {
    gmNote(b, kit, run, blk.id, "시스템 꺼짐 — 투표 건너뜀");
    return next(run);
  }
  // 캐릭터 투표의 후보 = 투표가 시작될 때 방에 든 살아 있는 캐릭터(다른 방에 묶여 있어도 후보는 돼요 — D11-W4-3 6장 16번)
  const cands = v.cand === "chars" ? alive(b).map((c) => ({ id: c.id, n: c.name })) : v.opts.map((t) => ({ id: "", n: t }));
  if (!cands.length) {
    gmNote(b, kit, run, blk.id, "후보 없음 — 투표 건너뜀");
    return next(run);
  }
  const w: VoteWait = { t: "vote", block: blk.id, card: "", ids: cands.map((c) => c.id), names: cands.map((c) => c.n), votes: {}, ends: v.closeBy === "all" ? null : kit.now + v.close * 60_000, round: 1, gm: false, tied: [] };
  const line = emit(b, kit, { room: b.room, kind: "vote", scope: "room", to: [], by: null, name: "", text: v.q || "투표", card: voteCard(b, run, blk.id, v, w, "wait") });
  w.card = line.id;
  run.wait = w;
  if (run.presser) run.bound = [run.presser];
  b.out.runChanged = true;
  b.out.notes.push({ kind: "w_vote", to: "room" });
  // "모두 투표하면" 마감인데 낼 수 있는 사람이 없으면 바로(아무도 없는 방에서 멈추지 않게)
  if (v.closeBy !== "time" && !actors(b).length) tallyVote(b, kit, run, true);
}
/** 표 내기 · 기권(-1) · 다시 내면 바꿈 — 낼 수 있는 사람 = 행동하는 전원(캐릭터마다 한 표) */
export function castVote(b: Board, kit: Kit, run: Run, char: string | null, n: number): RunRes {
  const w = run.wait as VoteWait;
  const blk = blockOf(run, w.block) as Extract<Block, { t: "vote" }>;
  if (w.gm || !char || !actors(b).some((c) => c.id === char)) return { ok: false, why: "not_yours" };
  if (n === -1 ? !blk.v.abst : !(n >= 0 && n < w.names.length)) return { ok: false, why: "bad_pick" };
  w.votes[char] = n;
  b.out.runChanged = true;
  tallyVote(b, kit, run, false);
  return { ok: true };
}
/** 동점 · GM이 정함 — GM 쪽이 동점인 후보 가운데 하나를 골라요 */
export function gmVote(b: Board, kit: Kit, run: Run, n: number): RunRes {
  const w = run.wait as VoteWait;
  if (!w.gm) return { ok: false, why: "not_yours" };
  if (!w.tied.includes(n)) return { ok: false, why: "bad_pick" };
  closeVote(b, kit, run, [n], "gm");
  return { ok: true };
}
/**
 * 표를 세요 — force = 마감 시간이 지남. 다 냈거나(모두 투표하면 · 둘 중 먼저) 시간이 끝났으면 정해요.
 * 표가 하나도 없으면 무작위(다시 투표가 끝없이 돌지 않게 — D11-W4-3 6장 14번) · 캐릭터 투표의 동점 = 모두.
 */
export function tallyVote(b: Board, kit: Kit, run: Run, force: boolean): boolean {
  const w = run.wait as VoteWait;
  const blk = blockOf(run, w.block) as Extract<Block, { t: "vote" }>;
  const v = blk.v;
  const who = new Set(actors(b).map((c) => c.id));
  for (const c of Object.keys(w.votes)) if (!who.has(c)) delete w.votes[c];
  const all = [...who].every((c) => c in w.votes);
  if (!force && !(all && v.closeBy !== "time")) {
    b.out.fixes.push({ room: b.room, id: w.card, card: voteCard(b, run, blk.id, v, w, "wait"), text: v.q || "투표" });
    return false;
  }
  const counts = w.names.map((_, i) => Object.values(w.votes).filter((p) => p === i).length);
  const top = Math.max(...counts);
  if (top === 0) {
    closeVote(b, kit, run, [kit.roll(1, w.names.length) - 1], "rand");
    return true;
  }
  const tops = counts.flatMap((c, i) => (c === top ? [i] : []));
  if (tops.length === 1 || v.cand === "chars") {
    closeVote(b, kit, run, tops, "votes");
    return true;
  }
  if (v.tie === "rand") {
    closeVote(b, kit, run, [tops[kit.roll(1, tops.length) - 1]!], "rand");
    return true;
  }
  if (v.tie === "gm") {
    w.gm = true;
    w.tied = tops;
    b.out.fixes.push({ room: b.room, id: w.card, card: voteCard(b, run, blk.id, v, w, "gm", tops), text: v.q || "투표" });
    b.out.notes.push({ kind: "w_vote", to: "gm" });
    return true;
  }
  // 동점 · 다시 투표
  w.votes = {};
  w.round++;
  w.ends = v.closeBy === "all" ? null : kit.now + v.close * 60_000;
  b.out.fixes.push({ room: b.room, id: w.card, card: voteCard(b, run, blk.id, v, w, "wait"), text: v.q || "투표" });
  sys1(b, kit, "room", "동점 — 다시 투표.");
  return true;
}
function closeVote(b: Board, kit: Kit, run: Run, win: number[], how: VoteCard["how"]): void {
  const w = run.wait as VoteWait;
  const blk = blockOf(run, w.block) as Extract<Block, { t: "vote" }>;
  b.out.fixes.push({ room: b.room, id: w.card, card: voteCard(b, run, blk.id, blk.v, w, "done", win, how), text: blk.v.q || "투표" });
  // 흐름 줄의 표(누가 무엇을)는 여기서 사라져요(P20)
  run.wait = null;
  run.bound = [];
  b.out.runChanged = true;
  if (blk.v.cand === "chars") {
    const ids = win.map((i) => w.ids[i]!).filter((x) => x);
    enter(run, VOTE_PICKED, ids, ids);
  } else enter(run, String(win[0]!));
  go(b, kit);
}
/** 내 표(익명 투표에서 그 사람에게만 · 마감 전까지) */
export function myVotes(b: Board, chars: readonly string[]): { card: string; char: string; pick: number }[] {
  const w = b.run?.wait;
  if (!w || w.t !== "vote") return [];
  return chars.flatMap((c) => (c in w.votes ? [{ card: w.card, char: c, pick: w.votes[c]! }] : []));
}

/* ── 퍼즐 입력 ── */

const norm = (s: string) => s.normalize("NFC").replace(/\s+/g, "").toLowerCase();
function puzzleCard(run: Run, id: string, v: PuzzleV, w: PuzzleWait, st: PuzzleCard["st"], by: { id: string; n: string } | null = null): PuzzleCard {
  const shown = !!v.hint && (v.hintWhen === "start" || w.wrong >= v.hintN);
  return {
    v: 1, t: "puzzle", run: run.id, block: id, q: v.q, tries: v.tries, left: w.left, wrong: w.wrong,
    hint: shown ? v.hint : null, hintIn: v.hint && !shown ? v.hintN - w.wrong : 0, st, by,
  };
}
export function startPuzzle(b: Board, kit: Kit, run: Run, blk: Extract<Block, { t: "puzzle" }>): void {
  const v = blk.v;
  if (!b.sys.puzzle) {
    gmNote(b, kit, run, blk.id, "시스템 꺼짐 — 퍼즐 건너뜀");
    return next(run);
  }
  if (!v.ans.length) {
    gmNote(b, kit, run, blk.id, "정답이 비어 있음 — 퍼즐 건너뜀");
    return next(run);
  }
  const w: PuzzleWait = { t: "puzzle", block: blk.id, card: "", left: v.tries > 0 ? v.tries : null, wrong: 0, last: {} };
  // 정답은 GM 덧칸에만(Y58)
  const line = emit(b, kit, { room: b.room, kind: "puzzle", scope: "room", to: [], by: null, name: "", text: v.q || "퍼즐", card: puzzleCard(run, blk.id, v, w, "wait"), gm: { t: "note", entry: run.name, block: blk.id, text: `정답: ${v.ans.join(" · ")}` } });
  w.card = line.id;
  run.wait = w;
  if (run.presser) run.bound = [run.presser];
  b.out.runChanged = true;
}
/** 답 내기 — 방에 든 행동하는 사람 누구나 · 기회는 방이 같이 써요 · 닿은 차례로(D6b 12장) */
export function guess(b: Board, kit: Kit, run: Run, char: string | null, raw: string): RunRes {
  const w = run.wait as PuzzleWait;
  const blk = blockOf(run, w.block) as Extract<Block, { t: "puzzle" }>;
  if (!char || !actors(b).some((c) => c.id === char)) return { ok: false, why: "not_yours" };
  const a = lineText(raw, FLOW.puzzle.guess);
  if (!a || !norm(a)) return { ok: false, why: "bad_pick" };
  const last = w.last[char];
  if (last !== undefined && kit.now - last < FLOW.puzzle.gapMs) return { ok: false, why: "too_fast" };
  w.last[char] = kit.now;
  b.out.runChanged = true;
  const n = nameOf(b, char);
  if (blk.v.ans.some((x) => norm(x) === norm(a))) {
    b.out.fixes.push({ room: b.room, id: w.card, card: puzzleCard(run, blk.id, blk.v, w, "ok", { id: char, n }), text: blk.v.q || "퍼즐" });
    sys1(b, kit, "room", `${n} — 정답!`);
    run.wait = null;
    run.bound = [];
    enter(run, "ok");
    go(b, kit);
    return { ok: true };
  }
  w.wrong++;
  if (w.left !== null) w.left--;
  sys1(b, kit, "room", `${n}: "${a}" — 오답${w.left !== null ? ` (남은 ${w.left}번)` : ""}`);
  if (w.left === 0) {
    b.out.fixes.push({ room: b.room, id: w.card, card: puzzleCard(run, blk.id, blk.v, w, "fail"), text: blk.v.q || "퍼즐" });
    sys1(b, kit, "room", "기회 소진.");
    run.wait = null;
    run.bound = [];
    enter(run, "fail");
    go(b, kit);
    return { ok: true };
  }
  b.out.fixes.push({ room: b.room, id: w.card, card: puzzleCard(run, blk.id, blk.v, w, "wait"), text: blk.v.q || "퍼즐" });
  return { ok: true };
}

/* ── 제한시간 ── */

export function startTimer(b: Board, kit: Kit, run: Run, blk: Extract<Block, { t: "timer" }>): void {
  const v: TimerV = blk.v;
  if (!b.sys.timer) {
    gmNote(b, kit, run, blk.id, "시스템 꺼짐 — 제한시간 건너뜀");
    return next(run);
  }
  if (b.timer) {
    const old = b.timer.label;
    endTimer(b, kit, "void");
    gmNote(b, kit, run, blk.id, `앞 제한시간 "${old}"${josa(old, "을/를")} 새 제한시간으로 교체`);
  }
  const secs = v.min * (v.minU === "s" ? 1 : 60);
  const ends = kit.now + secs * 1000;
  const label = v.label || "제한시간";
  const face: TimerCard = { v: 1, t: "timer", label, secs, ends: new Date(ends).toISOString(), show: v.show, lock: v.lock, warn: v.minU === "s" ? FLOW.timer.warnSecShort : FLOW.timer.warnSec, st: "run" };
  const stop = v.stop === "flag" ? v.stopFlag : "";
  const line = emit(b, kit, {
    room: b.room, kind: "timer", scope: "room", to: [], by: null, name: "", text: label, card: face,
    ...(stop ? { gm: { t: "note" as const, entry: run.name, block: blk.id, text: `멈추는 플래그: ${b.flags.names.get(stop) ?? "(없는 플래그)"}` } } : {}),
  });
  b.timer = {
    id: kit.id(), label, secs, ends, show: v.show, lock: v.lock, stop, card: line.id, face, presser: asOf(run)?.[0] ?? run.presser,
    entry: run.entry, name: run.name, after: blk.br.find((x) => x.k === TIMER_AFTER)?.ch ?? [], rev: run.rev, day: run.day,
  };
  b.out.timerChanged = true;
  next(run);
}
/** 멈추는 플래그가 켜졌나 — 범위가 "그 캐릭터만"이면 방에 든 캐릭터 가운데 하나라도(D11-W4-3 6장 4번) */
function stopOn(b: Board, flag: string): boolean {
  if (!flag) return false;
  return b.flags.scope.get(flag) === "char" ? alive(b).some((c) => flagOn(b, flag, c.id)) : flagOn(b, flag, null);
}
/** 제한시간의 끝 — st: stop = 플래그로 멈춤 · end = 시간이 끝남 · void = GM이 멈춤 / 새 것이 덮음 */
function endTimer(b: Board, kit: Kit, st: "stop" | "end" | "void"): Timer | null {
  const t = b.timer;
  if (!t) return null;
  b.out.fixes.push({ room: b.room, id: t.card, card: { ...t.face, st }, text: t.label });
  b.timer = null;
  b.out.timerChanged = true;
  return t;
}
/**
 * 볼 때 계산 · 요청 끝의 정리(문이 늘 불러요) — 멈추는 플래그가 켜졌으면 멈춤(끝나면 갈래 없음), 시간이 지났으면 끝 → "끝나면" 갈래.
 * 끝나면 갈래가 돌 때 그 방에 기다리는 흐름이 있으면 그 흐름은 결과 없이 끝나요(확정 2026-12-19 · D11-W4-3 2장 ③ (가)).
 * true = 무엇이 바뀜(그 요청은 settled)
 */
export function settleTimer(b: Board, kit: Kit): boolean {
  const t = b.timer;
  if (!t) return false;
  if (stopOn(b, t.stop)) {
    endTimer(b, kit, "stop");
    sys1(b, kit, "room", `"${t.label}" — 제한시간 중단.`);
    return true;
  }
  if (t.ends > kit.now) return false;
  endTimer(b, kit, "end");
  sys1(b, kit, "room", `"${t.label}" — 제한시간 종료.`);
  if (!t.after.length) return true;
  if (b.run) {
    const was = b.run.name;
    voidRun(b, kit);
    sys1(b, kit, "room", `제한시간 종료로 "${was}" 중단.`);
  }
  const presser = t.presser && b.chars.some((c) => c.id === t.presser && c.alive) ? t.presser : null;
  // 일차는 제한시간을 시작한 흐름이 본 것을 들고 가요 — 두 방의 제한시간이 같이 끝나도 일차는 한 번만 올라가요(R7)
  b.run = { id: kit.id(), entry: t.entry, name: t.name, presser, snap: t.after, rev: t.rev, pos: [{ i: 0 }], wait: null, bound: [], rollers: [], since: kit.now, day: typeof t.day === "number" ? t.day : b.day };
  b.out.runChanged = true;
  go(b, kit);
  return true;
}
/** 멈추는 플래그를 블록이 켠 그 거래에서 바로 멈춰요(요청 끝에 문이 불러요) */
export function tidyTimer(b: Board, kit: Kit): void {
  const t = b.timer;
  if (t && stopOn(b, t.stop)) {
    endTimer(b, kit, "stop");
    sys1(b, kit, "room", `"${t.label}" — 제한시간 중단.`);
  }
}
/** GM의 [제한시간 멈추기] — 결과 없이(끝나면 갈래 안 돎 · D11-W4-3 6장 6번) */
export function stopTimer(b: Board, kit: Kit): RunRes {
  const t = endTimer(b, kit, "void");
  if (!t) return { ok: false, why: "no_run" };
  sys1(b, kit, "room", `GM — 제한시간 "${t.label}" 중단.`);
  return { ok: true };
}
/** 남은 시간 고치기(W9-⑤ · GM 도구) — 지금부터 secs초 뒤에 끝나요 */
export function setTimer(b: Board, kit: Kit, secs: number): RunRes {
  const t = b.timer;
  if (!t) return { ok: false, why: "no_run" };
  const ends = kit.now + secs * 1000;
  const face: TimerCard = { ...t.face, ends: new Date(ends).toISOString(), secs: Math.max(t.face.secs, secs) };
  b.timer = { ...t, ends, face };
  b.out.fixes.push({ room: b.room, id: t.card, card: face, text: t.label });
  b.out.timerChanged = true;
  sys1(b, kit, "room", `GM — 제한시간 "${t.label}" 남은 시간 변경.`);
  return { ok: true };
}
/** 제한시간의 겉(그 방을 읽는 사람 — 머리줄 칩 · 막대) */
export type TimerFace = { label: string; ends: string; show: boolean; lock: boolean };
export const timerFace = (b: Board): TimerFace | null => (b.timer ? { label: b.timer.label, ends: new Date(b.timer.ends).toISOString(), show: b.timer.show, lock: b.timer.lock } : null);

/* ── 시간 넘기기 ── */

export function passTime(b: Board, kit: Kit, run: Run, blk: Extract<Block, { t: "time" }>): void {
  const v: TimeV = blk.v;
  if (v.mode !== "day") {
    // 시간대(W5-③-가) — 그 방만 바뀌고 일차는 그대로(확정 2026-12-20 · D11-W5-3 2장 ①)
    if (v.sleep) {
      // 잠자기 — "잠자기마다" 줄어드는 생존 게이지(W7-④) · 상태마다 저절로 회복(세계 설정 › 상태 — W8-①-나). 이 방의 살아 있는 캐릭터 모두
      const texts: string[] = [];
      for (const c of alive(b)) {
        const s = b.sheets.get(c.id);
        const ch: Change[] = [];
        const t = s && sleepOver(s, kit, ch);
        if (t && t !== s) b.sheets.set(c.id, t);
        if (ch.length) texts.push(`${c.name} ${changeText(ch, kit)}`);
      }
      if (texts.length) sys1(b, kit, "room", AT.sleep(texts));
    }
    if (!b.dayRules.tzOn) {
      gmNote(b, kit, run, blk.id, "시간대를 끈 세계 — 건너뜀");
      return next(run);
    }
    const n = b.dayRules.tzN.length;
    const cur = tzFit(b.dayRules, b.tz);
    let to: number;
    if (v.mode === "next") to = tzNext(b.dayRules, cur);
    else {
      const got = tzOf(b.dayRules, v.tod);
      if (got === null) {
        gmNote(b, kit, run, blk.id, "이 세계에 없는 시간대 — 건너뜀");
        return next(run);
      }
      to = got;
    }
    if (to === cur || n < 2) {
      gmNote(b, kit, run, blk.id, `시간대 변경 없음 — 현재 ${tzName(b.dayRules, cur)}`);
      return next(run);
    }
    b.tz = to;
    b.out.tzs.set(b.room, to);
    emit(b, kit, { room: b.room, kind: "sys", scope: "room", to: [], by: null, name: "", text: tzLine(b.dayRules, b.day, to, v.msg) });
    return next(run);
  }
  // 흐름이 본 일차일 때만 하나 올려요(R7 — 두 방이 거의 동시에 눌러도 한 번)
  if (run.day !== b.day) {
    gmNote(b, kit, run, blk.id, `이미 ${b.day}일차 — 일차 넘기기 건너뜀`);
    return next(run);
  }
  if (b.day >= FLOW.time.dayMax) {
    gmNote(b, kit, run, blk.id, "일차 최대치 — 넘기기 건너뜀");
    return next(run);
  }
  b.day++;
  run.day = b.day;
  b.out.day = b.day;
  // "다음 스토리까지"는 일차가 넘어갈 때 끝나요(D11-W7-5 12-7 ③) — 이 뒤로 걸리는 줄은 새 일차의 것이에요. 이 방에 없는 캐릭터는 실을 때 치워요
  for (const [id, s] of b.sheets) b.sheets.set(id, endOf(s, "story"));
  // 일차가 바뀐 순간(D11 6장) — "세계 일차마다" 게이지와 펫의 배고픔. 이 방에 없는 캐릭터는 실을 때 넘어간 수로 따라와요
  if (kit.live) {
    kit.live.dayN++;
    for (const [id, s] of b.sheets) {
      const t = liveFresh(s, kit);
      if (t !== s) b.sheets.set(id, t);
    }
  }
  const card: DayCard = { v: 1, t: "day", day: b.day };
  emit(b, kit, { room: "*", kind: "day", scope: "room", to: [], by: null, name: "", text: dayLine(b.dayRules, b.day, v.msg), card });
  b.out.notes.push({ kind: "w_story", to: "world" });
  next(run);
}

/* ── 엔딩 ── */

export function showEnding(b: Board, kit: Kit, run: Run, blk: Extract<Block, { t: "ending" }>): void {
  const v: EndingV = blk.v;
  const def = b.endings.get(v.name);
  if (!def) {
    gmNote(b, kit, run, blk.id, "엔딩 목록에 없는 엔딩 — 건너뜀");
    return next(run);
  }
  const who = v.to === "room" ? alive(b).map((c) => c.id) : v.to === "presser" ? (asOf(run) ?? (run.presser ? [run.presser] : [])).filter((id) => alive(b).some((c) => c.id === id)) : [];
  const card: EndingCard = { v: 1, t: "ending", name: def.n, pic: def.pic ?? null, ...(def.fit ? { fit: def.fit } : {}), ...shownCard(v), card: def.card, extra: v.body, to: v.to, who: who.map((id) => ({ id, n: nameOf(b, id) })) };
  emit(b, kit, { room: b.room, kind: "ending", scope: "room", to: [], by: null, name: "", text: def.n, card });
  // 기록은 엔딩 수집 시스템을 따라요 — 끈 세계도 카드는 보여 줘요(D11-W4-3 6장 20번)
  if (b.sys.endings) {
    b.out.endings.push({ ending: v.name, chars: v.to === "world" ? "world" : who, at: kit.dex?.spot?.() ?? { p: "", d: 0 } });
    if (v.to === "world") for (const c of alive(b)) b.seen.add(`${c.id}:${v.name}`);
    else for (const id of who) b.seen.add(`${id}:${v.name}`);
  }
  b.out.notes.push({ kind: "w_story", to: v.to === "world" ? "world" : "room" });
  next(run);
}

/* ── 잠깐 멈춤 ── */

/** 서버는 기다리지 않아요 — 다음 줄을 sec초 뒤에 보여 주라는 표시 줄만(D11-W4-3 6장 8번) */
export function pause(b: Board, kit: Kit, run: Run, blk: Extract<Block, { t: "pause" }>): void {
  const v: PauseV = blk.v;
  const card: PauseCard = { v: 1, t: "pause", sec: v.sec, dots: v.dots };
  emit(b, kit, { room: b.room, kind: "pause", scope: "room", to: [], by: null, name: "", text: "", card });
  next(run);
}
