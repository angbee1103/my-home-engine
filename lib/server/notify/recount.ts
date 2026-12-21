import "server-only";
import type { Db, Tx } from "../db";

/**
 * "몇 개"를 **실제 자료에서 다시 세기**(고침 2026-12-17) — 가짜 문 lib/data/fake/notify.ts의 recount와 같은 규칙.
 *
 * 왜: 안 읽은 알림 줄에 새 일이 올 때마다 1씩 더하기만 했더니, 종 모양에서 알림을 안 누르고 바로 승인하거나 타래를 연 것까지
 *   계속 세었어요(신청이 한 명인데 "2개", 새 메모가 하나인데 "2개"). 그래서 더하지 않고, 이미 처리했거나 본 것을 빼고 셌어요.
 *
 * | 열쇠 | 세는 것 |
 * |---|---|
 * | `join` | 지금 승인을 기다리는 사람 가운데, 내가 이 알림을 마지막으로 읽은 뒤에 신청한 사람(온 만큼 더하되 이 수를 넘지 않게 — 알림이 오기 전부터 기다리던 사람은 안 세요) |
 * | `memo:<타래>` | 남이 쓴 살아 있는 낱장 가운데, 알림이 가리키는 첫 낱장부터 · 내가 그 타래에서 본 곳 뒤의 것(가리키는 낱장도 그 첫 것으로) |
 * | `post:<글>:comments` | 남이 단 살아 있는 댓글 가운데, 알림이 가리키는 첫 댓글부터. 내 글이 아니면(내 댓글의 답글) 누구에게 단 답글인지 적어 둔 칸이 없어서, 온 만큼 더하되 이 수를 넘지 않게만 |
 *
 * 0개가 되면 그 줄은 "읽음"이 돼요(볼 일이 끝났으니까). 기준을 찾을 수 없는 줄(이 고침 전에 생긴 댓글 알림 · 영구 삭제된 낱장)은 있던 수 그대로예요.
 * 줄을 먼저 붙잡고(for update) **그다음 물음에서** 세요 — 둘이 동시에 승인해도 늦은 쪽이 앞쪽의 결과까지 보고 세요.
 */
type Raw = Record<string, unknown>;
type Opts = { /** 이 사람들의 줄만(없으면 그 열쇠의 안 읽은 줄 전부) */ to?: readonly string[]; /** 방금 새 일이 온 줄 — 0으로 내려가지 않아요(읽음과 엇갈려도 알림이 사라지지 않게) */ fresh?: boolean };

/** 답 = 읽음이 된 줄 수 */
export async function recount(db: Tx | Db, group: string, now: Date, o: Opts = {}): Promise<number> {
  const tx = db as Tx;
  const open = (await tx`
    select id, to_id, kind, count, entry from app.notifications
     where group_key = ${group} and read_at is null ${o.to ? tx`and to_id = any(${[...o.to]})` : tx``} order by id for update`) as unknown as Raw[];
  if (!open.length) return 0;
  const ids = open.map((n) => n.id as string);
  const kind = open[0]!.kind as string;
  const rows = (kind === "join"
    ? await tx`
        select n.id, true as known, null as first, true as cap,
               (select count(*)::int from app.members m where m.role = 'pending' and m.applied_at > coalesce(
                 (select max(r.read_at) from app.notifications r where r.to_id = n.to_id and r.group_key = n.group_key and r.read_at is not null), '-infinity'::timestamptz)) as c
          from app.notifications n where n.id = any(${ids})`
    : kind === "memo"
      ? await tx`
          select n.id, (f.id is not null or s.seen_at is not null) as known, x.c, x.first
            from app.notifications n
            left join app.memo_entries f on f.id = n.entry and f.post_id = n.ref_id
            left join app.memo_seen s on s.member_id = n.to_id and s.post_id = n.ref_id
            cross join lateral (
              select count(*)::int as c, (array_agg(e.id order by e.created_at, e.id))[1] as first from app.memo_entries e
               where e.post_id = n.ref_id and e.deleted_at is null and e.author_id is distinct from n.to_id
                 and e.created_at >= coalesce(f.created_at, '-infinity'::timestamptz) and e.created_at > coalesce(s.seen_at, '-infinity'::timestamptz)) x
           where n.id = any(${ids})`
      : kind === "comment"
        ? await tx`
            select n.id, f.id is not null as known, null as first, w.author_id is distinct from n.to_id as cap,
                   (select count(*)::int from app.comments c
                     where c.post_id = n.ref_id and c.deleted_at is null and c.author_id is distinct from n.to_id and c.created_at >= f.created_at) as c
              from app.notifications n
              left join app.comments f on f.id = n.entry and f.post_id = n.ref_id
              left join app.posts w on w.id = n.ref_id
             where n.id = any(${ids})`
        : []) as unknown as Raw[];
  const was = new Map(open.map((n) => [n.id as string, n]));
  const read: string[] = [];
  for (const r of rows) {
    if (r.known !== true) continue;
    const n = was.get(r.id as string)!;
    const c = r.cap === true ? Math.min(Number(n.count), Number(r.c)) : Number(r.c);
    if (c === 0 && !o.fresh) read.push(n.id as string);
    else {
      const count = Math.max(1, c);
      const entry = (r.first as string | null) ?? (n.entry as string | null);
      if (count !== Number(n.count) || entry !== n.entry) await tx`update app.notifications set count = ${count}, entry = ${entry} where id = ${n.id as string}`;
    }
  }
  if (read.length) await settle(tx, read, now);
  return read.length;
}

/** 볼 일이 끝난 줄을 읽음으로 — 남은 안 읽은 줄이 없는 사람은 방해 금지 동안 세어 둔 수도 비워요(다음 기기 알림에 옛 "그동안 N개"가 안 붙게) */
export async function settle(tx: Tx, ids: string[], now: Date): Promise<void> {
  const who = (await tx`update app.notifications set read_at = ${now}::timestamptz where id = any(${ids}) and read_at is null returning to_id`) as unknown as Raw[];
  await tx`
    update app.notify_prefs p set held = 0 where p.held > 0 and p.member_id = any(${who.map((r) => r.to_id as string)})
       and not exists (select 1 from app.notifications n where n.to_id = p.member_id and n.read_at is null)`;
}

/** 그 글의 댓글을 화면에서 펼쳐 봤어요 — 내 댓글 알림을 읽음으로(종 모양에서 누른 것과 같아요). 답 = 읽음이 된 줄 수 */
export async function readCommentsOf(tx: Tx, memberId: string, postId: string, now: Date): Promise<number> {
  const rows = (await tx`select id from app.notifications where to_id = ${memberId} and group_key = ${`post:${postId}:comments`} and read_at is null for update`) as unknown as Raw[];
  if (rows.length) await settle(tx, rows.map((r) => r.id as string), now);
  return rows.length;
}
