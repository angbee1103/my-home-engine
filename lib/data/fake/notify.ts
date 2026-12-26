/**
 * 가짜 문 — 알림(F22 · 시안 없음 — 10-5의 알림 창 · 알림 설정과 같은 모양 · D1 7장 5번 · D3 7장 · D4 9장 · D8 4장 · 18장 B).
 *
 * 누가 볼 수 있나 / 못 보나
 * - 알림 줄 · 알림 설정 · 기기 알림 기기는 **본인만**(주인도 남의 것은 못 봐요). 손님 · 승인 대기에게는 종 모양이 없어요(notify.own).
 * - 알림 줄에는 **제목 · 내용을 저장하지 않아요**(가리키는 번호만). 볼 때마다 "지금도 이 사람이 볼 수 있나"를 다시 확인해서
 *   제목을 채우고, 못 보게 됐으면 〈볼 수 없는 글이에요〉만(눌러도 안 가요 — D7 G12).
 * - 만들 때도 받는 사람이 **그 순간 그것을 볼 수 있을 때만** 만들어요. 내가 한 일은 나에게 안 와요(D8 4-3).
 * - 비밀번호 글: 서버는 받는 사람이 비밀번호를 풀었는지 몰라요 → **쓴 사람 · 주인에게만** 보내요(X1-83 — 통과표 없이 물어요).
 * - 같은 글 · 같은 타래의 안 읽은 알림은 한 줄로 합쳐요(count · group_key).
 * - 백업 가져오기 · 되돌리기 · 테마 팩으로 들어온 글은 알림을 만들지 않아요(확정 2026-12-02 — 23 문서 8장 F22 ③).
 *
 * 기기 알림(웹 푸시): 실제로 보내는 일은 백엔드예요(V1 프론트엔드 범위 밖 — 23 문서 1장). 여기서는 "이 기기에서 받기" 줄만 적어요.
 * 날마다 도는 일(일정 알림 · 백업할 때 · 저장 공간 · NOTI_KEEP 정리)은 서버의 예약 실행이에요 — 가짜는 종 모양을 열 때 하루 한 번 흉내.
 */

import { can, isOk } from "@/lib/auth/can";
import { KEEP_DAYS, NOTI_KEEP, NOTI_PAGE, NOTI_REPEAT, PUSH_DEVICES, BACKUP_REMIND, STORAGE_FREE, USAGE_WARN } from "@/lib/config/limits";
import type { CoBackupWhat, NotifyKind } from "@/lib/config/keys";
import { endpointShapeOk } from "../pushEndpoint";
import { canReceive as receives, checkPrefsPatch, prefsKindsFor, prefsRow, readPrefs, wantsKind } from "../notifyRules";
import { todayKey } from "@/lib/widgets/ddayMath";
import type { Fail, FakeDb, NotificationRow, NotifyCount, NotifyItem, NotifyPage, NotifyPrefsRow, NotifyPrefsView, NotifyTarget, PostRow, PushTestView, Result } from "../types";
import { FORBIDDEN } from "./read";
import { getDb, mutate } from "./store";
import { currentViewer, postTarget, viewerFor } from "./targets";

const DAY = 86_400_000;
const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", fields });
const done = <T>(data: T): Result<T> => ({ ok: true, data: structuredClone(data) });

function newId(): string {
  try {
    return `n-${crypto.randomUUID()}`;
  } catch {
    return `n-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  }
}

/* ── 알림 설정 ──────────────────────────────────────────── */

/** 그 사람의 알림 설정(없으면 처음 값 — 종류 모두 켬 · 사이트 안 켬 · 방해 금지 DND_0 · 규칙은 서버 문과 같이 lib/data/notifyRules.ts) */
export function prefsOf(d: FakeDb, memberId: string): NotifyPrefsRow {
  return prefsRow(memberId, readPrefs(d.notify_prefs.find((p) => p.member_id === memberId)));
}

function wants(d: FakeDb, memberId: string, kind: NotifyKind): boolean {
  return wantsKind(readPrefs(d.notify_prefs.find((p) => p.member_id === memberId)), kind);
}

/** 받는 사람이 그 글을 지금 볼 수 있나 — 통과표 없이(비밀번호 글은 쓴 사람 · 주인만 — X1-83) */
function canSeePost(d: FakeDb, memberId: string, p: PostRow | undefined): boolean {
  if (!p || p.deleted_at !== null) return false;
  const t = postTarget(d, p);
  if (!t) return false;
  return isOk(can(viewerFor(d, memberId), "post.view", { ...t, unlocked: false }));
}

/** 알림을 받을 수 있는 사람인가(손님 · 승인 대기 · 거절됨은 종 모양이 없어요) */
function canReceive(d: FakeDb, memberId: string | null): memberId is string {
  return !!memberId && receives(viewerFor(d, memberId));
}

/* ── 알림 만들기(일을 한 문 안에서 · 같은 자료 바꾸기 안에서 — D8 18장 B) ── */

type Make = Omit<NotificationRow, "id" | "count" | "created_at" | "read_at"> & { count?: number };

/** 한 줄 더하기 — 같은 사람 · 같은 group_key의 안 읽은 줄이 있으면 그 줄에 합쳐요(N개 · 때는 새로) */
export function addNote(db: FakeDb, n: Make, now = new Date().toISOString()): void {
  if (!canReceive(db, n.to_id) || !wants(db, n.to_id, n.kind)) return;
  const same = db.notifications.find((x) => x.to_id === n.to_id && x.group_key === n.group_key && x.read_at === null);
  if (same) {
    same.count += n.count ?? 1;
    same.created_at = now;
    if (same.actor_id !== n.actor_id) same.actor_id = null; // 여러 사람이면 이름을 안 붙여요
    return;
  }
  db.notifications.push({ ...n, id: newId(), count: n.count ?? 1, created_at: now, read_at: null });
}

/**
 * "몇 개"를 실제 자료에서 다시 세기(고침 2026-12-17) — 서버 lib/server/notify/recount.ts와 같은 규칙(까닭 · 세는 것의 표는 그 파일).
 * 이미 승인했거나 본 것은 빼고 세고, 0개가 되면 읽음. 답 = 읽음이 된 줄 수. fresh = 방금 새 일이 온 줄(0으로 안 내려가요).
 */
export function recount(db: FakeDb, group: string, o: { to?: string; fresh?: boolean } = {}): number {
  const now = new Date().toISOString();
  let read = 0;
  for (const n of db.notifications) {
    if (n.group_key !== group || n.read_at !== null || (o.to !== undefined && n.to_id !== o.to)) continue;
    let c: number;
    if (n.kind === "join") {
      const last = db.notifications.reduce((a, r) => (r.to_id === n.to_id && r.group_key === group && r.read_at !== null && r.read_at > a ? r.read_at : a), "");
      c = Math.min(n.count, db.members.filter((m) => m.role === "pending" && m.applied_at > last).length);
    } else if (n.kind === "memo") {
      const f = db.memo_entries.find((e) => e.id === n.entry && e.post_id === n.ref_id);
      const seen = db.memo_seen.find((s) => s.member_id === n.to_id && s.post_id === n.ref_id);
      if (!f && !seen) continue;
      const fresh = db.memo_entries
        .filter((e) => e.post_id === n.ref_id && e.deleted_at === null && e.author_id !== n.to_id && e.created_at >= (f?.created_at ?? "") && e.created_at > (seen?.seen_at ?? ""))
        .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
      c = fresh.length;
      if (fresh[0]) n.entry = fresh[0].id;
    } else if (n.kind === "comment") {
      const f = db.comments.find((x) => x.id === n.entry && x.post_id === n.ref_id);
      if (!f) continue;
      c = db.comments.filter((x) => x.post_id === n.ref_id && x.deleted_at === null && x.author_id !== n.to_id && x.created_at >= f.created_at).length;
      if (db.posts.find((p) => p.id === n.ref_id)?.author_id !== n.to_id) c = Math.min(n.count, c);
    } else continue;
    if (c === 0 && !o.fresh) {
      n.read_at = now;
      read++;
    } else n.count = Math.max(1, c);
  }
  return read;
}

/** 내 글에 댓글 · 내 댓글에 답글(D8 4-2 · 15장 ①) — 글을 쓴 사람 · (답글이면) 그 댓글을 쓴 멤버. 손님 댓글이 몰려도 한 줄 */
export function noteComment(db: FakeDb, actorId: string | null, post: PostRow, parentId: string | null, commentId: string): void {
  const to = new Set<string>();
  if (post.author_id) to.add(post.author_id);
  if (parentId) {
    const pc = db.comments.find((c) => c.id === parentId);
    if (pc?.author_id) to.add(pc.author_id);
  }
  if (actorId) to.delete(actorId); // 내가 한 일은 나에게 안 와요
  for (const id of to) {
    if (!canSeePost(db, id, post)) continue;
    addNote(db, { to_id: id, kind: "comment", ref_kind: "post", ref_id: post.id, group_key: `post:${post.id}:comments`, actor_id: actorId, entry: commentId });
    recount(db, `post:${post.id}:comments`, { to: id, fresh: true });
  }
}

/** 메모 타래가 이어짐 — 그 타래에 낱장을 쓴 적 있는 사람(이은 본인은 빼고 · D8 4-2) */
export function noteMemo(db: FakeDb, actorId: string | null, thread: PostRow, entryId: string): void {
  const to = new Set<string>();
  for (const e of db.memo_entries) if (e.post_id === thread.id && e.deleted_at === null && e.author_id) to.add(e.author_id);
  if (actorId) to.delete(actorId);
  for (const id of to) {
    if (!canSeePost(db, id, thread)) continue;
    const before = db.notifications.find((x) => x.to_id === id && x.group_key === `memo:${thread.id}` && x.read_at === null);
    addNote(db, { to_id: id, kind: "memo", ref_kind: "post", ref_id: thread.id, group_key: `memo:${thread.id}`, actor_id: actorId, entry: before?.entry ?? entryId });
    recount(db, `memo:${thread.id}`, { to: id, fresh: true });
  }
}

/** 가입 신청이 들어옴 — 주인 · "가입 승인"을 맡은 공동 작성자(신청이 여럿이면 한 줄로) */
export function noteJoin(db: FakeDb, applicantId: string): void {
  for (const m of db.members) {
    if (m.id === applicantId || (m.role !== "owner" && m.role !== "co")) continue;
    if (!isOk(can(viewerFor(db, m.id), "join.approve", {}))) continue;
    addNote(db, { to_id: m.id, kind: "join", ref_kind: "none", ref_id: null, group_key: "join", actor_id: applicantId });
    recount(db, "join", { to: m.id, fresh: true });
  }
}

/** 공동 작성자가 백업을 만들거나 가져옴(되돌리기 포함) → 주인(늘 옴 · 합치지 않음 · D8 4-2 · X1-19) */
export function noteCoBackup(db: FakeDb, actorId: string | null, what: CoBackupWhat): void {
  if (!actorId || viewerFor(db, actorId).role !== "co") return;
  for (const m of db.members) {
    if (!isOk(can(viewerFor(db, m.id), "notify.owner_ops"))) continue;
    addNote(db, { to_id: m.id, kind: "co_backup", ref_kind: "none", ref_id: null, group_key: `co_backup:${newId()}`, actor_id: actorId, what });
  }
}

/** 공동 작성자가 다시 정하기 코드를 만듦 → 주인(늘 옴 · D2 2-5 · 8장 6번 · X1-19) */
export function noteCoReset(db: FakeDb, actorId: string | null, targetId: string): void {
  if (!actorId || viewerFor(db, actorId).role !== "co") return;
  for (const m of db.members) {
    if (!isOk(can(viewerFor(db, m.id), "notify.owner_ops"))) continue;
    addNote(db, { to_id: m.id, kind: "co_reset", ref_kind: "member", ref_id: targetId, group_key: `co_reset:${newId()}`, actor_id: actorId });
  }
}

/* ── 지우는 때(D8 3-4 · 4-5 · X1-10 · X1-14) ─────────────── */

/** 나간 사람(탈퇴 · 내보내짐 · 신청 취소) — 그 사람의 알림 · 알림 설정 · 기기 알림 기기 */
export function dropNotifyOf(db: FakeDb, memberId: string): void {
  db.notifications = db.notifications.filter((n) => n.to_id !== memberId);
  db.notify_prefs = db.notify_prefs.filter((p) => p.member_id !== memberId);
  db.push_devices = db.push_devices.filter((p) => p.member_id !== memberId);
}

/** 비밀번호를 바꿈 — 그 사람의 모든 기기 알림 기기를 지워요(다른 기기는 로그아웃되니까 · D8 4-5) */
export function dropDevicesOf(db: FakeDb, memberId: string): void {
  db.push_devices = db.push_devices.filter((p) => p.member_id !== memberId);
}

/**
 * 그 기기에서 로그아웃 — 이 기기의 줄만, 그것도 **지금 로그아웃하는 사람의 줄만**(F23 다-01 · AK-1 "기기 줄 = 본인만").
 * 남의 기기 주소를 보내도(또는 손님이 보내도) 아무 줄도 안 지워져요.
 */
export function dropDevice(db: FakeDb, endpoint: string, memberId: string | null): void {
  if (!memberId) return;
  db.push_devices = db.push_devices.filter((p) => !(p.endpoint === endpoint && p.member_id === memberId));
}

/** "지금 홈을 바꾸기" · 되돌리기 뒤 — 가리키는 글 · 일정이 사라진 알림은 같이 지워요(X1-10) */
export function pruneNotifyRefs(db: FakeDb): void {
  const posts = new Set(db.posts.map((p) => p.id));
  const events = new Set(db.calendar_events.map((e) => e.id));
  db.notifications = db.notifications.filter((n) => (n.ref_kind === "post" ? !!n.ref_id && posts.has(n.ref_id) : n.ref_kind === "event" ? !!n.ref_id && events.has(n.ref_id) : true));
}

/* ── 날마다 도는 일(가짜 흉내 · D8 6-1의 3 · 4 · 6번 가운데 알림 쪽) ─────── */

/** 오늘 이미 돌았으면 아무것도 안 해요. force = 보는 사람 바꾸기 도구의 [날마다 도는 일 지금 돌리기] */
export function runDaily(db: FakeDb, now = new Date(), force = false): boolean {
  const today = todayKey(now);
  if (!force && db.job_state.daily_on === today) return false;
  const nowIso = now.toISOString();
  const t = now.getTime();
  // 4. NOTI_KEEP이 지난 알림 · 3. 로그인이 끝난 기기 알림 줄(X1-14)
  db.notifications = db.notifications.filter((n) => t - Date.parse(n.created_at) <= NOTI_KEEP.days * DAY);
  db.push_devices = db.push_devices.filter((p) => Date.parse(p.session_until) > t);
  // 6. 오늘의 일정 알림 — "나만" = 만든 사람 / "멤버에게도" = 멤버부터 모두 · 여러 날 일정은 시작하는 날 한 번
  for (const e of db.calendar_events) {
    if (e.alarm === "off" || e.start !== today) continue;
    const to = e.alarm === "me" ? [e.by] : db.members.filter((m) => m.role === "member" || m.role === "co" || m.role === "owner").map((m) => m.id);
    for (const id of to) {
      const key = `event:${e.id}:${today}`;
      if (db.notifications.some((n) => n.to_id === id && n.group_key === key)) continue;
      if (!isOk(can(viewerFor(db, id), "calendar.view", { guest_calendar: db.home_public.guest_calendar }))) continue;
      addNote(db, { to_id: id, kind: "calendar", ref_kind: "event", ref_id: e.id, group_key: key, actor_id: null, day: today }, nowIso);
    }
  }
  // 6. 백업할 때가 됨(BACKUP_REMIND · 백업 탭의 스위치) — 주인 · "백업 · 휴지통 비우기"를 맡은 공동 작성자 · NOTI_REPEAT마다 한 번
  const lastMake = db.backup_log.filter((r) => r.what === "make").reduce<string | null>((a, r) => (!a || r.at > a ? r.at : a), null);
  const due = db.home_private.backup_remind !== false && (!lastMake || t - Date.parse(lastMake) >= BACKUP_REMIND.months * 30 * DAY);
  if (due) {
    for (const m of db.members) {
      if ((m.role !== "owner" && m.role !== "co") || !isOk(can(viewerFor(db, m.id), "backup.create"))) continue;
      const recent = db.notifications.some((n) => n.to_id === m.id && n.kind === "backup_due" && t - Date.parse(n.created_at) < NOTI_REPEAT.backupDueDays * DAY);
      if (!recent) addNote(db, { to_id: m.id, kind: "backup_due", ref_kind: "none", ref_id: null, group_key: `backup_due:${today}`, actor_id: null }, nowIso);
    }
  }
  // 6. 저장 공간(USAGE_WARN) — 주인 · NOTI_REPEAT마다 한 번
  const used = db.files.reduce((s, f) => s + (f.bytes || 0), 0);
  const pct = Math.round((used / STORAGE_FREE.r2Bytes) * 100);
  if (used / STORAGE_FREE.r2Bytes >= USAGE_WARN.ratio) {
    for (const m of db.members) {
      if (!isOk(can(viewerFor(db, m.id), "notify.owner_ops"))) continue;
      const recent = db.notifications.some((n) => n.to_id === m.id && n.kind === "storage" && (n.read_at === null || t - Date.parse(n.created_at) < NOTI_REPEAT.storageDays * DAY));
      if (!recent) addNote(db, { to_id: m.id, kind: "storage", ref_kind: "none", ref_id: null, group_key: `storage:${today}`, actor_id: null, pct }, nowIso);
    }
  }
  // 6. 달마다 "이번 달 사용량을 확인해 주세요"(24 문서 8장 ① · B14) — 주인 · 그 달의 첫 실행에 한 번(서버 문 stepNotes와 같은 규칙)
  const month = today.slice(0, 7);
  if (db.job_state.usage_month !== month) {
    for (const m of db.members) {
      if (!isOk(can(viewerFor(db, m.id), "notify.owner_ops"))) continue;
      addNote(db, { to_id: m.id, kind: "usage_check", ref_kind: "none", ref_id: null, group_key: `usage_check:${month}`, actor_id: null }, nowIso);
    }
    db.job_state.usage_month = month;
  }
  db.job_state.daily_on = today;
  return true;
}

/* ── 문 ─────────────────────────────────────────────────── */

function me(): string | null {
  const v = currentViewer(getDb());
  return isOk(can(v, "notify.own")) ? v.id : null;
}

/** 한 줄을 그때의 권한으로 채워요(제목 · 갈 곳 — 못 보면 비움) */
function itemOf(d: FakeDb, n: NotificationRow): NotifyItem {
  const v = viewerFor(d, n.to_id);
  const nick = (id: string | null | undefined) => (id ? (d.members.find((m) => m.id === id && m.role !== "rejected")?.nickname ?? null) : null);
  const base: NotifyItem = { id: n.id, kind: n.kind, count: n.count, at: n.created_at, read: n.read_at !== null, gone: false, title: null, where: null, who: null, whom: null, what: n.what ?? null, pct: n.pct ?? null, to: null };
  if (n.ref_kind === "post") {
    const p = d.posts.find((x) => x.id === n.ref_id);
    if (!p || !canSeePost(d, n.to_id, p)) return { ...base, gone: true };
    const b = d.boards.find((x) => x.id === p.board_id);
    const entryAlive = n.entry ? d.memo_entries.some((e) => e.id === n.entry && e.deleted_at === null) : false;
    const to: NotifyTarget = { t: "post", board: p.board_id, post: p.id, ...(n.kind === "memo" && entryAlive ? { entry: n.entry } : {}), ...(n.kind === "comment" ? { comments: true } : {}) };
    return { ...base, title: p.title, where: b?.name ?? null, to };
  }
  if (n.ref_kind === "event") {
    const e = d.calendar_events.find((x) => x.id === n.ref_id);
    if (!e || !isOk(can(v, "calendar.view", { guest_calendar: d.home_public.guest_calendar }))) return { ...base, gone: true };
    return { ...base, title: e.name, to: { t: "day", date: n.day ?? e.start } };
  }
  // 제어판을 가리키는 알림 — 지금도 그 탭을 볼 수 있을 때만 눌러서 가요(글이 아니라서 "볼 수 없는 글"은 아님)
  const to: NotifyTarget | null =
    n.kind === "join"
      ? isOk(can(v, "join.approve", {})) ? { t: "admin", section: "members", tab: "pending" } : null
      : n.kind === "co_reset"
        ? isOk(can(v, "member.list")) ? { t: "admin", section: "members", tab: "list" } : null
        : n.kind === "co_backup" || n.kind === "backup_due"
          ? isOk(can(v, "backup.create")) ? { t: "admin", section: "trash", tab: "backup" } : null
          : n.kind === "storage" || n.kind === "usage_check"
            ? isOk(can(v, "admin.misc")) ? { t: "admin", section: "trash", tab: "ver" } : null
            : null;
  // 사람 이름은 화면이 쓰는 알림에만, 그리고 지금 그 탭을 열 수 있을 때만 실어요(F23 다-02 · AK-1 "볼 때마다 지금 권한으로").
  // 가입 신청 알림은 화면 글에 이름이 없으니 처음부터 안 실어요 — 승인 권한이 빠진 사람에게 신청자 닉네임이 가지 않게.
  if (!to || n.kind === "join") return { ...base, to };
  return { ...base, who: n.count > 1 ? null : nick(n.actor_id), whom: n.ref_kind === "member" ? nick(n.ref_id) : null, to };
}

/** 알림 창 — 새 것이 위 · 쪽마다 NOTI_PAGE(PC 6 · 모바일 5). 날마다 도는 일 흉내도 여기서 하루 한 번 */
export async function notify_list(input: unknown = {}): Promise<Result<NotifyPage>> {
  const id = me();
  if (!id) return FORBIDDEN;
  const o = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const per = o.per === NOTI_PAGE.mobile ? NOTI_PAGE.mobile : NOTI_PAGE.pc;
  const page0 = typeof o.page === "number" && Number.isInteger(o.page) && o.page >= 1 ? o.page : 1;
  if (getDb().job_state.daily_on !== todayKey()) mutate((db) => runDaily(db));
  const d = getDb();
  const mine = d.notifications.filter((n) => n.to_id === id).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const pages = Math.max(1, Math.ceil(mine.length / per));
  const page = Math.min(page0, pages);
  const items = mine.slice((page - 1) * per, page * per).map((n) => itemOf(d, n));
  return done({ items, total: mine.length, page, pages, unread: mine.filter((n) => n.read_at === null).length });
}

/** 메뉴줄 종 모양의 숫자(안 읽은 수) · "사이트 안"이 꺼져 있으면 화면이 숫자를 안 보여요 */
export async function notify_count(): Promise<Result<NotifyCount>> {
  const id = me();
  if (!id) return FORBIDDEN;
  if (getDb().job_state.daily_on !== todayKey()) mutate((db) => runDaily(db));
  const d = getDb();
  return done({ unread: d.notifications.filter((n) => n.to_id === id && n.read_at === null).length, site: prefsOf(d, id).site });
}

/** [읽음](누르면 그곳으로 가며) · [모두 읽음](ids = "all") · 그 글의 댓글을 펼쳐 봄({ post }) — 내 것만 */
export async function notify_read(ids: unknown): Promise<Result<{ count: number }>> {
  const id = me();
  if (!id) return FORBIDDEN;
  const d = getDb();
  // 그 글의 댓글을 펼쳐 봄 — 내 댓글 알림만(없는 글이어도 0줄)
  const post = ids && typeof ids === "object" && !Array.isArray(ids) ? (ids as { post?: unknown }).post : undefined;
  if (post !== undefined && (typeof post !== "string" || !post || post.length > 120)) return invalid("ids");
  const mine = new Set(d.notifications.filter((n) => n.to_id === id).map((n) => n.id));
  const pick = post !== undefined ? d.notifications.filter((n) => n.to_id === id && n.group_key === `post:${post as string}:comments`).map((n) => n.id) : ids === "all" ? [...mine] : Array.isArray(ids) && ids.length > 0 && ids.every((x) => typeof x === "string" && mine.has(x)) ? (ids as string[]) : null;
  if (!pick) return invalid("ids");
  const now = new Date().toISOString();
  let count = 0;
  mutate((db) => {
    for (const n of db.notifications) {
      if (n.to_id !== id || n.read_at !== null || !pick.includes(n.id)) continue;
      n.read_at = now;
      count++;
    }
  });
  return done({ count });
}

/** 알림 설정 창 — 이 사람에게 오는 종류만 · 이 기기(endpoint)의 기기 알림이 켜져 있나 */
export async function notify_prefs_get(endpoint: unknown = null): Promise<Result<NotifyPrefsView>> {
  const id = me();
  if (!id) return FORBIDDEN;
  const d = getDb();
  const v = viewerFor(d, id);
  const p = prefsOf(d, id);
  const k = prefsKindsFor(v);
  const ep = typeof endpoint === "string" ? endpoint : null;
  return done({
    kinds: k.kinds.map((key) => ({ key, on: p.kinds[key] !== false })),
    always: k.always,
    backup_due: k.backupDue ? { on: d.home_private.backup_remind !== false, can_switch: true } : null,
    site: p.site,
    push_here: !!ep && d.push_devices.some((x) => x.member_id === id && x.endpoint === ep),
    push_devices: d.push_devices.filter((x) => x.member_id === id).length,
    dnd: p.dnd,
    // 가짜 자료는 기기 알림을 실제로 보내지 않아서 공개 열쇠가 없어요(이 기기의 주소 흉내만 — lib/notify/device.ts)
    push_key: null,
  });
}

/** 알림 설정 고치기 — 보낸 칸만(종류 켬 / 끔 · 사이트 안 · 방해 금지) · 누르면 바로 저장(10-5와 같이) */
export async function notify_prefs_set(patch: unknown): Promise<Result<NotifyPrefsView>> {
  const id = me();
  if (!id) return FORBIDDEN;
  const got = checkPrefsPatch(readPrefs(prefsOf(getDb(), id)), patch);
  if (!got.ok) return invalid(...got.fields);
  mutate((db) => {
    db.notify_prefs = [...db.notify_prefs.filter((p) => p.member_id !== id), prefsRow(id, got.next)];
  });
  const o = patch as Record<string, unknown>;
  return notify_prefs_get(typeof o.endpoint === "string" ? o.endpoint : null);
}


/**
 * 이 기기에서 기기 알림 받기(브라우저가 "허용"한 뒤에 불러요) — 로그인 유지로 들어온 사람만(X1-14 · push.enable).
 * 한 사람의 기기는 PUSH_DEVICES까지(넘으면 가장 오래된 것부터 빼요). 가짜는 기기 주소만 적어요(열쇠 둘 · 보내는 일은 서버 — B13).
 */
export async function push_device_add(input: unknown): Promise<Result<{ devices: number }>> {
  const d = getDb();
  const v = currentViewer(d);
  const a = can(v, "push.enable");
  if (!isOk(a)) return a.result === "blocked" ? { ok: false, error: "blocked", reason: a.reason } : FORBIDDEN;
  const o = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  if (!endpointShapeOk(o.endpoint)) return invalid("endpoint");
  const endpoint = o.endpoint;
  const old = endpointShapeOk(o.old) ? o.old : null; // 이 기기가 전에 쓰던 주소(내 줄만 빼요 · S22-old)
  const ua = typeof o.ua === "string" ? o.ua.slice(0, 60) : "";
  const id = v.id!;
  const now = new Date();
  mutate((db) => {
    db.push_devices = db.push_devices.filter((p) => p.endpoint !== endpoint && !(p.endpoint === old && p.member_id === id)); // 같은 기기에 다른 사람이 있었으면 그 줄은 빠져요
    db.push_devices.push({ member_id: id, endpoint, ua, added_at: now.toISOString(), session_until: new Date(now.getTime() + KEEP_DAYS * DAY).toISOString() });
    const mine = db.push_devices.filter((p) => p.member_id === id).sort((a, b) => a.added_at.localeCompare(b.added_at));
    const extra = mine.length - PUSH_DEVICES;
    if (extra > 0) {
      const drop = new Set(mine.slice(0, extra).map((p) => p.endpoint));
      db.push_devices = db.push_devices.filter((p) => !(p.member_id === id && drop.has(p.endpoint)));
    }
  });
  return done({ devices: getDb().push_devices.filter((p) => p.member_id === id).length });
}

/** 이 기기에서 기기 알림 끄기(내 줄만) */
export async function push_device_remove(endpoint: unknown): Promise<Result<{ devices: number }>> {
  const id = me();
  if (!id) return FORBIDDEN;
  if (!endpointShapeOk(endpoint)) return invalid("endpoint");
  mutate((db) => {
    db.push_devices = db.push_devices.filter((p) => !(p.member_id === id && p.endpoint === endpoint));
  });
  return done({ devices: getDb().push_devices.filter((p) => p.member_id === id).length });
}

/** 시험 알림 보내기(주인만 · Z38-owner) — 가짜 자료는 실제로 보내지 않아요(횟수 막기도 서버만). 이 기기를 안 켰으면 그렇다고 */
export async function push_test(endpoint: unknown): Promise<Result<PushTestView>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!isOk(can(v, "push.test"))) return FORBIDDEN;
  return done({ state: d.push_devices.some((p) => p.member_id === v.id && p.endpoint === endpoint) ? "fake" : "off" });
}
