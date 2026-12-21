"use client";
/**
 * 한 흐름이 한꺼번에 낸 줄을 차례로 띄워요(W4-① 고침 2026-12-18) — "계속 가요" → 1초 → "합류했어요". 셈은 `lib/world/stagger.ts`.
 * - 캐릭터 글이 아닌 줄(시스템 · MPC · 직접 쓴 이름 · 카드)이 앞 줄과 거의 같은 때(RUN_LINE.burst 안 — 한 거래에서 나온 줄)에 적혔으면 기다렸다가 RUN_LINE.gap마다 하나씩.
 *   실시간은 줄을 하나씩 보내고 다시 받기는 한꺼번에 주는데, 둘 다 적힌 때로 가려서 같게 돼요.
 * - 기다리는 줄 뒤에 온 줄(캐릭터 글 포함)은 차례를 지키려고 같이 기다려요 — 캐릭터 글은 앞 줄이 풀릴 때 같이 풀려요.
 * - **기다림에는 끝이 있어요(RUN_LINE.cap 3초)** — 줄 선 지 3초가 지난 줄은 한꺼번에 풀어요(바쁜 방에서 채팅이 밀리지 않게 · 2026-12-21 · D11-W5-bot 4장).
 * - 잠깐 멈춤 줄(W4-③)이 막 보였으면 다음 줄은 그 초만큼 뒤에 풀려요(서버는 기다리지 않아요 — D11-W4-3 6장 8번 · 기다림의 끝도 그만큼 늘어요).
 * - 방을 처음 열 때 · 지난 글을 앞에 붙일 때 · **다른 방에 있는 동안 생긴 줄**(방을 열기 전에 적힌 줄)은 기다리지 않고 한 번에 보여요. 자료는 그대로이고 보이는 차례만이에요.
 * - **다른 앱 · 다른 탭에 갔다 돌아오면**(화면이 다시 보이면) 다시 연 것과 같아요 — 기다리던 줄은 한 번에 풀고, 그동안 생겨 돌아와서 받는 줄도 한 번에(고침 2026-12-19 · D11-W4-3 10-6-3).
 */
import { useEffect, useRef, useState } from "react";
import { RUN_LINE } from "@/lib/world/limits";
import { capFor, nextWake, releaseOld, releaseOne, startStagger, takeLines, type StaggerState } from "@/lib/world/stagger";
import type { MsgLine } from "@/lib/world/types";

export function useStagger(room: string, lines: MsgLine[]): MsgLine[] {
  // 방마다 새로 그려요(Talk의 key가 방 번호) — 연 때는 처음 한 번만 재요
  const [st, setSt] = useState<StaggerState>(() => takeLines(startStagger(Date.now()), room, lines, Date.now()));
  // 받은 줄이 바뀌면 그린 차례에 바로 맞춰요(효과로 미루면 기다릴 줄이 한 번 번쩍 보여요)
  const cur = st.room === room && st.lines === lines ? st : takeLines(st, room, lines);
  if (cur !== st) setSt(cur);
  const n = cur.queue.length;
  const held = new Set(cur.queue);
  const shown = n ? lines.filter((l) => !held.has(l.id)) : lines;
  // 잠깐 멈춤(W4-③): 막 보인 줄이 "잠깐 멈춤"이면 다음 줄은 그 초만큼 뒤에(그동안 화면이 "…")
  const last = shown.at(-1);
  const wait = last?.kind === "pause" && last.flow?.t === "pause" ? Math.max(RUN_LINE.gap, last.flow.sec * 1000) : RUN_LINE.gap;
  // 마지막으로 푼 때 — 새 줄이 와서 다시 재도 "1초마다 하나"가 밀리지 않게(맨 앞 줄이 줄 선 때와 마지막으로 푼 때 가운데 늦은 쪽부터 1초)
  const freed = useRef(0);
  useEffect(() => {
    if (!n) return;
    const cap = capFor(wait);
    const head = cur.queue[0]!;
    const due = Math.max(freed.current, cur.at[head] ?? Date.now()) + wait;
    const t = setTimeout(
      () =>
        setSt((s) => {
          const now = Date.now();
          const old = releaseOld(s, now, cap);
          // 기다림이 끝난 줄을 풀었으면 이번엔 그것만 · 아니면 1초가 찼을 때 한 줄
          const next = old !== s ? old : now >= due - 5 ? releaseOne(s) : s;
          if (next !== s) freed.current = now;
          return next;
        }),
      Math.min(Math.max(0, due - Date.now()), nextWake(cur, Date.now(), wait, cap)),
    );
    return () => clearTimeout(t);
  }, [n, cur, wait]);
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
