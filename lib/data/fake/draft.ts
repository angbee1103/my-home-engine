/**
 * 가짜 문 — 쓰던 글 · 고치던 내용(D3 5-6 · D4 3-4 · DRAFT_PER).
 *
 * 누가: **본인만** 읽고 써요. 주인도 남의 쓰던 글은 못 봐요(D7 — "남의 고치던 내용을 주인도 못 읽는지").
 * - 새 글의 쓰던 글 = 그 게시판에 글을 쓸 수 있는 사람(post.create)
 * - 고치던 내용 = 그 글을 고칠 수 있는 사람(post.edit — 쓴 사람)
 * 한 사람에 게시판마다 새 글 하나 + 고치는 글마다 하나예요. 다시 저장하면 덮어써요.
 * 올라가 있는 글은 [고친 내용 저장]을 누르기 전까지 바뀌지 않아요(이 문은 posts를 건드리지 않음).
 */

import { can, isOk } from "@/lib/auth/can";
import type { BoardRow, DraftData, DraftInput, DraftItem, DraftRow, Fail, FakeDb, PostRow, Result } from "../types";
import type { Viewer } from "@/lib/auth/types";
import { draftAllowed, memoDraft } from "../drafts";
import { checkTags, checkText, checkVis, failsOf, invalidOf } from "../validate";
import { BODY_MAX, TITLE_MAX } from "@/lib/config/limits";
import { imageRefs, normalizeBlocks, plainText, videoRefs } from "@/lib/richtext/blocks";
import { settingsRefs } from "../posting";
import { attachToDraft, checkMediaKinds, checkRefs, dropDraftFiles } from "./files";
import { postingInput } from "./posting";
import { cardInput } from "./card";
import { cardRefs } from "../card";
import { FORBIDDEN, NOT_FOUND } from "./read";
import { getDb, mutate } from "./store";
import { boardTarget, currentViewer, postTarget } from "./targets";

type Spot = { board: BoardRow; post: PostRow | null; owner: string };

/** 이 사람이 이 자리(게시판 · 글)의 쓰던 글을 다룰 수 있나 */
function draftSpot(d: FakeDb, v: Viewer, boardId: unknown, postId: unknown): Spot | Fail {
  if (typeof boardId !== "string" || (postId !== null && postId !== undefined && typeof postId !== "string")) return NOT_FOUND;
  if (!v.id || !isOk(can(v, "draft.own", { owner_id: v.id }))) return FORBIDDEN;
  const b = d.boards.find((x) => x.id === boardId && x.t === "board" && x.deleted_at === null);
  if (!b) return NOT_FOUND;
  const bt = boardTarget(b);
  if (!isOk(can(v, "board.view", bt))) return NOT_FOUND;

  if (postId === null || postId === undefined) {
    if (!draftAllowed(b.kind, "new")) return FORBIDDEN;
    return isOk(can(v, "post.create", bt)) ? { board: b, post: null, owner: v.id } : FORBIDDEN;
  }
  const p = d.posts.find((x) => x.id === postId && x.board_id === b.id);
  const t = p ? postTarget(d, p) : null;
  if (!p || !t || !isOk(can(v, "post.view", t))) return NOT_FOUND; // 못 읽는 글은 없는 것처럼
  if (!draftAllowed(b.kind, "edit")) return FORBIDDEN;
  return isOk(can(v, "post.edit", t)) ? { board: b, post: p, owner: v.id } : FORBIDDEN;
}

/** 쓰던 글의 번호 — 사진 표가 "어느 쓰던 글의 사진인가"를 이 번호로 적어요 */
export const draftIdOf = (owner: string, boardId: string, postId: string | null) => `dr-${owner}-${boardId}-${postId ?? "new"}`;

const mine = (s: Spot) => (r: DraftRow) => r.owner_id === s.owner && r.board_id === s.board.id && r.post_id === (s.post?.id ?? null);

function item(r: DraftRow): DraftItem {
  return structuredClone({ board_id: r.board_id, post_id: r.post_id, data: r.data, saved_at: r.saved_at });
}

/** 쓰던 글 · 고치던 내용 한 벌(없으면 null) */
export async function draft_get(boardId: string, postId: string | null = null): Promise<Result<DraftItem | null>> {
  const d = getDb();
  const s = draftSpot(d, currentViewer(d), boardId, postId);
  if ("ok" in s) return s;
  const r = d.drafts.find(mine(s));
  return { ok: true, data: r ? item(r) : null };
}

/** 저장(덮어쓰기) — 쓰는 중이라 제목이 비어도 돼요. 글자 수 상한은 글과 같아요 */
export async function draft_save(boardId: string, postId: string | null, input: DraftInput): Promise<Result<{ saved_at: string }>> {
  const d = getDb();
  const s = draftSpot(d, currentViewer(d), boardId, postId);
  if ("ok" in s) return s;

  const title = checkText(input.title ?? "", TITLE_MAX, "title");
  const body = checkText(input.body ?? "", BODY_MAX, "body");
  const tags = checkTags(input.tags);
  const vis = input.vis === null || input.vis === undefined ? ({ ok: true, value: null } as const) : checkVis(input.vis);
  if (!title.ok || !body.ok || !tags.ok || !vis.ok) return invalidOf(...failsOf(title, body, tags, vis)); // 빈 칸 · 너무 김을 따로(D9 3장 12번)

  // 서식 글(F4): 정해진 서식으로 다듬고, 넣은 사진이 붙일 수 있는 것인지 봐요(X1-15)
  let blocks: DraftData["blocks"];
  if (input.blocks !== undefined && input.blocks !== null) {
    // 메모는 굵게만(D5 7-1 끝줄) · 영상 파일 줄은 포스팅 본문만(확정 2026-12-03)
    const b = normalizeBlocks(input.blocks, s.board.kind === "memo" ? "bold" : "full", { video: s.board.kind === "posting" });
    if (!b) return { ok: false, error: "invalid", fields: ["body"] };
    const long = checkText(plainText(b), BODY_MAX, "body");
    if (!long.ok) return invalidOf(long);
    const kinds = checkMediaKinds(d, imageRefs(b), videoRefs(b));
    if (kinds) return kinds;
    const bad = checkRefs(d, currentViewer(d), [...imageRefs(b), ...videoRefs(b)], s.post?.id ?? null);
    if (bad) return bad;
    blocks = b;
  }

  // 포스팅 글 설정 · 대표 이미지 · 연관 포스트(F7) — 쓰는 중이라 틀린 칸은 처음 값으로(그림은 늘 붙이기 규칙을 봐요)
  let posting: DraftData["posting"];
  if (s.board.kind === "posting" && input.posting !== undefined && input.posting !== null) {
    const x = postingInput(d, currentViewer(d), input.posting, s.post?.id ?? null, false);
    if ("ok" in x) return x;
    posting = x;
  }

  // 새 메모(F9): 상태 · 맨 앞에 고정 · 첫 메모의 사진 · 바탕 — 쓰는 중이라 틀린 칸은 처음 값으로(사진은 늘 붙이기 규칙을 봐요)
  let memo: DraftData["memo"];
  if (s.board.kind === "memo" && input.memo !== undefined && input.memo !== null) {
    const x = memoDraft(input.memo);
    const bad = checkRefs(d, currentViewer(d), x.photos, null);
    if (bad) return bad;
    memo = x;
  }

  // 프로필(F10): 카드 묶음 · 로그 · 다른 버전 — 쓰는 중이라 틀린 칸은 처음 값으로(그림 · 로그 · 다른 버전은 늘 규칙을 봐요)
  let card: DraftData["card"];
  if (s.board.kind === "card" && input.card !== undefined && input.card !== null) {
    const o = (typeof input.card === "object" ? input.card : {}) as Record<string, unknown>;
    const x = cardInput(d, currentViewer(d), { card: o.data, logs: o.logs, versions: o.versions }, s.post?.id ?? null, false);
    if ("ok" in x) return x;
    card = { data: x.card, logs: x.logs, versions: x.versions };
  }

  const data: DraftData = { v: 1, title: title.value, vis: vis.value, tags: tags.value, body: body.value, ...(blocks ? { blocks } : {}), ...(posting ? { posting } : {}), ...(memo ? { memo } : {}), ...(card ? { card } : {}) };
  const refs = [...(blocks ? [...imageRefs(blocks), ...videoRefs(blocks)] : []), ...(posting ? settingsRefs(posting.settings, posting.cover) : []), ...(memo ? memo.photos : []), ...(card ? cardRefs(card.data) : [])];
  const saved_at = new Date().toISOString();
  const id = draftIdOf(s.owner, s.board.id, s.post?.id ?? null);
  mutate((db) => {
    const found = db.drafts.find(mine(s));
    if (found) Object.assign(found, { data, saved_at });
    else db.drafts.push({ id, owner_id: s.owner, board_id: s.board.id, post_id: s.post?.id ?? null, data, saved_at });
    attachToDraft(db, s.owner, refs, found?.id ?? id); // 쓰던 글에 든 사진은 TEMP_KEEP으로 안 지워요
  });
  return { ok: true, data: { saved_at } };
}

/** 버리기([새로 쓰기] · [올린 글대로]) */
export async function draft_discard(boardId: string, postId: string | null = null): Promise<Result<{ done: true }>> {
  const d = getDb();
  const s = draftSpot(d, currentViewer(d), boardId, postId);
  if ("ok" in s) return s;
  mutate((db) => {
    dropDraftFiles(db, db.drafts.filter(mine(s)).map((r) => r.id)); // 버린 쓰던 글의 사진도 같이(D8 3-2)
    db.drafts = db.drafts.filter((r) => !mine(s)(r));
  });
  return { ok: true, data: { done: true } };
}

/** 쓰기 쪽에서 부르는 정리(올리기 · 고친 내용 저장 뒤) — 문 밖으로는 안 나가요 */
export function dropDraft(db: FakeDb, owner: string | null, boardId: string, postId: string | null): void {
  if (!owner) return;
  const hit = (r: DraftRow) => r.owner_id === owner && r.board_id === boardId && r.post_id === postId;
  dropDraftFiles(db, db.drafts.filter(hit).map((r) => r.id)); // 글에 붙지 않고 남은 사진만 지워져요(붙은 것은 이미 글의 것)
  db.drafts = db.drafts.filter((r) => !hit(r));
}
