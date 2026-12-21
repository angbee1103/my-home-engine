/**
 * 로그 줄 → 그릴 칸(F14 · 시안 9-3 Log-View의 renderVals를 코드로).
 * - 장 줄(chapter)이 있으면 그 앞에 장 머리 · 목차에 한 줄(그 장의 줄 수 — 잡담 빼고)
 * - 같은 사람이 이어 말하면 얼굴 · 이름은 처음만(cont)
 * - 잡담: 넣기 = 작게 끼워 넣음 / 접기 = 이어진 잡담을 한 묶음으로 "잡담 N줄 펼치기" / 빼기 = 안 그림
 * - 찾기: 글에 찾는 말이 있으면 표시(대소문자 무시) · 접힌 묶음은 묶음째로 셈
 */

import { useMemo } from "react";
import type { LogLine, LogSpeaker, LogView } from "@/lib/data/log";

export type Item =
  | { t: "chap"; id: string; title: string; no: number }
  | { t: "narr"; id: string; text: string; hit: boolean }
  | { t: "say"; id: string; who: string; sp: LogSpeaker | null; cont: boolean; text: string; hit: boolean }
  | { t: "dice"; id: string; line: LogLine; sp: LogSpeaker | null }
  | { t: "stat"; id: string; line: LogLine }
  | { t: "sep"; id: string; text: string }
  | { t: "end"; id: string; text: string; last: boolean }
  | { t: "doc"; id: string; who: string; text: string; hit: boolean }
  | { t: "chat"; id: string; who: string; text: string; hit: boolean }
  | { t: "fold"; id: string; sub: { id: string; who: string; text: string; hit: boolean }[]; hits: number };

export type Chapter = { id: string; title: string; n: number };

export function useLogItems(lines: LogLine[], speakers: LogSpeaker[], opt: Pick<LogView, "chat">, query: string) {
  const chat = opt.chat;
  return useMemo(() => logItemsOf(lines, speakers, { chat }, query), [lines, speakers, chat, query]);
}

/** 줄 → 그릴 칸 · 목차 · 찾은 곳(훅 없이 — 시험이 목차의 줄 수를 로그 머리와 견줘요 · 백엔드 B9) */
export function logItemsOf(lines: LogLine[], speakers: LogSpeaker[], opt: Pick<LogView, "chat">, query: string) {
  const q = query.trim().toLowerCase();
  const hit = (text: string) => !!q && text.toLowerCase().includes(q);
  const spOf = new Map(speakers.map((s) => [s.name, s]));
  const items: Item[] = [];
  const chapters: Chapter[] = [];
  let prevWho: string | null = null;
  let fold: Extract<Item, { t: "fold" }> | null = null;
  let chapNo = 0;

  for (const l of lines) {
    const id = `lg-${l.ord}`;
    if (l.chapter !== undefined) {
      chapNo++;
      const cid = `lc-${l.ord}`;
      items.push({ t: "chap", id: cid, title: l.chapter, no: chapNo });
      chapters.push({ id: cid, title: l.chapter, n: 0 });
      prevWho = null;
      fold = null;
    }
    if (l.tab === "chat") {
      if (opt.chat === "hide") continue;
      const h = hit(l.text);
      if (opt.chat === "fold") {
        if (!fold) {
          fold = { t: "fold", id: `lf-${l.ord}`, sub: [], hits: 0 };
          items.push(fold);
        }
        fold.sub.push({ id, who: l.who, text: l.text, hit: h });
        if (h) fold.hits++;
        continue;
      }
      items.push({ t: "chat", id, who: l.who, text: l.text, hit: h });
      prevWho = null;
      continue;
    }
    fold = null;
    if (!l.text && !l.dice && !l.stat && l.kind !== "sep") continue; // 장 머리만 있는 빈 줄
    if (chapters.length) chapters[chapters.length - 1]!.n++;
    const sp = l.who ? (spOf.get(l.who) ?? null) : null;
    switch (l.kind) {
      case "say": {
        const h = hit(l.text);
        items.push({ t: "say", id, who: l.who, sp, cont: prevWho === l.who && !!l.who, text: l.text, hit: h });
        prevWho = l.who;
        continue;
      }
      case "dice":
        items.push({ t: "dice", id, line: l, sp });
        break;
      case "stat":
        items.push({ t: "stat", id, line: l });
        break;
      case "sep":
        items.push({ t: "sep", id, text: l.text });
        break;
      case "end":
        items.push({ t: "end", id, text: l.text, last: /^END|생환|로스트|^fin/i.test(l.text.trim()) });
        break;
      case "doc": {
        const h = hit(l.text);
        items.push({ t: "doc", id, who: l.who, text: l.text, hit: h });
        break;
      }
      default: {
        const h = hit(l.text);
        items.push({ t: "narr", id, text: l.text, hit: h });
      }
    }
    prevWho = null;
  }
  // 접힌 묶음의 찾은 곳은 묶음 자리로(차례대로 다시 모아요)
  const order = items.flatMap((it) => (it.t === "fold" ? (it.hits ? [it.id] : []) : "hit" in it && it.hit ? [it.id] : []));
  return { items, chapters, hits: order };
}
