/**
 * 투두 / 위시 항목의 "내용" 칸(D5 7-7 · 15장 E todo) — 문(검사 · 저장)과 화면(읽기)이 같이 써요.
 *
 * 항목 하나 = 글 한 줄. data = { v, body(굵게만 — D5 7-1 끝줄), links: [https 주소], done, done_at }
 * - 공개 범위 칸은 쓰지 않아요(게시판을 따라감 — D3 5-2 · 16 문서 7장). 글 표의 vis는 늘 "all".
 * - 넣기 · 체크 · 고치기는 그 게시판에 쓸 수 있는 사람이면 남이 넣은 항목에도 돼요(D2 8장 13번 · can post.edit).
 * - 찾기용 글 = 제목 · 내용 · 태그(D4 3-10).
 * - 옛 모양(seed의 body가 그냥 글자)도 읽어요(D5 4-3).
 */

import { TODO_MODES } from "@/lib/config/keys";
import { MEMO_MAX, TODO_LINKS } from "@/lib/config/limits";
import { blocksFromText, EMPTY_BLOCKS, normalizeBlocks, plainText, type Blocks } from "@/lib/richtext/blocks";
import { checkLink } from "./validate";

export type TodoMode = (typeof TODO_MODES)[number];
export type TodoData = { body: Blocks; links: string[]; done: boolean; done_at: string | null };

export function readTodo(data: unknown): TodoData {
  const o = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  const body = typeof o.body === "string" ? blocksFromText(o.body) : (normalizeBlocks(o.body ?? EMPTY_BLOCKS, "bold") ?? EMPTY_BLOCKS);
  const links = Array.isArray(o.links) ? o.links.filter((x): x is string => typeof x === "string" && checkLink(x).ok) : [];
  const done = o.done === true;
  return { body, links, done, done_at: done && typeof o.done_at === "string" ? o.done_at : null };
}

export function todoData(t: TodoData): Record<string, unknown> & { v: 1 } {
  return { v: 1, body: t.body, links: t.links, done: t.done, done_at: t.done ? t.done_at : null };
}

/** 내용 — 굵게만 · MEMO_MAX */
export function checkTodoBody(raw: unknown): { ok: true; value: Blocks; plain: string } | { ok: false; field: "body" } {
  const b = normalizeBlocks(raw ?? EMPTY_BLOCKS, "bold");
  if (!b) return { ok: false, field: "body" };
  const plain = plainText(b);
  return [...plain].length <= MEMO_MAX ? { ok: true, value: b, plain } : { ok: false, field: "body" };
}

/** 링크 — https만(URL_RULE) · TODO_LINKS까지 · 같은 주소는 한 번 */
export function checkTodoLinks(raw: unknown): { ok: true; value: string[] } | { ok: false; field: "links" } {
  if (raw === undefined) return { ok: true, value: [] };
  if (!Array.isArray(raw) || raw.length > TODO_LINKS) return { ok: false, field: "links" };
  const out: string[] = [];
  for (const x of raw) {
    const c = checkLink(typeof x === "string" ? withScheme(x) : x);
    if (!c.ok) return { ok: false, field: "links" };
    if (!out.includes(c.value)) out.push(c.value);
  }
  return { ok: true, value: out };
}

/** 주소 앞에 https://를 안 붙여 쓴 것은 붙여서 봐요(시안 7-1 "링크 주소 붙이기") · http://는 그대로 둬서 거절돼요 */
export function withScheme(raw: string): string {
  const v = raw.trim();
  return /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v}`;
}

/** 링크를 보일 때 — 앞의 https://와 끝의 /를 뺀 짧은 글자(시안 7-1) */
export function shortLink(url: string): string {
  return url.replace(/^https:\/\//, "").replace(/\/$/, "");
}

export function todoSearchText(title: string, plain: string, tags: string[]): string {
  return [title, plain, ...tags].join(" ");
}

/** 태그 칸의 글 → 태그(띄어쓰기 · 쉼표로 여러 개 · 앞의 # 빼기 · 같은 것은 한 번 — 시안 7-1 splitTags) */
export function splitTags(raw: string): string[] {
  return String(raw || "")
    .split(/[\s,]+/)
    .map((t) => t.replace(/^#+/, "").trim())
    .filter((t, k, a) => t && a.indexOf(t) === k);
}
