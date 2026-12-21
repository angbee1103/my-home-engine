import "server-only";
import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import { isNotifyKind } from "@/lib/data/notifyRules";
import type { NotificationRow, NotifyItem, NotifyTarget } from "@/lib/data/types";
import type { Db, Tx } from "../db";
import { worldsOfNotes } from "@/lib/world/server/note";
import { roomsOfNotes } from "@/lib/world/server/roomNotes";
import { postsWithTarget } from "../posts";

/**
 * 알림 줄 → 알림 창의 한 줄(서버 · 백엔드 B13) — 가짜 문 itemOf와 같은 규칙.
 *
 * 볼 때마다 **지금 그 사람의 권한으로** 제목 · 게시판 이름 · 갈 곳을 채워요. 못 보게 된 글(휴지통 · 비공개로 좁힘 ·
 * 게시판을 좁힘)이면 gone = true · 제목 · 이름 · 갈 곳 0(D7 G12). 비밀번호 글은 쓴 사람 · 주인만(통과표 없이 — X1-83).
 * 사람 이름은 화면이 쓰는 알림(공동 작성자의 백업 · 코드)에만, 그것도 지금 그 탭을 열 수 있을 때만. 가입 신청 알림에는 처음부터 안 실어요(G15).
 *
 * 알림 창(그 사람으로 내려가서 — 읽기 규칙이 한 겹 더 거름)과 기기 알림 보내기(서버 그대로 — 그 사람으로 can())가 같이 써요.
 */

type Raw = Record<string, unknown>;

export function toNotification(r: Raw): NotificationRow {
  const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : v === null || v === undefined ? null : String(v));
  return {
    id: r.id as string,
    to_id: r.to_id as string,
    kind: r.kind as NotificationRow["kind"],
    ref_kind: r.ref_kind as NotificationRow["ref_kind"],
    ref_id: (r.ref_id as string | null) ?? null,
    group_key: r.group_key as string,
    count: Number(r.count),
    actor_id: (r.actor_id as string | null) ?? null,
    entry: (r.entry as string | null) ?? null,
    what: (r.what as NotificationRow["what"]) ?? null,
    pct: r.pct === null || r.pct === undefined ? null : Number(r.pct),
    day: (r.day as string | null) ?? null,
    created_at: iso(r.created_at)!,
    read_at: iso(r.read_at),
  };
}

/** 알림 줄들을 그 사람(v)의 지금 권한으로 채워요 — 줄의 차례 그대로 */
export async function fillItems(tx: Tx | Db, v: Viewer, rows: readonly NotificationRow[]): Promise<NotifyItem[]> {
  const t = tx as Tx;
  const postIds = rows.filter((n) => n.ref_kind === "post" && n.ref_id).map((n) => n.ref_id!);
  const posts = postIds.length ? await postsWithTarget(t, postIds) : new Map();
  const entries = rows.filter((n) => n.kind === "memo" && n.entry).map((n) => n.entry!);
  const alive = new Set(
    ((entries.length ? await t`select id from app.memo_entries where id = any(${entries}) and deleted_at is null` : []) as unknown as Raw[]).map((r) => r.id as string),
  );
  const eventIds = rows.filter((n) => n.ref_kind === "event" && n.ref_id).map((n) => n.ref_id!);
  const events = new Map(
    ((eventIds.length ? await t`select id, name, start_day from app.calendar_events where id = any(${eventIds})` : []) as unknown as Raw[]).map((r) => [r.id as string, r]),
  );
  const [home] = (eventIds.length ? await t`select guest_calendar from app.home_public limit 1` : [{ guest_calendar: false }]) as unknown as Raw[];
  const guestCalendar = home?.guest_calendar === true;
  const worlds = await worldsOfNotes(tx, v, rows.filter((n) => n.ref_kind === "world"));
  const rooms = await roomsOfNotes(tx, v, rows.filter((n) => n.ref_kind === "room"));
  const people = rows.flatMap((n) => [n.actor_id, n.ref_kind === "member" ? n.ref_id : null]).filter((x): x is string => !!x);
  const nicks = new Map(
    ((people.length ? await t`select id, nickname from app.members where id = any(${[...new Set(people)]}) and role <> 'rejected'` : []) as unknown as Raw[]).map((r) => [r.id as string, r.nickname as string]),
  );
  const nick = (id: string | null | undefined) => (id ? (nicks.get(id) ?? null) : null);

  return rows.map((n): NotifyItem => {
    const kind = isNotifyKind(n.kind) ? n.kind : "comment";
    const base: NotifyItem = { id: n.id, kind, count: n.count, at: n.created_at, read: n.read_at !== null, gone: false, title: null, where: null, who: null, whom: null, what: n.what ?? null, pct: n.pct ?? null, to: null };
    if (n.ref_kind === "post") {
      const x = n.ref_id ? posts.get(n.ref_id) : undefined;
      if (!x || x.t.deleted || !isOk(can(v, "post.view", { ...x.t, unlocked: false }))) return { ...base, gone: true };
      const to: NotifyTarget = { t: "post", board: x.p.board_id, post: x.p.id, ...(n.kind === "memo" && n.entry && alive.has(n.entry) ? { entry: n.entry } : {}), ...(n.kind === "comment" ? { comments: true } : {}) };
      return { ...base, title: x.p.title, where: x.b.name, to };
    }
    if (n.ref_kind === "event") {
      const e = n.ref_id ? events.get(n.ref_id) : undefined;
      if (!e || !isOk(can(v, "calendar.view", { guest_calendar: guestCalendar }))) return { ...base, gone: true };
      return { ...base, title: e.name as string, to: { t: "day", date: n.day ?? (e.start_day as string) } };
    }
    if (n.ref_kind === "world") {
      const w = worlds.get(n.id);
      return w ? { ...base, title: w.name, to: { t: "world", board: w.board, world: n.ref_id! } } : { ...base, gone: true };
    }
    if (n.ref_kind === "room") {
      const r = rooms.get(n.id);
      return r ? { ...base, title: r.world_name, where: r.room_name, to: { t: "room", board: r.board, world: r.world, room: n.ref_id! } } : { ...base, gone: true };
    }
    // 제어판을 가리키는 알림 — 지금도 그 탭을 볼 수 있을 때만 눌러서 가요(글이 아니라서 "볼 수 없는 글"은 아님)
    const to: NotifyTarget | null =
      kind === "join"
        ? isOk(can(v, "join.approve", {})) ? { t: "admin", section: "members", tab: "pending" } : null
        : kind === "co_reset"
          ? isOk(can(v, "member.list")) ? { t: "admin", section: "members", tab: "list" } : null
          : kind === "co_backup" || kind === "backup_due"
            ? isOk(can(v, "backup.create")) ? { t: "admin", section: "trash", tab: "backup" } : null
            : kind === "storage" || kind === "usage_check"
              ? isOk(can(v, "admin.misc")) ? { t: "admin", section: "trash", tab: "ver" } : null
              : null;
    if (!to || kind === "join") return { ...base, to };
    return { ...base, who: n.count > 1 ? null : nick(n.actor_id), whom: n.ref_kind === "member" ? nick(n.ref_id) : null, to };
  });
}
