/**
 * 가짜 문 — 쓰기. 브라우저가 표를 직접 고치지 않는다는 약속(D3 12장 1번)의 화면 쪽 모양이에요.
 *
 * 차례: ① 누구인가 ② can()으로 되는 일인가 ③ 값이 올바른가 ④ 적기.
 * 쓴 사람 · 쓴 때 · 게시판 같은 칸은 문이 정해요 — 화면이 보낸 값은 안 믿어요(D7 E3).
 * 여러 개를 한꺼번에 할 때는 하나라도 안 되면 통째로 안 해요(D7 9장 2번).
 */

import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import { blocksFromText, imageRefs, normalizeBlocks, plainText, videoRefs, type Blocks } from "@/lib/richtext/blocks";
import { memoSearchText } from "../memo";
import { postingData } from "../posting";
import type { Fail, FakeDb, PostRow, Result } from "../types";
import { restoredName } from "../boards";
import { checkBody, checkPostPassword, checkTags, checkTitle, checkVis, failsOf, invalidOf } from "../validate";
import { widgetFilesAfterPurge } from "../widgetInput";
import { deleteBlobs } from "./blobs";
import { noteAudit } from "./audit";
import { dropDraft } from "./draft";
import { attachToPost, checkMediaKinds, checkRefs, dropDraftFiles, dropFaceFiles, dropBoardDecor, dropFiles, dropPostFiles } from "./files";
import { FORBIDDEN, NOT_FOUND, trashTargets } from "./read";
import { postingInput, writeRelated, type PostingInput } from "./posting";
import { getDb, mutate } from "./store";
import { boardTarget, currentViewer, postTarget } from "./targets";

const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", fields });
const done = <T>(data: T): Result<T> => ({ ok: true, data });

/** 번호 — 보안 맥락이 아닌 곳(http 미리보기)에서도 돌게 예비 길을 둬요 */
function newId(prefix: string): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return `${prefix}-${crypto.randomUUID()}`;
  } catch {
    /* 예비 길로 */
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** 할 수 없는 일의 답 — 없는 것처럼 / 권한 없음 / 막힘을 그대로 옮겨요 */
function refuse(a: ReturnType<typeof can>): Fail {
  if (a.result === "notfound") return NOT_FOUND;
  if (a.result === "blocked") return { ok: false, error: "blocked", reason: a.reason };
  return FORBIDDEN;
}

/* ── 글 ─────────────────────────────────────────────────── */

/**
 * 글을 올릴 때 화면이 보내는 것. 본문은 서식 글(blocks — D5 7-1)이나 그냥 글자(body) 가운데 하나예요.
 * blocks가 있으면 그것을 써요. 문이 늘 정해진 서식으로 다듬고(normalizeBlocks) 글자 수 · 넣은 그림을 다시 봐요.
 */
export type PostInput = {
  title: unknown;
  vis: unknown;
  tags?: unknown;
  body?: unknown;
  blocks?: unknown;
  password?: unknown;
  /** 포스팅 글 설정 · 대표 이미지 · 연관 포스트(F7) — { settings, cover, related } */
  posting?: unknown;
};

type Content = { blocks: Blocks; plain: string };

/** 본문 꺼내기 + 붙일 수 있는 그림인가(X1-15) — 안 되면 Fail */
function contentOf(d: FakeDb, v: Viewer, input: PostInput, postId: string | null, video = false): Content | Fail {
  let blocks: Blocks;
  if (input.blocks !== undefined) {
    // 영상 파일 줄은 포스팅 본문에서만(확정 2026-12-03) — 다른 게시판에서는 다듬을 때 빠져요
    const b = normalizeBlocks(input.blocks, "full", { video });
    if (!b) return invalid("body");
    blocks = b;
  } else {
    const body = checkBody(input.body);
    if (!body.ok) return invalidOf(body);
    blocks = blocksFromText(body.value);
  }
  const plain = plainText(blocks);
  const len = checkBody(plain);
  if (!len.ok) return invalidOf(len); // 너무 긴 본문은 long에도(D9 3장 12번)
  const kinds = checkMediaKinds(d, imageRefs(blocks), videoRefs(blocks));
  if (kinds) return kinds;
  const bad = checkRefs(d, v, [...imageRefs(blocks), ...videoRefs(blocks)], postId);
  return bad ?? { blocks, plain };
}

export async function post_create(boardId: string, input: PostInput): Promise<Result<{ id: string }>> {
  const d = getDb();
  const v = currentViewer(d);
  const b = d.boards.find((x) => x.id === boardId && x.t === "board");
  if (!b) return NOT_FOUND;
  const bt = boardTarget(b);
  const a = can(v, "post.create", bt);
  if (!isOk(a)) return refuse(a);

  const title = checkTitle(input.title);
  const vis = checkVis(input.vis);
  const tags = checkTags(input.tags);
  if (!title.ok || !vis.ok || !tags.ok) return invalidOf(...failsOf(title, vis, tags)); // 빈 칸 · 너무 김을 따로(D9 3장 12번)
  const content = contentOf(d, v, input, null, b.kind === "posting");
  if ("ok" in content) return content;
  const posting = b.kind === "posting" ? postingInput(d, v, input.posting, null, true) : null;
  if (posting && "ok" in posting) return posting;

  const choice = can(v, "post.vis_choice", { board: bt, vis: vis.value });
  if (!isOk(choice)) return refuse(choice); // 게시판보다 넓은 공개 범위는 거절(D7 E4)
  if (b.kind === "album") return invalid("kind"); // 앨범 사진은 album_upload로만(사진 없는 앨범 글이 생기지 않게 — F8)
  if (b.kind === "memo" || b.kind === "todo") return invalid("kind"); // 메모는 memo_create(첫 메모와 같이) · 투두는 todo_add로만(F9)
  if (b.kind === "card") return invalid("kind"); // 프로필은 card_create로만(카드 묶음 검사를 거치게 — F10)
  if (b.kind === "pair") return invalid("kind"); // 페어는 pair_create로만(이름 + 페어틀 테마 — F11)
  if (b.kind === "session") return invalid("kind"); // 세션은 session_create로만(세션 묶음 검사를 거치게 — F13)
  let pw: string | null = null;
  if (vis.value === "password") {
    const c = checkPostPassword(input.password);
    if (!c.ok) return invalid(c.field);
    pw = c.value;
  }

  const id = newId("p");
  const now = new Date().toISOString();
  const kind = b.kind ?? "posting";
  mutate((db) => {
    const row: PostRow = {
      id,
      board_id: b.id,
      kind,
      author_id: v.id, // 문이 정함
      title: title.value,
      vis: vis.value,
      tags: tags.value,
      pinned: false,
      search_text: [title.value, content.plain, ...tags.value].join(" "),
      data: posting ? postingData(content.blocks, posting.settings) : { v: 1, memo: content.plain },
      cover: posting?.cover ?? null,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      deleted_by: null,
    };
    db.posts.push(row);
    if (pw !== null) db.post_secrets.push({ post_id: id, pw, rev: 1 });
    attachToPost(db, v.id, [...imageRefs(content.blocks), ...videoRefs(content.blocks), ...extraRefs(posting)], id); // 넣은 사진을 이 글에 붙여요(그 뒤로는 이 글을 읽는 사람이 봐요)
    if (posting) writeRelated(db, v, id, posting.related);
    dropDraft(db, v.id, b.id, null); // [올리기]를 누르면 쓰던 글은 지워져요(D4 3-4)
  });
  return done({ id });
}

/** 글의 "내용"에 본문 넣기 — 포스팅은 서식 글(blocks) + 글 설정, 그 밖은 아직 그냥 글자(그 게시판 묶음에서 바뀌어요) */
function withBody(kind: PostRow["kind"], data: PostRow["data"], content: Content, posting: PostingInput | null): PostRow["data"] {
  if (posting) return postingData(content.blocks, posting.settings);
  if (kind === "posting") return { ...data, v: 1, body: content.blocks };
  return { ...data, v: 1, memo: content.plain };
}

/** 대표 이미지 · 글 배경 사진(본문 말고 이 글에 붙는 그림) */
function extraRefs(posting: PostingInput | null) {
  if (!posting) return [];
  const out = posting.cover ? [posting.cover.img] : [];
  if (posting.settings.bg.mode === "photo" && posting.settings.bg.img) out.push(posting.settings.bg.img);
  return out;
}

/**
 * 글 고치기([고친 내용 저장]) — 쓴 사람만(post.edit · 공개 범위도 쓴 사람만 — D2 4-2).
 * - 글 비밀번호: 비밀번호 글을 고칠 때 칸을 비워 두면 지금 비밀번호 그대로(D4 3-5). 처음 비밀번호 글로 바꾸면 꼭 써야 해요.
 * - 비밀번호나 공개 범위가 바뀌면 비밀번호 판(rev)을 올려 예전에 푼 통과표를 못 쓰게 해요(X1-13).
 *   비밀 줄은 지우지 않고 판만 올려요(판이 처음으로 돌아가 옛 통과표가 되살아나지 않게).
 * - 저장하면 이 사람의 고치던 내용은 지워져요(D4 3-4).
 */
export async function post_update(id: string, input: PostInput): Promise<Result<{ id: string }>> {
  const d = getDb();
  const v = currentViewer(d);
  const p = d.posts.find((x) => x.id === id);
  const t = p ? postTarget(d, p) : null;
  if (!p || !t || !isOk(can(v, "post.view", t))) return NOT_FOUND; // 못 읽는 글은 없는 것처럼
  const a = can(v, "post.edit", t);
  if (!isOk(a)) return refuse(a);

  const title = checkTitle(input.title);
  const vis = checkVis(input.vis);
  const tags = checkTags(input.tags);
  if (!title.ok || !vis.ok || !tags.ok) return invalidOf(...failsOf(title, vis, tags)); // 빈 칸 · 너무 김을 따로(D9 3장 12번)
  const content = contentOf(d, v, input, id, p.kind === "posting");
  if ("ok" in content) return content;
  // 글 설정을 안 보내면(확인용 화면 · 옛 길) 지금 설정을 그대로 둬요
  const posting = p.kind === "posting" && input.posting !== undefined ? postingInput(d, v, input.posting, id, true) : null;
  if (posting && "ok" in posting) return posting;

  // 공개 범위를 바꿀 때만 게시판과 견줘요(F20 ② — 앨범 · 메모 · 프로필 · 페어 · 세션과 같게: 게시판을 나중에 좁혔어도
  // 제목 · 본문은 고칠 수 있게 · 읽기는 늘 게시판이 먼저 막아요 · 넓히는 것만 거절)
  if (vis.value !== p.vis) {
    const choice = can(v, "post.vis_choice", { board: t.board, vis: vis.value });
    if (!isOk(choice)) return refuse(choice);
  }
  if (p.kind === "album" || p.kind === "memo" || p.kind === "todo" || p.kind === "card" || p.kind === "pair" || p.kind === "session") return invalid("kind"); // 앨범은 album_update · 메모는 memo_update · 투두는 todo_update로만(F8 · F9)

  let newPw: string | null = null;
  if (vis.value === "password") {
    const keep = (input.password === undefined || input.password === "") && p.vis === "password";
    if (!keep) {
      const c = checkPostPassword(input.password);
      if (!c.ok) return invalid(c.field);
      newPw = c.value;
    }
  }

  const now = new Date().toISOString();
  mutate((db) => {
    const row = db.posts.find((x) => x.id === id);
    if (!row) return;
    const visChanged = row.vis !== vis.value;
    Object.assign(row, {
      title: title.value,
      vis: vis.value,
      tags: tags.value,
      search_text: [title.value, content.plain, ...tags.value].join(" "),
      data: withBody(row.kind, row.data, content, posting),
      ...(posting ? { cover: posting.cover } : {}),
      updated_at: now,
    });
    const secret = db.post_secrets.find((x) => x.post_id === id);
    if (newPw !== null || visChanged) {
      if (secret) Object.assign(secret, { pw: newPw ?? (vis.value === "password" ? secret.pw : ""), rev: secret.rev + 1 });
      else if (newPw !== null) db.post_secrets.push({ post_id: id, pw: newPw, rev: 1 });
    }
    attachToPost(db, v.id, [...imageRefs(content.blocks), ...videoRefs(content.blocks), ...extraRefs(posting)], id);
    if (posting) writeRelated(db, v, id, posting.related);
    dropDraft(db, v.id, row.board_id, id);
  });
  return done({ id });
}

/** 휴지통으로(하나 또는 여러 개 — 하나라도 안 되면 통째로 거절) */
export async function post_trash(ids: string[]): Promise<Result<{ count: number }>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!Array.isArray(ids) || ids.length === 0) return invalid("ids");
  for (const id of ids) {
    const p = d.posts.find((x) => x.id === id);
    const t = p ? postTarget(d, p) : null;
    if (!p || !t) return NOT_FOUND;
    const a = can(v, "post.trash", t);
    if (!isOk(a)) return refuse(a);
  }
  const now = new Date().toISOString();
  const others = d.posts.filter((p) => ids.includes(p.id) && p.author_id !== v.id).length;
  mutate((db) => {
    for (const p of db.posts) if (ids.includes(p.id)) Object.assign(p, { deleted_at: now, deleted_by: v.id });
    if (others > 0) noteAudit(db, v.id, "post.remove", null, { count: others }); // 남의 글 지우기(D3 4장 · 서버와 같은 줄)
  });
  return done({ count: ids.length });
}

/* ── 휴지통 ─────────────────────────────────────────────── */

/** 메모 타래의 찾기용 글을 살아 있는 낱장으로 다시(낱장을 지우거나 되살리면 — F9) */
function refreshMemoSearch(db: FakeDb, postId: string): void {
  const p = db.posts.find((x) => x.id === postId);
  if (!p) return;
  const texts = db.memo_entries.filter((e) => e.post_id === postId && e.deleted_at === null).sort((a, b) => a.created_at.localeCompare(b.created_at)).map((e) => plainText(e.body));
  p.search_text = memoSearchText(p.title, texts, p.tags);
}

/** 되살리기 · 영구 삭제 — audit = 영구 삭제의 관리 기록을 이 문이 남기나(휴지통 비우기는 자기 줄 하나만 남겨요) */
export async function trashAct(ids: string[], act: "trash.restore" | "trash.purge", audit = true): Promise<Result<{ count: number }>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!Array.isArray(ids) || ids.length === 0) return invalid("ids");
  const all = trashTargets(d);
  const picked: ReturnType<typeof trashTargets> = [];
  for (const id of ids) {
    const x = all.find((y) => y.id === id);
    if (!x) return NOT_FOUND;
    const a = can(v, act, x.t);
    if (!isOk(a)) return refuse(a);
    picked.push(x);
  }
  mutate((db) => {
    for (const x of picked) {
      if (x.kind === "board") {
        const b = db.boards.find((y) => y.id === x.id);
        if (!b) continue;
        if (act === "trash.restore") {
          // 메뉴 맨 아래로 · 메뉴에 같은 이름이 있으면 뒤에 2(D3 10장)
          const taken = db.boards.filter((y) => y.deleted_at === null && y.id !== b.id).map((y) => y.name);
          Object.assign(b, { name: restoredName(b.name, taken), deleted_at: null, deleted_by: null, ord: Math.max(0, ...db.boards.map((y) => y.ord)) + 1 });
          noteAudit(db, v.id, "board.restore", { kind: "board", label: b.name }); // 게시판 되살리기(D3 4장)
        } else {
          db.boards = db.boards.filter((y) => y.id !== x.id);
          const gone = db.posts.filter((p) => p.board_id === x.id).map((p) => p.id);
          db.posts = db.posts.filter((p) => p.board_id !== x.id);
          db.comments = db.comments.filter((c) => !gone.includes(c.post_id));
          db.memo_entries = db.memo_entries.filter((e) => !gone.includes(e.post_id));
          db.log_lines = db.log_lines.filter((l) => !gone.includes(l.post_id)); // 세션의 로그 줄 · 화자도(D3 10장)
          db.log_speakers = db.log_speakers.filter((r) => r.board_id !== x.id);
          db.log_styles = db.log_styles.filter((r) => r.board_id !== x.id); // 그 게시판에 기억한 글 모양도
          dropBoardDecor(db, x.id); // 게시판 꾸밈 그림(뒷배경 사진)도
          dropFaceFiles(db, x.id);
          db.post_secrets = db.post_secrets.filter((s) => !gone.includes(s.post_id));
          db.post_links = db.post_links.filter((l) => !gone.includes(l.a) && !gone.includes(l.b));
          dropDraftFiles(db, db.drafts.filter((r) => r.board_id === x.id).map((r) => r.id));
          db.drafts = db.drafts.filter((r) => r.board_id !== x.id); // 그 게시판의 쓰던 글 · 고치던 내용도(D8 6-1)
          dropPostFiles(db, gone); // 그 글들의 사진 원본도(D8 3-4)
        }
      } else if (x.kind === "post") {
        if (act === "trash.restore") {
          const p = db.posts.find((y) => y.id === x.id);
          if (p) Object.assign(p, { deleted_at: null, deleted_by: null });
        } else {
          db.posts = db.posts.filter((p) => p.id !== x.id);
          db.comments = db.comments.filter((c) => c.post_id !== x.id);
          db.memo_entries = db.memo_entries.filter((e) => e.post_id !== x.id); // 타래의 낱장도(사진은 아래 dropPostFiles가)
          db.log_lines = db.log_lines.filter((l) => l.post_id !== x.id); // 세션의 로그 줄 · 그 세션의 화자도(D3 10장 — 얼굴 그림은 dropPostFiles가)
          db.log_speakers = db.log_speakers.filter((r) => r.post_id !== x.id);
          db.post_secrets = db.post_secrets.filter((s) => s.post_id !== x.id);
          db.post_links = db.post_links.filter((l) => l.a !== x.id && l.b !== x.id); // 그 글로 이어진 연결도(D3 5-4)
          dropDraftFiles(db, db.drafts.filter((r) => r.post_id === x.id).map((r) => r.id));
          db.drafts = db.drafts.filter((r) => r.post_id !== x.id); // 그 글의 고치던 내용도(D8 6-1)
          dropPostFiles(db, [x.id]); // 그 글의 사진 원본도(D8 3-4)
        }
      } else if (x.kind === "widget") {
        // 위젯(F16) — 되살리면 지울 때의 자리(꺼냄 / 넣어 둠)로 돌아와요. 영구 삭제하면 줄째(지난 배치에 남은 번호는 읽을 때 건너뜀)
        if (act === "trash.restore") {
          const w = db.widgets.find((y) => y.id === x.id);
          if (w) Object.assign(w, { deleted_at: null, deleted_by: null });
        } else {
          db.widgets = db.widgets.filter((y) => y.id !== x.id);
          // 위젯에 직접 올린 그림(B11 · Z32): 다른 위젯이 쓰면 그 위젯으로 옮겨 적고, 아무도 안 쓰면 지워요(서버 문과 같은 함수)
          const mine = db.files.filter((f) => f.widget_id === x.id).map((f) => f.id);
          if (mine.length) {
            const plan = widgetFilesAfterPurge(mine, db.widgets);
            for (const f of db.files) if (plan.keep.has(f.id)) f.widget_id = plan.keep.get(f.id)!;
            db.files = db.files.filter((f) => !plan.drop.includes(f.id));
            if (plan.drop.length) void deleteBlobs(plan.drop);
          }
        }
      } else if (x.kind === "memo_entry") {
        const e = db.memo_entries.find((y) => y.id === x.id);
        if (!e) continue;
        if (act === "trash.restore") Object.assign(e, { deleted_at: null, deleted_by: null });
        else {
          db.memo_entries = db.memo_entries.filter((y) => y.id !== x.id);
          dropFiles(db, e.photos.flatMap((r) => ("file" in r ? [r.file] : []))); // 그 낱장의 사진 원본도(D8 3-4)
        }
        refreshMemoSearch(db, e.post_id);
      } else {
        if (act === "trash.restore") {
          for (const c of db.comments) if (c.id === x.id || c.parent_id === x.id) Object.assign(c, { deleted_at: null, deleted_by: null });
        } else {
          db.comments = db.comments.filter((c) => c.id !== x.id && c.parent_id !== x.id);
        }
      }
    }
    if (act === "trash.purge" && audit) noteAudit(db, v.id, "trash.purge", null, { count: picked.length }); // 영구 삭제(D3 4장)
  });
  return done({ count: picked.length });
}

export const trash_restore = (ids: string[]) => trashAct(ids, "trash.restore");
export const trash_purge = (ids: string[]) => trashAct(ids, "trash.purge");
