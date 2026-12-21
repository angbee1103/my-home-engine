/**
 * 로그 줄 → 책에 넣을 덩어리(F15 · 시안 9-7 "넣을 것").
 *
 * - 장: 로그 가져오기 4단계에서 "장 시작"에 쓴 이름이 장 제목이에요(시안 9-7 02:55 고침). 첫 장 표시 앞의 줄은 이름 없는 첫 장.
 * - 잡담(chat 탭): 빼기 / 작게 넣기 · 상태 변화 칩: 넣기 / 빼기(설정).
 * - 글꼴에 없는 글자(이모지 등)는 빼고 그 수를 세요 — 미리보기와 PDF가 같은 글자만 그리게(점검표에 한 줄).
 */

import type { LogLine, LogSpeaker } from "@/lib/data/log";
import type { RollGrade } from "@/lib/data/log";
import type { BookSettings } from "./settings";

export type Block =
  | { k: "say"; who: string; color: string; text: string }
  | { k: "narr"; text: string }
  | { k: "doc"; text: string }
  | { k: "chat"; who: string; color: string; text: string }
  | { k: "stat"; text: string }
  | { k: "sep"; text: string }
  | { k: "end"; text: string }
  /** 주사위 카드 — 로그 보기의 카드와 같은 칸(식은 로그 그대로 · target · dice · dmg는 막대 · 눈 · 피해) */
  | { k: "dice"; who: string; skill: string; expr: string; result: string; value: string; grade: RollGrade; target: number | null; dice: number[]; dmg: number | null };

export type Chapter = { no: number; title: string; blocks: Block[] };

export type BookContent = { chapters: Chapter[]; dropped: number; firstDice: { chap: number; block: number } | null };

const DEFAULT_COLOR = "#555555";

/** 글자를 고르는 거름 — 그 글꼴로 그릴 수 있는 글자만 남기고 뺀 수를 셈 */
export function cleaner(keep: (cp: number) => boolean) {
  let dropped = 0;
  const clean = (s: string) => {
    let out = "";
    for (const ch of s.replace(/\t/g, " ").replace(/\r\n?/g, "\n")) {
      const cp = ch.codePointAt(0)!;
      if (ch === "\n" || ch === " " || keep(cp)) out += ch;
      else if (cp > 0x20) dropped++;
    }
    return out;
  };
  return { clean, dropped: () => dropped };
}

export function bookContent(lines: LogLine[], speakers: LogSpeaker[], s: Pick<BookSettings, "chat" | "stat">, keep: (cp: number) => boolean): BookContent {
  const { clean, dropped } = cleaner(keep);
  const color = new Map(speakers.map((p) => [p.name, p.color]));
  const chapters: Chapter[] = [];
  let cur: Chapter | null = null;
  let firstDice: BookContent["firstDice"] = null;
  const open = (title: string) => {
    cur = { no: chapters.length + 1, title: clean(title).trim(), blocks: [] };
    chapters.push(cur);
    return cur;
  };

  for (const l of lines) {
    if (l.chapter !== undefined) open(l.chapter);
    const c: Chapter = cur ?? open("");
    const push = (b: Block) => c.blocks.push(b);
    if (l.tab === "chat") {
      if (s.chat === "keep" && l.text.trim()) push({ k: "chat", who: clean(l.who), color: color.get(l.who) ?? DEFAULT_COLOR, text: clean(l.text) });
      continue;
    }
    const text = clean(l.text);
    switch (l.kind) {
      case "say":
        if (text.trim()) push({ k: "say", who: clean(l.who), color: color.get(l.who) ?? DEFAULT_COLOR, text });
        break;
      case "dice": {
        const d = l.dice;
        if (!d) {
          if (text.trim()) push({ k: "narr", text });
          break;
        }
        if (!firstDice) firstDice = { chap: chapters.length - 1, block: c.blocks.length };
        // 로그 보기의 카드와 같은 글 · 칸(식은 로그 그대로 — 기준치는 막대 아래 "기준 N"으로 보여요)
        push({
          k: "dice",
          who: clean(l.who),
          skill: clean(d.skill || ""),
          expr: clean(d.expr || ""),
          result: clean(d.result || ""),
          value: d.value !== null ? String(d.value) : "-",
          grade: d.grade,
          target: d.target,
          dice: d.dice.slice(0, 40),
          dmg: d.dmg,
        });
        break;
      }
      case "stat": {
        if (!s.stat) break;
        const st = l.stat;
        const t = st ? `${l.who ? `${l.who} · ` : ""}${st.name} ${st.from} → ${st.to}` : l.text;
        if (t.trim()) push({ k: "stat", text: clean(t) });
        break;
      }
      case "sep":
        push({ k: "sep", text: text.trim() });
        break;
      case "end":
        if (text.trim()) push({ k: "end", text });
        break;
      case "doc":
        if (text.trim()) push({ k: "doc", text });
        break;
      default:
        if (text.trim()) push({ k: "narr", text });
    }
  }
  // 줄이 하나도 없는 장은 빼요(장 표시만 있고 줄을 다 지운 경우) — 번호는 다시 매겨요
  const kept = chapters.filter((c) => c.blocks.length > 0);
  kept.forEach((c, i) => (c.no = i + 1));
  if (firstDice) {
    const fd = firstDice as { chap: number; block: number };
    const ch = chapters[fd.chap]!;
    const k = kept.indexOf(ch);
    firstDice = k >= 0 ? { chap: k, block: fd.block } : null;
  }
  return { chapters: kept, dropped: dropped(), firstDice };
}
