import "server-only";
import type { Viewer } from "@/lib/auth/types";
import { can, isOk } from "@/lib/auth/can";
import type { DoorCtx } from "../door";
import type { Db, Tx } from "../db";
import { allKeys, bucketOf, fileKey, type FileState } from "../files/keys";
import { trashEntries } from "../doors/trash";
import { WORLD_BACKUP_TABLES, mergeWorlds, planWorlds, replaceWorlds, type WorldMap } from "@/lib/world/server/backup";
import type { Author, Col, Picked, Table } from "./read";

/**
 * 백업을 지금 홈에 들여놓기 — "더하기"(merge) · "바꾸기"(replace) · 되돌리기(= 같은 홈의 바꾸기)
 * (백엔드 B15 ② · D5 8-3 · 8-6 · D8 3-4 · 5장 · 6-1 5번 · X1-10 · D7 K4 ~ K9 · K13 · K14 · R22 · G18-b).
 * 가짜 문 lib/data/fake/backup.ts의 applyReplace · applyMerge · authorMapper · replaceLoss와 같은 규칙이에요(다른 곳은 D10-B15 ②).
 *
 * - 문의 거래 **하나** 안에서 돌아요. 맨 먼저 글 · 꾸밈 표를 잠가서(EXCLUSIVE — 읽기는 되고 쓰기는 기다림) 도는 동안의 글쓰기가
 *   반만 섞이지 않아요(R22). 무엇이든 실패하면 통째로 없던 일(K9 — 직전 자동 백업은 문 앞 걸음에서 이미 남겨요).
 * - 사람 쪽(계정 · 역할 · 맡기기 · 주인) · 문 여닫는 칸은 어느 쪽이든 안 건드려요(K4 — read.ts가 읽지도 않아요).
 * - 파일 줄은 **저장소에 파일이 있다고 아는 것만** 만들어요(X1-02 · K14): 같은 홈이면 지금 있는 줄 · 빠진 파일의 자리(files_gone)에 있는 것,
 *   어느 쪽이든 이번에 올린 사진. 그 밖은 빈칸(missing으로 셈). 다른 홈의 백업이 이 홈에 이미 있는 번호를 들고 오면 그 칸은 빈칸이에요.
 * - "바꾸기"로 표에서 빠지는 파일은 저장소에서 바로 지우지 않고 files_gone에 적어 둬요(TRASH_DAYS 뒤 날마다 도는 일이 지움 — D8 6-1 5번).
 */

type Raw = Record<string, unknown>;
export type Mode = "merge" | "replace";

const CONTENT_TABLES = [
  "boards",
  "posts",
  "post_secrets",
  "comments",
  "memo_entries",
  "log_heads",
  "log_chunks",
  "log_speakers",
  "post_links",
  "themes",
  "widgets",
  "placed_stickers",
  "calendar_events",
  "calendar_colors",
  "calendar_stickers",
  "calendar_memos",
  "ddays",
  "link_banners",
  "stickers",
  "color_sets",
  ...WORLD_BACKUP_TABLES,
  "files",
  "files_gone",
  "home_public",
] as const;
const KEEP_STATES = ["post", "decor", "face", "dday", "w_world", "w_design", "w_char", "w_msg", "w_mat"];
const s = (v: unknown): string | null => (typeof v === "string" ? v : null);
/** 표 · 칸 이름은 늘 이름 자리로(postgres의 식별자 감싸기 — 값을 물음에 이어 붙이지 않아요) · 조각은 쉼표로 이어요 */
const joinFrags = (tx: Tx, frags: ReturnType<Tx>[]) => frags.flatMap((f, i) => (i ? [tx`, `, f] : [f]));

/** 글 · 꾸밈 표를 잠가요(쓰기만 기다리게 — 읽기 문은 한 순간의 모습으로 계속 읽어요 · R22) */
export async function lockContent(tx: Tx): Promise<void> {
  await tx`lock table ${tx(CONTENT_TABLES.map((t) => `app.${t}`))} in exclusive mode`;
}

/* ── 글쓴이 잇기(D5 8-3 · 15장 F · K5 ~ K7) ──────────────── */

type Member = { id: string; login_id: string; role: string };

/**
 * 백업 속 사람 번호 → 이 홈의 사람 번호(없으면 null = "나간 멤버").
 * - 같은 홈: 번호 · 아이디가 둘 다 같은 승인된 사람(나간 사람의 아이디를 새로 쓴 사람에게 안 넘어가요 — K7). 글쓴이 목록에 없는 번호(일정의 만든 사람 등)는 번호가 같은 승인된 사람.
 * - 다른 홈 + 주인이 가져옴: 그 순간 같은 아이디로 승인돼 있는 사람(K6). 공동 작성자가 가져오면 아무에게도 안 이어요(K5).
 */
export function memberMapper(members: Member[], authors: Author[], same: boolean, byOwner: boolean, worldOnlyToo = false): (id: unknown) => string | null {
  const approved = (m: Member, worldToo: boolean) => m.role === "owner" || m.role === "co" || m.role === "member" || (worldToo && m.role === "world_only");
  const byId = new Map(members.map((m) => [m.id, m]));
  const map = new Map<string, string | null>();
  for (const a of authors) {
    if (same) {
      const m = byId.get(a.id);
      map.set(a.id, m && m.login_id === a.login_id && approved(m, true) ? m.id : null);
    } else if (byOwner) {
      const m = members.find((x) => x.login_id === a.login_id && approved(x, worldOnlyToo));
      map.set(a.id, m ? m.id : null);
    } else map.set(a.id, null);
  }
  return (id) => {
    if (typeof id !== "string") return null;
    if (map.has(id)) return map.get(id) ?? null;
    if (!same) return null;
    const m = byId.get(id);
    return m && approved(m, true) ? m.id : null;
  };
}

async function membersOf(tx: Tx): Promise<Member[]> {
  return ((await tx`select id, login_id, role from app.members`) as unknown as Raw[]).map((r) => ({ id: r.id as string, login_id: String(r.login_id).toLowerCase(), role: r.role as string }));
}

/* ── 파일 줄을 어디서 받나 ──────────────────────────────── */

type FileNow = { id: string; state: string; type: string; variants: string[]; post_id: string | null; board_id: string | null; world_id: string | null };
type FileSrc = { kind: "keep"; now: FileNow } | { kind: "revive"; gone: { state: string; type: string; variants: string[] } } | { kind: "adopt"; upload: string };

const sameBucket = (a: string, b: string) => bucketOf(a as FileState) === bucketOf(b as FileState);

async function filesNow(tx: Tx | Db, ids: string[]): Promise<{ cur: Map<string, FileNow>; gone: Map<string, { state: string; type: string; variants: string[] }> }> {
  const cur = new Map<string, FileNow>();
  const gone = new Map<string, { state: string; type: string; variants: string[] }>();
  if (!ids.length) return { cur, gone };
  for (const r of (await tx`select id, state, type, variants, post_id, board_id, world_id from app.files where id = any(${ids})`) as unknown as Raw[])
    cur.set(r.id as string, { id: r.id as string, state: r.state as string, type: r.type as string, variants: (r.variants as string[]) ?? [], post_id: s(r.post_id), board_id: s(r.board_id), world_id: s(r.world_id) });
  for (const r of (await tx`select id, state, type, variants from app.files_gone where id = any(${ids})`) as unknown as Raw[]) gone.set(r.id as string, { state: r.state as string, type: r.type as string, variants: (r.variants as string[]) ?? [] });
  return { cur, gone };
}

/**
 * 파일 줄마다 받는 곳 — 없으면 그 칸은 빈칸.
 * uploads = 백업 속 번호 → 이번에 올린 파일 번호(브라우저가 공통 올리기 세 걸음으로 올린 것 — 아직 확인 안 함 · 문이 거래 안에서 다시 봐요).
 */
function sourceOf(f: Raw, same: boolean, cur: Map<string, FileNow>, gone: Map<string, { state: string; type: string; variants: string[] }>, uploads: ReadonlyMap<string, string>): FileSrc | null {
  const id = f.id as string;
  const state = f.state as string;
  const c = cur.get(id);
  const g = gone.get(id);
  if (c || g) {
    // 다른 홈의 파일이 이 홈에 이미 있는 번호를 들고 오면 그 칸은 빈칸(남의 사진 · 지운 사진을 가로채지 않게 — K14)
    if (!same) return null;
    if (c) return sameBucket(c.state, state) && (c.post_id ?? null) === (s(f.post_id) ?? null) && (c.board_id ?? null) === (s(f.board_id) ?? null) && (c.world_id ?? null) === (s(f.world_id) ?? null) ? { kind: "keep", now: c } : null;
    return sameBucket(g!.state, state) ? { kind: "revive", gone: g! } : null;
  }
  const up = uploads.get(id);
  return up ? { kind: "adopt", upload: id } : null;
}

/** 요약에 쓰는 것: 이번에 올릴 사진(need) · 빈칸이 될 파일 수(missing) — 올릴 수 있는 번호(fileIds)는 올린다고 보고 셈 */
export async function filePlan(tx: Tx, p: Picked, same: boolean, fileIds: ReadonlySet<string>): Promise<{ need: string[]; missing: number }> {
  const { cur, gone } = await filesNow(tx, p.rows.files.map((f) => f.id as string));
  const need: string[] = [];
  let missing = 0;
  const pretend = new Map([...fileIds].map((id) => [id, id]));
  for (const f of p.rows.files) {
    const src = sourceOf(f, same, cur, gone, pretend);
    if (!src) missing++;
    else if (src.kind === "adopt") need.push(f.id as string);
  }
  return { need, missing };
}

/* ── 요약 — 바꾸기 · 되돌리기 때 사라지는 것(X1-10) ───────── */

const VIS_RANK: Record<string, number> = { all: 3, member: 2, password: 1, private: 0 };
const VIEW_RANK: Record<string, number> = { all: 3, member: 2, co: 1 };

/** 그사이 좁힌 것이 예전 범위로 돌아가는 수 · 지금 휴지통에서 사라지는 수(보는 사람이 볼 수 있는 것만) */
export async function replaceLoss(tx: Tx, v: Viewer, p: Picked): Promise<{ widen_back: number; trash_gone: number }> {
  let widen = 0;
  const postIds = p.rows.posts.map((r) => r.id as string);
  if (postIds.length) {
    const now = new Map(((await tx`select id, vis, author_id from app.posts where id = any(${postIds})`) as unknown as Raw[]).map((r) => [r.id as string, r]));
    for (const r of p.rows.posts) {
      const n = now.get(r.id as string);
      if (n && (VIS_RANK[String(r.vis)] ?? 0) > (VIS_RANK[String(n.vis)] ?? 0) && (v.role === "owner" || n.vis !== "private" || n.author_id === v.id)) widen++;
    }
  }
  const boardIds = p.rows.boards.map((r) => r.id as string);
  if (boardIds.length) {
    const now = new Map(((await tx`select id, t, view from app.boards where id = any(${boardIds})`) as unknown as Raw[]).map((r) => [r.id as string, r]));
    for (const r of p.rows.boards) {
      const n = now.get(r.id as string);
      if (n && n.t === "board" && (VIEW_RANK[String(r.view)] ?? 0) > (VIEW_RANK[String(n.view)] ?? 0)) widen++;
    }
  }
  const trash_gone = (await trashEntries(tx)).filter((x) => isOk(can(v, "trash.see", x.t))).length;
  return { widen_back: widen, trash_gone };
}

/** 다른 홈의 백업을 주인이 가져올 때 이어질 사람(요약의 "누구에게 이어지나") */
export async function linkPeople(tx: Tx, p: Picked, byOwner: boolean): Promise<{ login_id: string; nickname: string; posts: number }[]> {
  if (!byOwner) return [];
  const map = memberMapper(await membersOf(tx), p.authors, false, true);
  const out: { login_id: string; nickname: string; posts: number }[] = [];
  for (const a of p.authors) {
    if (!map(a.id)) continue;
    out.push({ login_id: a.login_id, nickname: a.nickname, posts: p.rows.posts.filter((r) => r.author_id === a.id).length });
  }
  return out;
}

/* ── 줄 넣기 ───────────────────────────────────────────── */

const CHUNK_ROWS = 2000;
const CHUNK_CHARS = 8_000_000;

/**
 * 줄 목록을 넣어요 — 칸이 같은 줄끼리 묶어 한 번에(jsonb_populate_recordset · 빠진 칸은 DB의 처음 값).
 * conflict: 없으면 그냥 넣기 · "nothing" = 겹치면 건너뜀 · 칸 목록 = 그 열쇠로 겹치면 받은 칸으로 고침.
 */
async function putRows(tx: Tx, table: Table, rows: Raw[], conflict: "none" | "nothing" | string[]): Promise<void> {
  if (!rows.length) return;
  const groups = new Map<string, Raw[]>();
  for (const r of rows) {
    const k = Object.keys(r).sort().join(",");
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(r);
  }
  const name = tx(`app.${table}`);
  for (const [k, list] of groups) {
    const cols = k.split(",");
    let tail = tx``;
    if (conflict === "nothing") tail = tx`on conflict do nothing`;
    else if (Array.isArray(conflict)) {
      const set = cols.filter((c) => !conflict.includes(c));
      tail = set.length ? tx`on conflict (${tx(conflict)}) do update set ${joinFrags(tx, set.map((c) => tx`${tx(c)} = excluded.${tx(c)}`))}` : tx`on conflict (${tx(conflict)}) do nothing`;
    }
    let i = 0;
    while (i < list.length) {
      const part: Raw[] = [];
      let chars = 0;
      while (i < list.length && part.length < CHUNK_ROWS && chars < CHUNK_CHARS) {
        const r = list[i++]!;
        chars += JSON.stringify(r).length;
        part.push(r);
      }
      await tx`insert into ${name} (${tx(cols)}) select ${tx(cols)} from jsonb_populate_recordset(null::${name}, ${JSON.stringify(part)}::text::jsonb) ${tail}`;
    }
  }
}

/* ── 들여놓기 ──────────────────────────────────────────── */

export type ApplyIn = {
  mode: Mode;
  /** 이 홈의 백업(도장이 맞음 · 자동 백업) */
  same: boolean;
  viewer: Viewer;
  /** 백업 속 파일 번호 → 이번에 올린 파일 번호(이미 확인한 것 — 자료 묶음의 가리키기도 그 번호로 바꿔 둠) */
  uploads: ReadonlyMap<string, string>;
  now: Date;
  cols: Map<string, Col[]>;
};
export type ApplyOut = { narrowed: number; missing: number };

/** 저장소 일(꾸밈 그림을 공개 통으로 베끼기 · 다 쓴 임시 파일 지우기)은 ctx로 */
export async function applyBackup(ctx: Pick<DoorCtx, "tx" | "store" | "afterCommit">, p: Picked, o: ApplyIn): Promise<ApplyOut> {
  const tx = ctx.tx;
  await lockContent(tx);
  const members = await membersOf(tx);
  const author = memberMapper(members, p.authors, o.same, o.viewer.role === "owner");
  // 세계 쪽 줄만: 세계 전용 멤버도 이어요(D6b 17장 19번) · GM · 공동 GM은 홈 멤버부터
  const person = memberMapper(members, p.authors, o.same, o.viewer.role === "owner", true);
  const role = new Map(members.map((m) => [m.id, m.role]));
  const people: WorldMap = {
    person,
    homeMember: (id) => {
      const who = person(id);
      return who && ["owner", "co", "member"].includes(role.get(who) ?? "") ? who : null;
    },
  };
  const withAuthor = (r: Raw, k = "author_id"): Raw => (k in r ? { ...r, [k]: author(r[k]) } : r);
  const r = p.rows;
  const { cur, gone } = await filesNow(tx, r.files.map((f) => f.id as string));
  return o.mode === "replace" ? replace(ctx, p, o, people, withAuthor, cur, gone) : merge(ctx, p, o, people, withAuthor, cur, gone);
}

type Mapper = (r: Raw, k?: string) => Raw;
type Cur = Map<string, FileNow>;
type Gone = Map<string, { state: string; type: string; variants: string[] }>;

async function replace(ctx: Pick<DoorCtx, "tx" | "store" | "afterCommit">, p: Picked, o: ApplyIn, people: WorldMap, withAuthor: Mapper, cur: Cur, gone: Gone): Promise<ApplyOut> {
  const tx = ctx.tx;
  const r = p.rows;
  const ids = (list: Raw[], k = "id") => list.map((x) => x[k] as string);

  // ── 남을 줄(가짜 문 applyReplace와 같은 거르기) ──
  const boards = r.boards.map((b, i) => ({ ...b, ord: typeof b.ord === "number" ? b.ord : i }));
  const boardIds = new Set(ids(boards));
  const posts = r.posts.filter((x) => boardIds.has(x.board_id as string)).map((x) => withAuthor(x));
  const postIds = new Set(ids(posts));
  const inPosts = (x: Raw, k = "post_id") => postIds.has(x[k] as string);
  const post_secrets = r.post_secrets.filter((x) => inPosts(x));
  const comments = r.comments.filter((x) => inPosts(x)).map((x) => withAuthor(x));
  const memo_entries = r.memo_entries.filter((x) => inPosts(x)).map((x) => withAuthor(x));
  const log_heads = r.log_heads.filter((x) => inPosts(x));
  const log_chunks = r.log_chunks.filter((x) => inPosts(x));
  const log_speakers = r.log_speakers.filter((x) => boardIds.has(x.board_id as string) && (x.post_id === null || x.post_id === undefined || inPosts(x)));
  const post_links = r.post_links.filter((x) => inPosts(x, "a") && inPosts(x, "b"));
  const themesToo = r.themes.length > 0;
  const themeIds = new Set(ids(r.themes));
  const widgets = r.widgets.filter((x) => themeIds.has(x.theme_id as string));
  const stickers = r.stickers.filter((x) => themeIds.has(x.theme_id as string));
  const stickerIds = new Set(ids(stickers));
  const placed = r.placed_stickers.filter((x) => themeIds.has(x.theme_id as string) && stickerIds.has(x.sticker_id as string));
  const events = r.calendar_events.map((x) => withAuthor(x, "made_by"));
  const memos = r.calendar_memos.map((x) => withAuthor(x, "updated_by"));
  const worlds = planWorlds(r, (id) => boardIds.has(id), people);

  // ── 파일 줄 ──
  let missing = 0;
  const keep: { row: Raw; now: FileNow }[] = [];
  const revive: Raw[] = [];
  const adopt: Raw[] = [];
  for (const f of r.files) {
    const okRef = (f.post_id == null || postIds.has(f.post_id as string)) && (f.board_id == null || boardIds.has(f.board_id as string)) && (f.world_id == null || worlds.ids.has(f.world_id as string));
    const src = okRef ? sourceOf(f, o.same, cur, gone, o.uploads) : null;
    if (!src) missing++;
    else if (src.kind === "keep") keep.push({ row: f, now: src.now });
    else if (src.kind === "revive") revive.push({ ...f, type: src.gone.type, variants: src.gone.variants });
    else adopt.push(f);
  }
  const keepIds = new Set(keep.map((k) => k.row.id as string));

  // ① 표에서 빠질 파일(글 · 꾸밈 · 얼굴 · 디데이 + 사라지는 쓰던 글의 사진)은 저장소에 남긴 채 files_gone으로(TRASH_DAYS 뒤 정리)
  const goneFiles = (await tx`
    select f.id from app.files f
    where (f.state = any(${KEEP_STATES}) and f.id <> all(${[...keepIds]})
           -- 세계형: 만들던 캐릭터의 사진은 백업에 없는 것이 맞아요 — 남는 세계의 것은 그대로 둬요
           and not (f.state = 'w_char' and f.w_ref = 'draft' and f.world_id = any(${[...worlds.ids]})))
       or (f.state = 'draft' and f.draft_id in (
            select d.id from app.drafts d where d.board_id <> all(${[...boardIds]}) or (d.post_id is not null and d.post_id <> all(${[...postIds]}))))`) as unknown as Raw[];
  const goneIds = goneFiles.map((x) => x.id as string);
  if (goneIds.length) {
    await tx`
      insert into app.files_gone (id, state, type, variants, gone_at)
      select id, state, type, variants, ${o.now}::timestamptz from app.files where id = any(${goneIds})
      on conflict (id) do update set state = excluded.state, type = excluded.type, variants = excluded.variants, gone_at = excluded.gone_at`;
    await tx`delete from app.files where id = any(${goneIds})`;
  }

  // ② 백업에 없는 줄 지우기(휴지통에 있는 것도 — 바꾸기는 지금 휴지통을 비워요 · X1-10)
  await tx`delete from app.boards where id <> all(${[...boardIds]})`;
  await tx`delete from app.posts where id <> all(${[...postIds]})`;
  await tx`delete from app.comments where id <> all(${ids(comments)})`;
  await tx`delete from app.memo_entries where id <> all(${ids(memo_entries)})`;
  await tx`delete from app.post_secrets`;
  await tx`delete from app.log_heads`;
  await tx`delete from app.log_chunks`;
  await tx`delete from app.log_speakers`;
  await tx`delete from app.post_links`;
  if (themesToo) {
    await tx`delete from app.themes where id <> all(${[...themeIds]})`;
    await tx`delete from app.widgets where id <> all(${ids(widgets)})`;
    await tx`delete from app.stickers where id <> all(${[...stickerIds]})`;
    await tx`delete from app.placed_stickers`;
  }
  await tx`delete from app.calendar_events where id <> all(${ids(events)})`;
  if (r.calendar_colors.length) await tx`delete from app.calendar_colors`;
  await tx`delete from app.calendar_stickers`;
  await tx`delete from app.calendar_memos`;
  await tx`delete from app.ddays where id <> all(${ids(r.ddays)})`;
  await tx`delete from app.link_banners where id <> all(${ids(r.link_banners)})`;
  await tx`delete from app.color_sets`;

  // ③ 넣기 · 고치기(부모 먼저). 남는 게시판의 이름은 잠깐 겹치지 않는 이름으로 비켜 둬요(살아 있는 게시판 이름은 겹칠 수 없어서)
  await tx`update app.boards set name = chr(1) || substr(md5(id), 1, 32) where id = any(${[...boardIds]})`;
  await putRows(tx, "boards", boards, ["id"]);
  await putRows(tx, "posts", posts, ["id"]);
  await putRows(tx, "post_secrets", post_secrets, "none");
  await putRows(tx, "comments", comments, ["id"]);
  await putRows(tx, "memo_entries", memo_entries, ["id"]);
  await putRows(tx, "log_heads", log_heads, "none");
  await putRows(tx, "log_chunks", log_chunks, "none");
  await putRows(tx, "log_speakers", log_speakers, "nothing");
  await putRows(tx, "post_links", post_links, "nothing");
  if (themesToo) {
    await putRows(tx, "themes", r.themes, ["id"]);
    await putRows(tx, "widgets", widgets, ["id"]);
    await putRows(tx, "stickers", stickers, ["id"]);
    await putRows(tx, "placed_stickers", placed, "none");
  }
  await putRows(tx, "calendar_events", events, ["id"]);
  await putRows(tx, "calendar_colors", r.calendar_colors, "none");
  await putRows(tx, "calendar_stickers", r.calendar_stickers, "none");
  await putRows(tx, "calendar_memos", memos, "none");
  await putRows(tx, "ddays", r.ddays, ["id"]);
  await putRows(tx, "link_banners", r.link_banners, ["id"]);
  await putRows(tx, "color_sets", r.color_sets, "nothing");
  await replaceWorlds(tx, worlds.rows, worlds.ids, (t, rows, c) => putRows(tx, t, rows, c));

  // ④ 파일 줄
  await putFiles(ctx, keep, revive, adopt, o);

  // ⑤ 홈 꾸밈 칸 · 대표 테마가 없어졌으면 첫 테마로
  await setHome(tx, p.home, o.cols);
  // ⑥ 사라진 글 · 일정을 가리키는 알림(X1-10 · G18-b)
  await pruneNotify(tx);
  return { narrowed: 0, missing };
}

async function merge(ctx: Pick<DoorCtx, "tx" | "store" | "afterCommit">, p: Picked, o: ApplyIn, people: WorldMap, withAuthor: Mapper, cur: Cur, gone: Gone): Promise<ApplyOut> {
  const tx = ctx.tx;
  const r = p.rows;
  const have = async (table: string, idList: string[], col = "id"): Promise<Set<string>> =>
    idList.length ? new Set(((await tx`select ${tx(col)} as k from ${tx(`app.${table}`)} where ${tx(col)} = any(${idList})`) as unknown as Raw[]).map((x) => x.k as string)) : new Set<string>();

  // 게시판: 없는 것만 메뉴 맨 아래에(같은 이름이면 뒤에 2 · 3 …)
  const haveBoards = await have("boards", r.boards.map((b) => b.id as string));
  const live = ((await tx`select name from app.boards where deleted_at is null`) as unknown as Raw[]).map((x) => x.name as string);
  const [mx] = (await tx`select coalesce(max(ord), 0) as m from app.boards`) as unknown as Raw[];
  let ord = Number(mx?.m ?? 0);
  const newBoards: Raw[] = [];
  for (const b of r.boards) {
    if (haveBoards.has(b.id as string)) continue;
    const name = freeName(live, b.name as string);
    live.push(name);
    newBoards.push({ ...b, name, ord: ++ord });
  }
  await putRows(tx, "boards", newBoards, "nothing");
  const boardIds = new Set([...haveBoards, ...newBoards.map((b) => b.id as string)]);

  // 글: 있으면 비어 있는 글쓴이만 같은 규칙으로 · 없으면 게시판이 있을 때 · 게시판이 파일 때보다 넓게 열려 있으면 좁혀서(K8)
  const havePosts = await have("posts", r.posts.map((x) => x.id as string));
  const fileBoards = new Map(r.boards.map((b) => [b.id as string, b]));
  const nowBoards = new Map(((await tx`select id, view from app.boards where id = any(${[...boardIds]})`) as unknown as Raw[]).map((x) => [x.id as string, x]));
  let narrowed = 0;
  const newPosts: Raw[] = [];
  for (const x of r.posts) {
    if (havePosts.has(x.id as string)) {
      const a = withAuthor(x).author_id;
      if (a) await tx`update app.posts set author_id = ${a as string} where id = ${x.id as string} and author_id is null`;
      continue;
    }
    if (!boardIds.has(x.board_id as string)) continue;
    const post = withAuthor(x);
    const now = nowBoards.get(post.board_id as string);
    const then = fileBoards.get(post.board_id as string);
    if (now && then) {
      if (then.view === "member" && now.view === "all" && post.vis === "all") {
        post.vis = "member";
        narrowed++;
      } else if (then.view === "co" && now.view !== "co" && (post.vis === "all" || post.vis === "member")) {
        post.vis = "private";
        narrowed++;
      }
    }
    newPosts.push(post);
  }
  await putRows(tx, "posts", newPosts, "nothing");
  const postIds = new Set([...havePosts, ...newPosts.map((x) => x.id as string)]);
  const newPostIds = new Set(newPosts.map((x) => x.id as string));
  const inPosts = (x: Raw, k = "post_id") => postIds.has(x[k] as string);

  await putRows(tx, "comments", r.comments.filter((x) => inPosts(x)).map((x) => withAuthor(x)), "nothing");
  await putRows(tx, "memo_entries", r.memo_entries.filter((x) => inPosts(x)).map((x) => withAuthor(x)), "nothing");
  await putRows(tx, "post_secrets", r.post_secrets.filter((x) => inPosts(x)), "nothing");
  // 로그는 로그가 아직 없는 글에만(새로 들인 글)
  await putRows(tx, "log_heads", r.log_heads.filter((x) => newPostIds.has(x.post_id as string)), "nothing");
  await putRows(tx, "log_chunks", r.log_chunks.filter((x) => newPostIds.has(x.post_id as string)), "nothing");
  await putRows(tx, "log_speakers", r.log_speakers.filter((x) => boardIds.has(x.board_id as string) && (x.post_id == null || inPosts(x))), "nothing");
  await putRows(tx, "post_links", r.post_links.filter((x) => inPosts(x, "a") && inPosts(x, "b")), "nothing");
  await putRows(tx, "calendar_events", r.calendar_events.map((x) => withAuthor(x, "made_by")), "nothing");
  await putRows(tx, "ddays", r.ddays, "nothing");
  const haveBannersBefore = await have("link_banners", r.link_banners.map((x) => x.id as string));
  await putRows(tx, "link_banners", r.link_banners, "nothing");
  const themeIds = ((await tx`select id from app.themes`) as unknown as Raw[]).map((x) => x.id as string);
  const haveStickersBefore = await have("stickers", r.stickers.map((x) => x.id as string));
  await putRows(tx, "stickers", r.stickers.filter((x) => themeIds.includes(x.theme_id as string)), "nothing");
  await putRows(tx, "color_sets", r.color_sets, "nothing");
  await putRows(tx, "calendar_stickers", r.calendar_stickers, "nothing");
  await putRows(tx, "calendar_memos", r.calendar_memos.map((x) => withAuthor(x, "updated_by")), "nothing");

  // 세계: 없는 것만 — 지금 게시판이 파일 때보다 넓게 열려 있으면 구경을 좁혀서(K8과 같은 생각)
  const worlds = planWorlds(r, (id) => boardIds.has(id), people, (id) => {
    const now = nowBoards.get(id);
    const then = fileBoards.get(id);
    return now && then ? { then: String(then.view), now: String(now.view) } : null;
  });
  const newWorlds = await mergeWorlds(tx, worlds.rows, (t, rows, c) => putRows(tx, t, rows, c));
  const haveWorlds = await have("w_worlds", [...worlds.ids]);

  // 파일: 더한 글 · 스티커 · 배너에 붙은 것만(테마 · 위젯 · 홈 꾸밈은 더하기에서 안 바뀌어요 — 가짜 문과 같음).
  // 이미 있던 글 · 스티커 · 배너에는 같은 홈의 백업일 때만(빈칸이 된 사진을 다시 채우는 길) — 다른 홈의 파일이 남의 글에 사진을 붙이지 못하게(K14)
  const haveStickers = await have("stickers", r.stickers.map((x) => x.id as string));
  const haveBanners = await have("link_banners", r.link_banners.map((x) => x.id as string));
  const newStickers = new Set(r.stickers.map((x) => x.id as string).filter((id) => !haveStickersBefore.has(id) && haveStickers.has(id)));
  const newBanners = new Set(r.link_banners.map((x) => x.id as string).filter((id) => !haveBannersBefore.has(id) && haveBanners.has(id)));
  const okPost = (id: string) => newPostIds.has(id) || (o.same && postIds.has(id));
  const okSticker = (id: string) => newStickers.has(id) || (o.same && haveStickers.has(id));
  const okBanner = (id: string) => newBanners.has(id) || (o.same && haveBanners.has(id));
  let missing = 0;
  const revive: Raw[] = [];
  const adopt: Raw[] = [];
  for (const f of r.files) {
    const wanted = f.world_id ? newWorlds.has(f.world_id as string) || (o.same && haveWorlds.has(f.world_id as string)) : f.post_id ? okPost(f.post_id as string) : (f.sticker_id && okSticker(f.sticker_id as string)) || (f.link_banner_id && okBanner(f.link_banner_id as string));
    if (!wanted) {
      // 글에 붙은 사진인데 못 들인 것은 빈칸으로 셈(테마 · 위젯 꾸밈은 더하기에서 원래 안 들여요)
      if (f.post_id && !(o.same && cur.has(f.id as string))) missing++;
      continue;
    }
    const src = sourceOf(f, o.same, cur, gone, o.uploads);
    if (!src) {
      if (!(o.same && cur.has(f.id as string))) missing++;
      continue;
    }
    if (src.kind === "revive") revive.push({ ...f, type: src.gone.type, variants: src.gone.variants });
    else if (src.kind === "adopt") adopt.push(f);
  }
  await putFiles(ctx, [], revive, adopt, o);
  return { narrowed: narrowed + worlds.narrowed, missing };
}

/** 이름이 겹치면 뒤에 2 · 3 …(가짜 문 freeName과 같음 — D5 8-6) */
function freeName(taken: string[], name: string): string {
  const key = (x: string) => x.trim().toLowerCase();
  if (!taken.some((t) => key(t) === key(name))) return name;
  for (let i = 2; i < 100; i++) {
    const n = `${[...name].slice(0, 9).join("")} ${i}`;
    if (!taken.some((t) => key(t) === key(n))) return n;
  }
  return name;
}

/** 파일 줄 넣기 — 남는 줄은 가리키는 곳만 고치고 · 빠진 자리의 줄은 되살리고 · 올린 사진은 그 자리로(꾸밈이면 공개 통으로 베낌) */
async function putFiles(ctx: Pick<DoorCtx, "tx" | "store" | "afterCommit">, keep: { row: Raw; now: FileNow }[], revive: Raw[], adopt: Raw[], o: ApplyIn): Promise<void> {
  const tx = ctx.tx;
  const refCols = (f: Raw) => ({ state: f.state as string, post_id: s(f.post_id), board_id: s(f.board_id), widget_id: s(f.widget_id), sticker_id: s(f.sticker_id), link_banner_id: s(f.link_banner_id), world_id: s(f.world_id), w_ref: s(f.w_ref), name: typeof f.name === "string" ? f.name.slice(0, 200) : "" });
  for (const k of keep) {
    const c = refCols(k.row);
    await tx`update app.files set state = ${c.state}, post_id = ${c.post_id}, board_id = ${c.board_id}, widget_id = ${c.widget_id}, sticker_id = ${c.sticker_id}, link_banner_id = ${c.link_banner_id}, world_id = ${c.world_id}, w_ref = ${c.w_ref}, draft_id = null where id = ${k.row.id as string}`;
  }
  if (revive.length) {
    await putRows(tx, "files", revive, "nothing");
    await tx`delete from app.files_gone where id = any(${revive.map((x) => x.id as string)})`;
  }
  for (const f of adopt) {
    const up = o.uploads.get(f.id as string)!;
    const [row] = (await tx`select id, state, type, variants from app.files where id = ${up} and owner_id = ${o.viewer.id} and state = 'temp' for update`) as unknown as Raw[];
    if (!row) continue;
    const c = refCols(f);
    const from = { id: up, state: "temp" as FileState, type: row.type as string, variants: (row.variants as string[]) ?? [] };
    if (c.state === "decor") {
      // 꾸밈 그림은 공개 통으로 베끼고(D8 3-1), 비공개 통의 사본은 저장이 끝난 뒤에 지워요(attach.ts adoptAsDecor와 같음)
      const store = ctx.store();
      for (const v of ["orig", "view", "thumb"] as const) {
        if (!from.variants.includes(v)) continue;
        const a = fileKey(from, v, "temp");
        const b = fileKey(from, v, "decor");
        if (a && b) await store.copy(a, b);
      }
      const old = allKeys(from, "temp");
      ctx.afterCommit(async () => {
        for (const k of old) await store.remove(k.bucket, [k.key]).catch(() => undefined);
      });
    }
    await tx`update app.files set state = ${c.state}, post_id = ${c.post_id}, board_id = ${c.board_id}, widget_id = ${c.widget_id}, sticker_id = ${c.sticker_id}, link_banner_id = ${c.link_banner_id}, world_id = ${c.world_id}, w_ref = ${c.w_ref}, draft_id = null, name = ${c.name} where id = ${up}`;
  }
}

async function setHome(tx: Tx, home: Raw, cols: Map<string, Col[]>): Promise<void> {
  const names = new Set((cols.get("home_public") ?? []).map((c) => c.name));
  const keys = Object.keys(home).filter((k) => names.has(k));
  if (keys.length) await tx`update app.home_public h set ${joinFrags(tx, keys.map((k) => tx`${tx(k)} = x.${tx(k)}`))} from jsonb_populate_record(null::app.home_public, ${JSON.stringify(home)}::text::jsonb) x`;
  await tx`update app.home_public set main_theme = (select id from app.themes order by ord, id limit 1) where main_theme is null or main_theme not in (select id from app.themes)`;
}

/** 없는 글 · 일정을 가리키는 알림을 지워요(가짜 문 pruneNotifyRefs와 같음) */
export async function pruneNotify(tx: Tx): Promise<void> {
  await tx`
    delete from app.notifications n
    where (n.ref_kind = 'post' and not exists (select 1 from app.posts p where p.id = n.ref_id))
       or (n.ref_kind = 'event' and not exists (select 1 from app.calendar_events e where e.id = n.ref_id))`;
}
