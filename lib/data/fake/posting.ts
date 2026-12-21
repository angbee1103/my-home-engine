/**
 * 가짜 문 — 포스팅형 글의 설정 · 대표 이미지 · 연관 포스트(F7 · D4 4-1 · D5 7-2 · D3 5-4).
 *
 * - 글 설정은 lib/data/posting.ts의 검사를 지나요(유튜브 주소만 · 색 코드만 · 정해진 값만).
 * - 대표 이미지 · 글 배경 사진도 본문 사진과 같은 붙이기 규칙(X1-15): 이 글의 것 · 내가 올린 것 · 읽을 수 있는 앨범 사진만.
 * - 연관 포스트: 내가 읽을 수 있는 포스팅 글만 묶어요(못 읽는 글을 잇는 길이 없음 — D7 E15).
 *   읽을 때는 양쪽을 다 읽을 수 있는 사람에게만 줄이 보여요(read.ts relatedOf — D7 G7).
 */

import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import { CARD_LIMITS, RELATED_FIND, RELATED_MAX } from "@/lib/config/limits";
import { checkCover, checkPostingSettings, settingsRefs, type Cover, type PostingSettings } from "../posting";
import type { Fail, FakeDb, LinkedPost, PostRow, Result } from "../types";
import { checkRefs } from "./files";
import { FORBIDDEN, linkedPost, readable } from "./read";
import { getDb } from "./store";
import { currentViewer } from "./targets";

const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", fields });

export type PostingInput = { settings: PostingSettings; cover: Cover | null; related: string[] };

/** 연관 포스트 번호 목록 검사 — 내가 읽을 수 있는 포스팅 글 · 자기 자신 빼고 · 겹침 없이 · RELATED_MAX까지 */
export function checkRelated(d: FakeDb, v: Viewer, raw: unknown, self: string | null, strict: boolean, max: number = RELATED_MAX, field = "related"): string[] | Fail {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) return strict ? invalid(field) : [];
  const out: string[] = [];
  for (const id of raw) {
    if (typeof id !== "string" || id === self || out.includes(id)) continue;
    const p = d.posts.find((x) => x.id === id);
    if (!p || p.kind !== "posting" || !readable(d, v, p)) {
      if (strict) return invalid(field); // 못 읽는 글 · 없는 글을 섞어 보냄(D7 E15)
      continue;
    }
    out.push(id);
  }
  if (out.length > max) return strict ? invalid(field) : out.slice(0, max);
  return out;
}

/**
 * 올리기 · 고치기(strict)와 쓰던 글(느슨하게)이 같이 쓰는 검사.
 * 그림은 붙일 수 있는 것인지 늘 봐요(쓰던 글에서도 — 남의 사진 번호를 끼워 넣지 못하게).
 */
export function postingInput(d: FakeDb, v: Viewer, raw: unknown, postId: string | null, strict: boolean): PostingInput | Fail {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const s = checkPostingSettings(o.settings, strict);
  if (!s.ok) return invalid(s.field);
  const c = checkCover(o.cover);
  if (!c.ok) return invalid(c.field);
  const bad = checkRefs(d, v, settingsRefs(s.value, c.value), postId);
  if (bad) return bad;
  // 고칠 때는 지금 묶여 있는 글(양쪽)이 RELATED_MAX를 넘어도 그대로 — 서버 postingOf와 같아요
  const max = postId ? Math.max(RELATED_MAX, relatedNow(d, v, postId)) : RELATED_MAX;
  const related = checkRelated(d, v, o.related, postId, strict, max);
  if (!Array.isArray(related)) return related;
  return { settings: s.value, cover: c.value, related };
}

/** 지금 이 글과 묶인 글 수(양쪽 · 읽을 수 있는 것만) */
function relatedNow(d: FakeDb, v: Viewer, postId: string): number {
  const other = new Set(d.post_links.filter((l) => l.kind === "related" && (l.a === postId || l.b === postId)).map((l) => (l.a === postId ? l.b : l.a)));
  return [...other].filter((id) => readable(d, v, d.posts.find((p) => p.id === id))).length;
}

/**
 * 이 글의 연관 포스트 줄을 새로 적어요(쓴 사람이 정한 순서 그대로).
 * 묶음은 양쪽(2026-12-19) — 이 글을 묶어 둔 줄 가운데 고치는 사람이 읽을 수 있는 줄도 같이 새로(서버 writeRelated와 같아요).
 */
export function writeRelated(db: FakeDb, v: Viewer, postId: string, ids: string[]): void {
  db.post_links = db.post_links.filter((l) => !(l.kind === "related" && (l.a === postId || (l.b === postId && readable(db, v, db.posts.find((p) => p.id === l.a))))));
  ids.forEach((b, ord) => db.post_links.push({ a: postId, b, kind: "related", ord }));
}

/**
 * 연관 포스트 찾는 창(D4 4-1 "제목으로 찾아 묶기") — 내가 읽을 수 있는 포스팅 글을 제목으로만 찾아요(D7 G5).
 * 쓸 수 있는 사람(멤버부터)만 불러요. 지금 고치는 글은 빼요.
 */
export async function find_posts(input: { q?: unknown; exclude?: unknown; ids?: unknown }): Promise<Result<LinkedPost[]>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!v.id || !isOk(can(v, "draft.own", { owner_id: v.id }))) return FORBIDDEN; // 글을 쓰는 사람(승인된 사람)만 — 손님 쪽은 쓸 일이 없어요
  // 번호로 받기(쓰던 글을 이어 쓸 때 묶어 둔 글의 제목) — 읽을 수 있는 것만 · 받은 차례대로
  if (Array.isArray(input.ids)) {
    // 프로필의 로그 탭도 이 길로 제목을 되찾아요(F10 — CARD_LIMITS.logs까지)
    const ids = input.ids.filter((x): x is string => typeof x === "string").slice(0, Math.max(RELATED_MAX, CARD_LIMITS.logs));
    const found = ids.map((id) => d.posts.find((p) => p.id === id)).filter((p): p is PostRow => !!p && p.kind === "posting" && readable(d, v, p));
    return { ok: true, data: found.map(linkedPost) };
  }
  const q = typeof input.q === "string" ? input.q.trim().toLowerCase() : "";
  const exclude = typeof input.exclude === "string" ? input.exclude : null;
  const hits = d.posts
    .filter((p): p is PostRow => p.kind === "posting" && p.id !== exclude && readable(d, v, p))
    .filter((p) => !q || p.title.toLowerCase().includes(q))
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    .slice(0, RELATED_FIND)
    .map(linkedPost);
  return { ok: true, data: hits };
}
