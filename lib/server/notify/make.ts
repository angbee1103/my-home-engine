import "server-only";
import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import type { CoBackupWhat } from "@/lib/config/keys";
import { canReceive, readPrefs, wantsKind } from "@/lib/data/notifyRules";
import type { NotificationRow } from "@/lib/data/types";
import type { DoorCtx } from "../door";
import type { Db, Tx } from "../db";
import { newId } from "../ids";
import type { PostWithTarget } from "../posts";
import { queuePush } from "../push/send";
import { recount } from "./recount";
import { viewersOf } from "./viewers";

/**
 * 알림 만들기(서버 · 백엔드 B13) — 가짜 문 lib/data/fake/notify.ts의 addNote · noteComment · noteMemo · noteJoin · noteCoReset와 같은 규칙.
 *
 * - 일을 한 그 문의 **거래 안에서** 만들어요(D8 18장 B) — 문이 거절 · 오류로 끝나면 알림도 없던 일이에요.
 * - 받는 사람이 **그 순간 그것을 볼 수 있을 때만**(그 사람으로 can() — 통과표 없이 · X1-83) · 내가 한 일은 나에게 0 ·
 *   손님 · 승인 대기 · 거절됨에게 0 · 끈 종류 0(D7 G17 · D8 4-3).
 * - 같은 사람 · 같은 열쇠(group_key)의 안 읽은 줄이 있으면 그 줄에 합쳐요(N개 — 가입 신청 · 메모 · 댓글은 더하지 않고 실제 자료에서 세요: ./recount.ts · 때는 새로 · 한 사람이 아니면 이름 칸을 비움) —
 *   DB의 "안 읽은 줄은 하나" 색인(notifications_open)이 지켜서 둘이 동시에 와도 한 줄이에요.
 * - 알림 줄에는 제목 · 내용 · 닉네임을 적지 않아요(번호만 — D3 7장).
 * - 만든 뒤에는 기기 알림을 보낼 차례에 넣어요(저장이 끝나고 답을 보낸 뒤 — ./send.ts).
 */

type Raw = Record<string, unknown>;
type Make = Omit<NotificationRow, "id" | "count" | "created_at" | "read_at" | "to_id"> & { count?: number };

async function prefsOf(tx: Tx | Db, ids: readonly string[]) {
  const rows = (ids.length ? await tx`select member_id, kinds, site, dnd from app.notify_prefs where member_id = any(${[...ids]})` : []) as unknown as Raw[];
  return new Map(rows.map((r) => [r.member_id as string, readPrefs(r)]));
}

/**
 * 알림 여러 줄 — 받을 수 없는 사람 · 끈 종류는 건너뛰어요. 돌려주는 값 = 실제로 적은(또는 합친) 받는 사람.
 * `to`마다 같은 내용(make)이에요. 받는 사람이 그 순간 볼 수 있나(글 · 일정 · 제어판)는 부르는 쪽이 먼저 걸러요.
 */
export async function addNotes(tx: Tx | Db, to: readonly string[], make: Make, now: Date, viewers?: Map<string, Viewer>): Promise<string[]> {
  const ids = [...new Set(to)];
  if (!ids.length) return [];
  const vs = viewers ?? (await viewersOf(tx, ids));
  const prefs = await prefsOf(tx, ids);
  const done: string[] = [];
  for (const id of ids) {
    const v = vs.get(id);
    if (!v || !canReceive(v) || !wantsKind(prefs.get(id) ?? readPrefs(null), make.kind)) continue;
    await tx`
      insert into app.notifications (id, to_id, kind, ref_kind, ref_id, group_key, count, actor_id, entry, what, pct, day, created_at)
      values (${newId()}, ${id}, ${make.kind}, ${make.ref_kind}, ${make.ref_id}, ${make.group_key}, ${make.count ?? 1}, ${make.actor_id},
              ${make.entry ?? null}, ${make.what ?? null}, ${make.pct ?? null}, ${make.day ?? null}, ${now}::timestamptz)
      on conflict (to_id, group_key) where read_at is null do update
        set count = app.notifications.count + excluded.count,
            created_at = excluded.created_at,
            actor_id = case when app.notifications.actor_id is not distinct from excluded.actor_id then app.notifications.actor_id end`;
    done.push(id);
  }
  return done;
}

/** 만들고 · 몇 개인지 실제 자료에서 세고 · 기기 알림 차례에 넣기(문 안에서) */
async function note(ctx: DoorCtx, to: readonly string[], make: Make, viewers?: Map<string, Viewer>): Promise<void> {
  const done = await addNotes(ctx.tx, to, make, ctx.now, viewers);
  if (!done.length) return;
  await recount(ctx.tx, make.group_key, ctx.now, { to: done, fresh: true });
  queuePush(ctx, done);
}

/** 받는 사람이 그 글을 지금 볼 수 있나 — 통과표 없이(비밀번호 글은 쓴 사람 · 주인만 — X1-83) */
const seesPost = (v: Viewer | undefined, x: PostWithTarget) => !!v && !x.t.deleted && isOk(can(v, "post.view", { ...x.t, unlocked: false }));

/** 내 글에 댓글 · 내 댓글에 답글(D8 4-2 · 15장 ①) — 줄의 entry = 안 읽은 첫 댓글(세는 기준) · 글을 쓴 사람 · (답글이면) 그 댓글을 쓴 멤버 · 손님 댓글이 몰려도 한 줄 */
export async function noteComment(ctx: DoorCtx, actorId: string | null, x: PostWithTarget, parentId: string | null, commentId: string): Promise<void> {
  const to = new Set<string>();
  if (x.p.author_id) to.add(x.p.author_id);
  if (parentId) {
    const [pc] = (await ctx.tx`select author_id from app.comments where id = ${parentId}`) as unknown as Raw[];
    if (pc?.author_id) to.add(pc.author_id as string);
  }
  if (actorId) to.delete(actorId); // 내가 한 일은 나에게 안 와요
  const vs = await viewersOf(ctx.tx, [...to]);
  const ok = [...to].filter((id) => seesPost(vs.get(id), x));
  await note(ctx, ok, { kind: "comment", ref_kind: "post", ref_id: x.p.id, group_key: `post:${x.p.id}:comments`, actor_id: actorId, entry: commentId }, vs);
}

/** 메모 타래가 이어짐 — 그 타래에 낱장을 쓴 적 있는 사람(이은 본인은 빼고 · D8 4-2). 처음 새로 이어진 낱장을 가리켜요(합칠 때는 그대로) */
export async function noteMemo(ctx: DoorCtx, actorId: string | null, x: PostWithTarget, entryId: string): Promise<void> {
  const rows = (await ctx.tx`
    select distinct author_id from app.memo_entries where post_id = ${x.p.id} and deleted_at is null and author_id is not null`) as unknown as Raw[];
  const to = new Set(rows.map((r) => r.author_id as string));
  if (actorId) to.delete(actorId);
  const vs = await viewersOf(ctx.tx, [...to]);
  const ok = [...to].filter((id) => seesPost(vs.get(id), x));
  await note(ctx, ok, { kind: "memo", ref_kind: "post", ref_id: x.p.id, group_key: `memo:${x.p.id}`, actor_id: actorId, entry: entryId }, vs);
}

/** 가입 신청이 들어옴 — 주인 · "가입 승인"을 맡은 공동 작성자(신청이 여럿이면 한 줄로 · 이름은 볼 때도 안 실어요 — D7 G15) */
export async function noteJoin(ctx: DoorCtx, applicantId: string): Promise<void> {
  const rows = (await ctx.tx`select id from app.members where role in ('owner', 'co') and id <> ${applicantId}`) as unknown as Raw[];
  const vs = await viewersOf(ctx.tx, rows.map((r) => r.id as string));
  const ok = [...vs.values()].filter((v) => isOk(can(v, "join.approve", {}))).map((v) => v.id!);
  await note(ctx, ok, { kind: "join", ref_kind: "none", ref_id: null, group_key: "join", actor_id: applicantId }, vs);
}

/** 주인에게만 가는 알림의 받는 사람(notify.owner_ops) */
async function owners(ctx: DoorCtx): Promise<Map<string, Viewer>> {
  const rows = (await ctx.tx`select id from app.members where role = 'owner'`) as unknown as Raw[];
  const vs = await viewersOf(ctx.tx, rows.map((r) => r.id as string));
  return new Map([...vs].filter(([, v]) => isOk(can(v, "notify.owner_ops"))));
}

/** 공동 작성자가 다시 정하기 코드를 만듦 → 주인(늘 옴 · 합치지 않음 · 코드 글자는 어디에도 안 실어요 — D7 B10-b) */
export async function noteCoReset(ctx: DoorCtx, actor: Viewer, targetId: string): Promise<void> {
  if (!actor.id || actor.role !== "co") return;
  const vs = await owners(ctx);
  await note(ctx, [...vs.keys()], { kind: "co_reset", ref_kind: "member", ref_id: targetId, group_key: `co_reset:${newId()}`, actor_id: actor.id }, vs);
}

/** 공동 작성자가 백업을 만들거나 가져옴(되돌리기 포함) → 주인(늘 옴 · 합치지 않음 — 백업 문은 B15) */
export async function noteCoBackup(ctx: DoorCtx, actor: Viewer, what: CoBackupWhat): Promise<void> {
  if (!actor.id || actor.role !== "co") return;
  const vs = await owners(ctx);
  await note(ctx, [...vs.keys()], { kind: "co_backup", ref_kind: "none", ref_id: null, group_key: `co_backup:${newId()}`, actor_id: actor.id, what }, vs);
}

