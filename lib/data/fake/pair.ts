/**
 * 가짜 문 — 페어 정리형(D4 4-4 · D5 7-5 · 시안 5-1 · 5-2 · 5-15 · 5-16).
 *
 * - pair_create = [새 페어] 창의 [만들고 채우러 가기]. 누르는 순간 목록에 생겨요(쓰던 글이 아님 — D4 4-4).
 *   이름 + 페어틀 테마만 받고, 처음 공개 범위는 3-5 그대로(defaultVis — D4 11장 7번). 번호는 문이 매겨요.
 * - pair_update = 바로 편집(5-15 · 저절로 저장)과 페어틀 편집(F12)이 같이 써요. **쓴 사람만**(post.edit — 주인도 남의 페어는 못 고침 · D2 4-2).
 *   보내지 않은 칸은 그대로 · 공개 범위는 바뀔 때만 게시판과 견줘요(프로필과 같은 규칙) · 비밀번호가 바뀌면 비밀번호 판을 올려요(X1-13).
 * - 그림 · 올린 글꼴은 "이 글의 것 또는 내가 올린 것"만(X1-15). 그림 칸에는 그림 파일만, 글꼴 칸에는 글꼴 파일만 받아요.
 *
 * 쓴 사람 · 쓴 때 · 게시판 · 번호는 문이 정해요 — 화면이 보낸 값은 안 믿어요(D7 E3).
 */

import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import { checkFrame, checkPair, checkPairName, pairDefaults, pairKindProblem, pairRefs, pairSearchText, type PairData } from "../pair";
import type { Fail, FakeDb, Result } from "../types";
import { checkPostPassword, checkTags, checkVis } from "../validate";
import { defaultVis } from "../vis";
import { attachToPost, checkRefs } from "./files";
import { NOT_FOUND, FORBIDDEN, readable } from "./read";
import { getDb, mutate } from "./store";
import { boardTarget, currentViewer, postTarget } from "./targets";

const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", fields });
const done = <T>(data: T): Result<T> => ({ ok: true, data });

function newId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return `p-${crypto.randomUUID()}`;
  } catch {
    /* 예비 길로 */
  }
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function refuse(a: ReturnType<typeof can>): Fail {
  if (a.result === "notfound") return NOT_FOUND;
  if (a.result === "blocked") return { ok: false, error: "blocked", reason: a.reason };
  return FORBIDDEN;
}

/** 읽을 수 있는 페어(못 읽으면 없는 것처럼) */
function readablePair(d: FakeDb, v: Viewer, id: unknown) {
  if (typeof id !== "string") return null;
  const p = d.posts.find((x) => x.id === id);
  const t = p ? postTarget(d, p) : null;
  if (!p || !t || p.kind !== "pair" || !isOk(can(v, "post.view", t))) return null;
  return { p, t };
}

/** 그림 칸에는 그림 파일만 · 글꼴 칸에는 글꼴 파일만 · 영상 칸에는 영상 파일만(lib/data/pair.ts pairKindProblem — 서버 문과 같은 규칙 ·
 *  남의 파일 · 다른 글의 파일은 checkRefs가 막아요) */
function checkKinds(d: FakeDb, pair: PairData): Fail | null {
  const bad = pairKindProblem(pair, (id) => d.files.find((x) => x.id === id)?.type);
  return bad ? invalid(bad) : null;
}

export type PairCreateInput = { title?: unknown; frame?: unknown };

/** [새 페어] → [만들고 채우러 가기] — 이름 + 페어틀 테마 */
export async function pair_create(boardId: string, input: PairCreateInput): Promise<Result<{ id: string }>> {
  const d = getDb();
  const v = currentViewer(d);
  const b = d.boards.find((x) => x.id === boardId && x.t === "board" && x.deleted_at === null);
  if (!b || b.kind !== "pair") return NOT_FOUND;
  const bt = boardTarget(b);
  if (!isOk(can(v, "board.view", bt))) return NOT_FOUND;
  const a = can(v, "post.create", bt);
  if (!isOk(a)) return refuse(a);
  const title = checkPairName(input.title);
  const frame = input.frame === undefined ? ({ ok: true, value: "full" } as const) : checkFrame(input.frame);
  const bad = [title, frame].filter((c) => !c.ok).map((c) => (c.ok ? "" : c.field));
  if (bad.length || !title.ok || !frame.ok) return invalid(...bad);

  // 번호 = 이 사람이 읽을 수 있는 이 게시판의 페어 수 + 1(못 읽는 페어의 수를 알리지 않게)
  const seen = d.posts.filter((p) => p.board_id === b.id && p.kind === "pair" && readable(d, v, p)).length;
  const data: PairData = { ...pairDefaults(frame.value), no: String(seen + 1).padStart(2, "0") };
  const id = newId();
  const now = new Date().toISOString();
  mutate((db) => {
    db.posts.push({
      id,
      board_id: b.id,
      kind: "pair",
      author_id: v.id, // 문이 정함
      title: title.value,
      vis: defaultVis("pair", b.view),
      tags: [],
      pinned: false,
      manual_ord: null,
      search_text: pairSearchText(title.value, data, []),
      data,
      cover: null,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      deleted_by: null,
    });
  });
  return done({ id });
}

export type PairUpdateInput = { title?: unknown; vis?: unknown; password?: unknown; tags?: unknown; pair?: unknown };

/** 고치기(저절로 저장) — 쓴 사람만 · 보내지 않은 칸은 그대로 */
export async function pair_update(id: string, input: PairUpdateInput): Promise<Result<{ id: string }>> {
  const d = getDb();
  const v = currentViewer(d);
  const found = readablePair(d, v, id);
  if (!found) return NOT_FOUND;
  const { p, t } = found;
  const a = can(v, "post.edit", t);
  if (!isOk(a)) return refuse(a);

  const title = input.title === undefined ? { ok: true as const, value: p.title } : checkPairName(input.title);
  const vis = input.vis === undefined ? { ok: true as const, value: p.vis } : checkVis(input.vis);
  const tags = input.tags === undefined ? { ok: true as const, value: p.tags } : checkTags(input.tags);
  const bad = [title, vis, tags].filter((c) => !c.ok).map((c) => (c.ok ? "" : c.field));
  if (bad.length || !title.ok || !vis.ok || !tags.ok) return invalid(...bad);
  if (vis.value !== p.vis) {
    const choice = can(v, "post.vis_choice", { board: t.board, vis: vis.value });
    if (!isOk(choice)) return refuse(choice); // 게시판보다 넓은 공개 범위는 거절(D7 E4)
  }
  let newPw: string | null = null;
  if (vis.value === "password") {
    const keep = (input.password === undefined || input.password === "") && p.vis === "password";
    if (!keep) {
      const c = checkPostPassword(input.password);
      if (!c.ok) return invalid(c.field);
      newPw = c.value;
    }
  }
  const pair = checkPair(input.pair === undefined ? p.data : input.pair, input.pair !== undefined);
  if (!pair.ok) return invalid(pair.field);
  const kinds = checkKinds(d, pair.value);
  if (kinds) return kinds;
  const refs = checkRefs(d, v, pairRefs(pair.value), id);
  if (refs) return refs;

  const now = new Date().toISOString();
  mutate((db) => {
    const row = db.posts.find((x) => x.id === id);
    if (!row) return;
    const visChanged = row.vis !== vis.value;
    Object.assign(row, { title: title.value, vis: vis.value, tags: tags.value, data: pair.value, search_text: pairSearchText(title.value, pair.value, tags.value), updated_at: now });
    const secret = db.post_secrets.find((x) => x.post_id === id);
    if (newPw !== null || visChanged) {
      if (secret) Object.assign(secret, { pw: newPw ?? (vis.value === "password" ? secret.pw : ""), rev: secret.rev + 1 });
      else if (newPw !== null) db.post_secrets.push({ post_id: id, pw: newPw, rev: 1 });
    }
    attachToPost(db, v.id, pairRefs(pair.value), id);
  });
  return done({ id });
}
