/**
 * 흐름 줄 차례로 띄우기의 셈(화면 쪽 `features/world/play/useStagger.ts`가 써요 — React 없이 시험하려고 따로 둬요).
 * - 캐릭터 글이 아닌 줄(시스템 · MPC · 직접 쓴 이름 · 카드)이 앞 흐름 줄과 거의 같은 때(RUN_LINE.burst 안 — 한 거래에서 나온 줄)에 적혔으면 줄을 세우고 RUN_LINE.gap마다 하나씩.
 * - 줄 선 것 뒤에 온 줄(캐릭터 글 포함)은 차례를 지키려고 같이 줄을 서요.
 * - **기다림의 끝(RUN_LINE.cap)**: 줄 선 지 이만큼 지난 줄은 한꺼번에 풀어요 — 바쁜 방에서 흐름 줄이 쌓여 채팅이 수십 초 밀리던 것(세계형 봇 시연 2026-12-21 · D11-W5-bot 3-1 · 4장 (가)).
 *   "잠깐 멈춤"이 막 보였으면 그 멈춤 시간만큼은 끝이 늘어나요(GM이 일부러 둔 틈은 그대로).
 */
import { RUN_LINE } from "./limits";
import type { MsgLine } from "./types";

export const isRun = (l: MsgLine | undefined) => !!l && l.by !== "char";
/** queue = 줄 선 줄 번호(차례대로) · at = 줄 선 때(이 기기의 시계) · last = 마지막 흐름 줄의 적힌 때 · opened = 방을 연 때 */
export type StaggerState = { room: string; lines: MsgLine[]; ids: ReadonlySet<string>; queue: readonly string[]; at: Readonly<Record<string, number>>; last: number | null; opened: number };

const lastRun = (lines: MsgLine[]): number | null => {
  const l = [...lines].reverse().find(isRun);
  return l ? Date.parse(l.at) : null;
};

export function startStagger(now: number): StaggerState {
  return { room: "", lines: [], ids: new Set(), queue: [], at: {}, last: null, opened: now };
}

/** 받은 줄이 바뀌었을 때 — 새로 붙은 줄 가운데 기다릴 것을 줄 세워요 */
export function takeLines(st: StaggerState, room: string, lines: MsgLine[], now: number = Date.now()): StaggerState {
  const fromScratch = (): StaggerState => ({ room, lines, ids: new Set(lines.map((l) => l.id)), queue: [], at: {}, last: lastRun(lines), opened: st.opened });
  if (st.room !== room) return fromScratch();
  // 알던 줄 가운데 가장 뒤의 것 다음부터가 새 줄(앞에 붙은 지난 글은 기다리지 않음)
  let tail = -1;
  lines.forEach((l, i) => {
    if (st.ids.has(l.id)) tail = i;
  });
  // 처음 받은 것 · 통째로 다시 받은 것(알던 줄이 하나도 없음)은 기다리지 않아요 — 방을 열 때 지난 줄이 1초씩 나오면 안 돼요
  if (tail === -1) return fromScratch();
  const fresh = lines.slice(tail + 1).filter((l) => !st.ids.has(l.id));
  const queue = [...st.queue];
  const at = { ...st.at };
  let last = st.last;
  for (const l of fresh) {
    const t = Date.parse(l.at);
    if (queue.length || (isRun(l) && t >= st.opened - RUN_LINE.since && last !== null && Math.abs(t - last) < RUN_LINE.burst)) {
      queue.push(l.id);
      at[l.id] = now;
    }
    if (isRun(l)) last = t;
  }
  return { room, lines, ids: new Set([...st.ids, ...fresh.map((l) => l.id)]), queue, at, last, opened: st.opened };
}

/** 한 번 풀기 — 이제 없는 줄은 버리고, 다음 흐름 줄 하나와 그 앞뒤의 캐릭터 글 */
export function releaseOne(st: StaggerState): StaggerState {
  const byId = new Map(st.lines.map((l) => [l.id, l]));
  const q = st.queue.filter((id) => byId.has(id));
  let i = 0;
  while (i < q.length && !isRun(byId.get(q[i]!))) i++;
  i++;
  while (i < q.length && !isRun(byId.get(q[i]!))) i++;
  return { ...st, queue: q.slice(i) };
}

/** 기다림의 끝 — 이만큼 지난 줄(앞에서부터)을 한꺼번에 풀어요. 바뀐 것이 없으면 같은 판을 돌려줘요 */
export function releaseOld(st: StaggerState, now: number, cap: number): StaggerState {
  let i = 0;
  while (i < st.queue.length && now - (st.at[st.queue[i]!] ?? now) >= cap) i++;
  return i ? { ...st, queue: st.queue.slice(i) } : st;
}

/** 다음에 깰 때 — 한 줄 풀기(wait 뒤) · 맨 앞 줄의 기다림이 끝나는 때 가운데 빠른 쪽(ms · 0 이상) */
export function nextWake(st: StaggerState, now: number, wait: number, cap: number): number {
  const head = st.queue[0];
  const old = head === undefined ? Infinity : (st.at[head] ?? now) + cap - now;
  return Math.max(0, Math.min(wait, old));
}

/** 기다림의 끝 — 잠깐 멈춤이 막 보였으면 그 멈춤만큼 늘려요 */
export const capFor = (wait: number) => Math.max(RUN_LINE.cap, wait + RUN_LINE.gap);
