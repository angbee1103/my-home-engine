/**
 * TRPG 로그의 묶음(24 문서 8장 ⑤ · 백엔드 B9 · D10-B9) — 가짜 문 · 서버 문 · 화면이 같이 쓰는 계산.
 *
 * - **묶음** = 로그 줄 여러 개(LOG_CHUNK.lines 안팎)를 한 덩어리로. **메인과 잡담은 따로** 묶어요(잡담을 뺀 보기면 잡담 묶음은 안 받게).
 *   줄이 길어 크기 끝(LOG_CHUNK.bytes)에 닿으면 줄 수보다 일찍 끊어요.
 * - 줄의 `ord`는 가져올 때 문이 매긴 차례예요. 그 로그 안에서는 바뀌지 않아서 장 위치 · 찾기 자리 · 읽던 자리가 묶음과 상관없이 같아요.
 *   V1에는 줄 하나만 고치는 문이 없어요 — 로그 편집도 가져오기로 통째로 바꾸고, 그때마다 처음부터 다시 묶어요(D10-B9 2장).
 * - **머리**(목차 · 나오는 화자 이름 · 판 · 줄 수)는 묶음과 따로 둬서, 로그를 열 때 묶음을 다 받지 않아도 목차 · 등장인물이 다 보여요.
 * - 판(`rev`) = 로그 내용의 지문. 다시 가져오면 바뀌어요 — 나눠 받는 사이에 로그가 바뀌면 문이 "다시 불러와요"로 알려 줘요.
 *
 * 두 문(가짜 · 서버)이 같은 줄에서 같은 묶음 · 같은 판 · 같은 크기를 내야 해요(정답지가 두 문의 답을 견줘요).
 */

import { LOG_CHUNK } from "@/lib/config/limits";
import type { LogLine, LogTab, LogView } from "@/lib/data/log";

/** 묶음 하나의 머리 — 줄 없이(로그를 열 때 이것만 다 받아요) */
export type LogPart = { key: string; tab: LogTab; no: number; first: number; last: number; n: number; bytes: number };
/** 목차 한 줄 — 장이 시작하는 줄의 차례 · 장 제목 · 그 장의 줄 수(잡담 빼고 — 로그 보기의 목차와 같은 셈) */
export type LogToc = { ord: number; title: string; n: number };
export type LogChunk = LogPart & { lines: LogLine[] };
export type LogPack = { rev: string; total: number; names: string[]; toc: LogToc[]; chunks: LogChunk[] };

export const EMPTY_PACK: LogPack = Object.freeze({ rev: "", total: 0, names: [], toc: [], chunks: [] }) as LogPack;

const TABS: readonly LogTab[] = ["main", "chat"];
const KEY = /^(main|chat):(\d{1,5})$/;

export const partKey = (tab: LogTab, no: number) => `${tab}:${no}`;
export const isPartKey = (v: unknown): v is string => typeof v === "string" && KEY.test(v);

const enc = new TextEncoder();
/** 글로 적었을 때의 크기(바이트) — 두 문이 같은 값을 내도록 JSON 그대로 셈 */
export const jsonBytes = (x: unknown) => enc.encode(JSON.stringify(x)).length;

/** 묶음에 담는 줄의 모양(빈 칸은 빼요 — 받은 줄과 보낸 줄이 글자까지 같게) */
export function slimLine(l: LogLine): LogLine {
  return {
    ord: l.ord,
    at: l.at,
    tab: l.tab,
    who: l.who,
    kind: l.kind,
    text: l.text,
    ...(l.dice ? { dice: l.dice } : {}),
    ...(l.stat ? { stat: l.stat } : {}),
    ...(l.chapter !== undefined ? { chapter: l.chapter } : {}),
  };
}

/** 지문(FNV-1a 32비트 · 글자 하나씩) — 보안용이 아니라 "바뀌었나"를 보는 판 번호 */
function fnv(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** 목차에 세는 줄인가(로그 보기 useLogItems와 같은 셈 — 잡담 · 장 머리만 있는 빈 줄은 빼요) */
const tocCounts = (l: LogLine) => l.tab !== "chat" && (!!l.text || !!l.dice || !!l.stat || l.kind === "sep");

/** 줄(차례대로) → 묶음 · 목차 · 이름 · 판 */
export function packLog(lines: readonly LogLine[], size: { lines: number; bytes: number } = LOG_CHUNK): LogPack {
  if (!lines.length) return EMPTY_PACK;
  const sorted = [...lines].sort((a, b) => a.ord - b.ord).map(slimLine);
  const chunks: LogChunk[] = [];
  for (const tab of TABS) {
    let cur: LogLine[] = [];
    let curBytes = 2;
    const close = () => {
      if (!cur.length) return;
      chunks.push({ key: partKey(tab, chunks.filter((c) => c.tab === tab).length), tab, no: chunks.filter((c) => c.tab === tab).length, first: cur[0]!.ord, last: cur[cur.length - 1]!.ord, n: cur.length, bytes: jsonBytes(cur), lines: cur });
      cur = [];
      curBytes = 2;
    };
    for (const l of sorted) {
      if (l.tab !== tab) continue;
      const b = jsonBytes(l) + 1;
      if (cur.length && (cur.length >= size.lines || curBytes + b > size.bytes)) close();
      cur.push(l);
      curBytes += b;
    }
    close();
  }
  const toc: LogToc[] = [];
  for (const l of sorted) {
    if (l.chapter !== undefined) toc.push({ ord: l.ord, title: l.chapter, n: 0 });
    if (toc.length && tocCounts(l)) toc[toc.length - 1]!.n++;
  }
  const names = [...new Set(sorted.map((l) => l.who).filter(Boolean))].sort();
  const rev = `${sorted.length.toString(36)}-${fnv(JSON.stringify(chunks.map((c) => c.lines)))}`;
  return { rev, total: sorted.length, names, toc, chunks };
}

export const headOf = (c: LogChunk): LogPart => ({ key: c.key, tab: c.tab, no: c.no, first: c.first, last: c.last, n: c.n, bytes: c.bytes });

/* ── 나눠 받기 — 어느 묶음을 받을까 ─────────────────────── */

type Chat = LogView["chat"];
/** 이 보기에 필요한 탭(잡담 빼기면 메인만) */
const tabsFor = (chat: Chat): LogTab[] => (chat === "hide" ? ["main"] : ["main", "chat"]);

function byTab(parts: readonly LogPart[], tab: LogTab): LogPart[] {
  return parts.filter((p) => p.tab === tab).sort((a, b) => a.no - b.no);
}

/**
 * 받은 묶음으로 **빈틈없이 그릴 수 있는 끝 차례**(이 차례까지는 필요한 탭의 줄이 다 있어요).
 * 모든 필요한 묶음을 받았으면 Infinity · 아무것도 못 그리면 -1.
 */
export function frontierOf(parts: readonly LogPart[], loaded: ReadonlySet<string>, chat: Chat): number {
  let f = Infinity;
  for (const tab of tabsFor(chat)) {
    const list = byTab(parts, tab);
    let i = 0;
    while (i < list.length && loaded.has(list[i]!.key)) i++;
    if (i === list.length) continue; // 이 탭은 다 받음
    // 다음 묶음 바로 앞까지는 그려도 돼요(그 사이에 이 탭의 줄이 없으니까)
    f = Math.min(f, list[i]!.first - 1);
  }
  return f;
}

/**
 * 다음에 받을 묶음 — 그릴 수 있는 끝을 가장 앞에서 막고 있는 탭의 다음 묶음부터 차례로.
 * - upTo가 없으면: 크기가 budget을 넘을 때까지(적어도 하나)
 * - upTo가 있으면: 그릴 수 있는 끝이 upTo에 닿을 때까지(Infinity = 끝까지)
 * 한 번에 LOG_CHUNK.perCall개까지(받는 답 하나가 커지지 않게 — 나머지는 다시 불러요).
 */
export function nextKeys(parts: readonly LogPart[], loaded: ReadonlySet<string>, chat: Chat, opt: { budget?: number; upTo?: number; max?: number; cap?: number } = {}): string[] {
  const have = new Set(loaded);
  const out: string[] = [];
  const max = opt.max ?? LOG_CHUNK.perCall;
  let bytes = 0;
  while (out.length < max) {
    const f = frontierOf(parts, have, chat);
    if (f === Infinity) break;
    if (opt.upTo !== undefined && f >= opt.upTo) break;
    if (opt.upTo === undefined && out.length && bytes >= (opt.budget ?? LOG_CHUNK.first)) break;
    // 끝을 막고 있는 묶음(f + 1에서 시작하는 필요한 탭의 첫 안 받은 묶음)
    let pick: LogPart | null = null;
    for (const tab of tabsFor(chat)) {
      const next = byTab(parts, tab).find((p) => !have.has(p.key));
      if (next && next.first - 1 === f && (!pick || next.first < pick.first)) pick = next;
    }
    if (!pick) break;
    // 끝(cap)을 넘기는 묶음은 다음 번에(적어도 하나는 받아요)
    if (opt.cap !== undefined && out.length && bytes + pick.bytes > opt.cap) break;
    have.add(pick.key);
    out.push(pick.key);
    bytes += pick.bytes;
  }
  return out;
}

/**
 * 로그를 열 때 처음 받을 묶음(두 문이 같은 셈).
 * 묶음 목록 · 목차 · 화자 이름(extra — 긴 로그일수록 커요)까지 더해 LOG_CHUNK.firstMax를 넘지 않게 · 적어도 하나.
 */
export const firstKeys = (parts: readonly LogPart[], chat: Chat, extra = 0) =>
  nextKeys(parts, new Set(), chat, { budget: LOG_CHUNK.first, cap: Math.max(0, LOG_CHUNK.firstMax - extra) });

/** firstKeys의 extra — 열 때 묶음과 함께 가는 머리(묶음 목록 · 목차 · 화자 이름)의 크기 */
export const headBytes = (parts: readonly LogPart[], toc: readonly LogToc[], names: readonly string[]) => jsonBytes({ parts, toc, names });

/**
 * 화면에 그릴 줄 — 받은 줄 가운데 그릴 수 있는 끝까지 · 차례대로.
 * 잡담을 뺀 보기에서 잡담 줄에 걸린 장 제목은 목차로 채워요(잡담 묶음을 안 받아도 장 머리가 보이게).
 */
export function visibleLines(lines: readonly LogLine[], parts: readonly LogPart[], loaded: ReadonlySet<string>, toc: readonly LogToc[], chat: Chat): LogLine[] {
  const f = frontierOf(parts, loaded, chat);
  const tabs = tabsFor(chat);
  const out = lines.filter((l) => l.ord <= f && tabs.includes(l.tab));
  if (chat === "hide") {
    const have = new Set(out.filter((l) => l.chapter !== undefined).map((l) => l.ord));
    for (const t of toc) if (t.ord <= f && !have.has(t.ord)) out.push({ ord: t.ord, at: null, tab: "chat", who: "", kind: "narr", text: "", chapter: t.title });
  }
  return out.sort((a, b) => a.ord - b.ord);
}
