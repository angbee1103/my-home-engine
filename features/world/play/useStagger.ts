"use client";
/**
 * 한 흐름이 한꺼번에 낸 줄을 차례로 띄워요(W4-① 고침 2026-12-18) — "계속 가요" → 1초 → "합류했어요".
 * - 캐릭터 글이 아닌 줄(시스템 · MPC · 직접 쓴 이름 · 카드)이 앞 줄과 거의 같은 때(RUN_LINE.burst 안 — 한 거래에서 나온 줄)에 적혔으면 기다렸다가 RUN_LINE.gap마다 하나씩.
 *   실시간은 줄을 하나씩 보내고 다시 받기는 한꺼번에 주는데, 둘 다 적힌 때로 가려서 같게 돼요.
 * - 기다리는 줄 뒤에 온 줄(캐릭터 글 포함)은 차례를 지키려고 같이 기다려요 — 캐릭터 글은 앞 줄이 풀릴 때 같이 풀려요.
 * - 잠깐 멈춤 줄(W4-③)이 막 보였으면 다음 줄은 그 초만큼 뒤에 풀려요(서버는 기다리지 않아요 — D11-W4-3 6장 8번).
 * - 방을 처음 열 때 · 지난 글을 앞에 붙일 때 · **다른 방에 있는 동안 생긴 줄**(방을 열기 전에 적힌 줄)은 기다리지 않고 한 번에 보여요. 자료는 그대로이고 보이는 차례만이에요.
 * - **다른 앱 · 다른 탭에 갔다 돌아오면**(화면이 다시 보이면) 다시 연 것과 같아요 — 기다리던 줄은 한 번에 풀고, 그동안 생겨 돌아와서 받는 줄도 한 번에(고침 2026-12-19 · D11-W4-3 10-6-3).
 */
import { useEffect, useState } from "react";
import { RUN_LINE } from "@/lib/world/limits";
import type { MsgLine } from "@/lib/world/types";

const isRun = (l: MsgLine | undefined) => !!l && l.by !== "char";
type St = { room: string; lines: MsgLine[]; ids: ReadonlySet<string>; queue: readonly string[]; last: number | null; opened: number };

const lastRun = (lines: MsgLine[]): number | null => {
  const l = [...lines].reverse().find(isRun);
  return l ? Date.parse(l.at) : null;
};

/** 받은 줄이 바뀌었을 때 — 새로 붙은 줄 가운데 기다릴 것을 줄 세워요 */
function take(st: St, room: string, lines: MsgLine[]): St {
  const fromScratch = (): St => ({ room, lines, ids: new Set(lines.map((l) => l.id)), queue: [], last: lastRun(lines), opened: st.opened });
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
  let last = st.last;
  for (const l of fresh) {
    const at = Date.parse(l.at);
    if (queue.length || (isRun(l) && at >= st.opened - RUN_LINE.since && last !== null && Math.abs(at - last) < RUN_LINE.burst)) queue.push(l.id);
    if (isRun(l)) last = at;
  }
  return { room, lines, ids: new Set([...st.ids, ...fresh.map((l) => l.id)]), queue, last, opened: st.opened };
}

/** 한 번 풀기 — 이제 없는 줄은 버리고, 다음 흐름 줄 하나와 그 앞뒤의 캐릭터 글 */
function release(st: St): St {
  const byId = new Map(st.lines.map((l) => [l.id, l]));
  const q = st.queue.filter((id) => byId.has(id));
  let i = 0;
  while (i < q.length && !isRun(byId.get(q[i]!))) i++;
  i++;
  while (i < q.length && !isRun(byId.get(q[i]!))) i++;
  return { ...st, queue: q.slice(i) };
}

export function useStagger(room: string, lines: MsgLine[]): MsgLine[] {
  // 방마다 새로 그려요(Talk의 key가 방 번호) — 연 때는 처음 한 번만 재요
  const [st, setSt] = useState<St>(() => take({ room: "", lines: [], ids: new Set(), queue: [], last: null, opened: Date.now() }, room, lines));
  // 받은 줄이 바뀌면 그린 차례에 바로 맞춰요(효과로 미루면 기다릴 줄이 한 번 번쩍 보여요)
  const cur = st.room === room && st.lines === lines ? st : take(st, room, lines);
  if (cur !== st) setSt(cur);
  const n = cur.queue.length;
  const held = new Set(cur.queue);
  const shown = n ? lines.filter((l) => !held.has(l.id)) : lines;
  // 잠깐 멈춤(W4-③): 막 보인 줄이 "잠깐 멈춤"이면 다음 줄은 그 초만큼 뒤에(그동안 화면이 "…")
  const last = shown.at(-1);
  const wait = last?.kind === "pause" && last.flow?.t === "pause" ? Math.max(RUN_LINE.gap, last.flow.sec * 1000) : RUN_LINE.gap;
  useEffect(() => {
    if (!n) return;
    const t = setTimeout(() => setSt(release), wait);
    return () => clearTimeout(t);
  }, [n, cur.queue, wait]);
  // 화면이 다시 보이면 = 다시 연 때(그 앞에 적힌 줄은 기다리지 않음 · 기다리던 줄도 한 번에)
  useEffect(() => {
    const back = () => {
      if (document.visibilityState === "visible") setSt((s) => ({ ...s, queue: [], opened: Date.now() }));
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);
  return shown;
}
