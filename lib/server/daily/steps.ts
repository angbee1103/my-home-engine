import "server-only";
import { can, isOk } from "@/lib/auth/can";
import { purgeRoomTrash } from "@/lib/world/server/doors/roomTrash";
import { AUDIT_KEEP, AUTO_BACKUP_EVERY, BACKUP_REMIND, DAILY_RUN, LINK_GC, NOTI_KEEP, NOTI_REPEAT, REJECT_KEEP, STORAGE_FREE, TEMP_KEEP, TRASH_DAYS, USAGE_WARN } from "@/lib/config/limits";
import type { Db, Tx } from "../db";
import { purgeOne, trashEntries } from "../doors/trash";
import { allKeys, type FileState } from "../files/keys";
import { sweepLooseFiles } from "../files/sweep";
import { dailyCalendarNotes } from "../notify/daily";
import { addNotes } from "../notify/make";
import { viewersOf } from "../notify/viewers";
import { sendPushes } from "../push/send";
import { pruneRequests } from "@/lib/world/server/once";
import type { BucketRole, Store } from "../storage";
import { makeAutoBackup, orphanAutoKeys, pruneAutoBackups } from "../backup/auto";

/**
 * 날마다 도는 일의 한 가지씩(D8 6-1의 차례 · 백엔드 B14). 차례와 묶음은 ./run.ts가 정해요.
 * 일마다 **거래 하나**(또는 그보다 작게 나눠서) — 한 가지가 실패해도 다른 일은 해요. 한 번에 하는 양에 끝이 있어서(DAILY_RUN) 다 못 하면 다음 날 이어서 해요.
 * 저장소의 파일 지우기는 줄을 지운 거래가 끝난 뒤에 해요(실패해도 줄이 없는 파일은 "떠도는 파일" 정리가 다시 찾아요).
 */

type Raw = Record<string, unknown>;
const DAY = 86_400_000;
const ago = (now: Date, ms: number) => new Date(now.getTime() - ms);

export type StepDeps = { db: Db; store: () => Store; now: Date; origin: string; log: (line: string) => void };

/** 거래 하나 + 끝난 뒤 할 일(파일 지우기) */
async function inTx<T>(d: StepDeps, work: (ctx: { tx: Tx; store: () => Store; afterCommit(fn: (db: Db) => Promise<void>): void }) => Promise<T>): Promise<T> {
  const after: Array<(db: Db) => Promise<void>> = [];
  const out = (await d.db.begin((tx) => work({ tx, store: d.store, afterCommit: (fn) => void after.push(fn) }))) as T;
  for (const fn of after) {
    try {
      await fn(d.db);
    } catch (e) {
      d.log(`[daily] after-commit failed ${e instanceof Error ? e.name : "error"}`);
    }
  }
  return out;
}

/* ── 2. 휴지통 정리(TRASH_DAYS가 지난 것 — 사진도 · D7 J5) ─────────────────────────── */

export async function stepTrash(d: StepDeps): Promise<{ purged: number }> {
  const cut = ago(d.now, TRASH_DAYS * DAY).getTime();
  return inTx(d, async (ctx) => {
    const all = await trashEntries(ctx.tx);
    const due = all.filter((x) => Date.parse(x.deleted_at) < cut).slice(0, DAILY_RUN.trashPer);
    // 게시판 줄이 먼저라(trashEntries의 차례) 그 안의 글은 게시판과 같이 지워지고, 뒤의 같은 글 줄은 그냥 지나가요
    for (const x of due) await purgeOne(ctx, x);
    // 세계형: 지운 대화방(세계 안의 휴지통 — D11-W5-1 11장)
    const rooms = await purgeRoomTrash(ctx, new Date(cut), DAILY_RUN.trashPer);
    return { purged: due.length + rooms };
  });
}

/* ── 3. 만료 정리 ─────────────────────────────────────────── */

export async function stepExpired(d: StepDeps): Promise<Record<string, number>> {
  const n = DAILY_RUN.rowsPer;
  const now = d.now;
  const count = (r: unknown) => (r as unknown[]).length;
  const out: Record<string, number> = {};
  // 거절된 신청 — REJECT_KEEP 뒤(그 전에도 같은 아이디 · 닉네임으로 새 신청이 오면 가입 문이 지워요 — X1-12)
  out.rejected = count(await d.db`
    delete from app.members where id in (
      select id from app.members where role = 'rejected' and coalesce(rejected_at, applied_at) < ${ago(now, REJECT_KEEP.days * DAY)}::timestamptz limit ${n})
    returning id`);
  out.reset_codes = count(await d.db`delete from app.reset_codes where member_id in (select member_id from app.reset_codes where expires_at < ${now}::timestamptz limit ${n}) returning member_id`);
  out.rate = count(await d.db`
    delete from app.rate_counters where (kind, key_hash) in (select kind, key_hash from app.rate_counters where until < ${now}::timestamptz limit ${n}) returning kind`);
  // 끝난 초대 코드 — 끝난 지(또는 다 쓴 지) LINK_GC 뒤
  const gc = ago(now, LINK_GC.daysAfterExpiry * DAY);
  out.invites = count(await d.db`
    delete from app.invite_codes where code in (
      select code from app.invite_codes
      where (expires_at is not null and expires_at < ${gc}::timestamptz) or (uses_left = 0 and made_at < ${gc}::timestamptz) limit ${n})
    returning code`);
  // 세계형: 끝난 세계 초대 링크(초대 코드와 같은 셈 · 그 링크로 온 신청이 아직 기다리면 남겨요 — 거절되면 횟수를 돌려줘야 해서)
  out.w_invites = count(await d.db`
    delete from app.w_invites where id in (
      select i.id from app.w_invites i
      where ((i.expires_at is not null and i.expires_at < ${gc}::timestamptz) or (i.uses_left = 0 and i.made_at < ${gc}::timestamptz))
        and not exists (select 1 from app.w_invite_claims c where c.invite_id = i.id) limit ${n})
    returning id`);
  // 끝난 로그인 — 그 로그인에 매인 기기 알림 줄도 DB가 같이 지워요(X1-14 · S9)
  out.sessions = count(await d.db`delete from app.sessions where token_hash in (select token_hash from app.sessions where expires_at < ${now}::timestamptz limit ${n}) returning token_hash`);
  // 비밀번호 글의 지난 통과표(D10-B4 6장 B14 줄)
  out.passes = count(await d.db`
    delete from app.post_passes where (key_hash, post_id) in (select key_hash, post_id from app.post_passes where until < ${now}::timestamptz limit ${n}) returning post_id`);
  // 로그 가져오기를 하다 만 자리(끝나는 때가 지남 — 나눠 보낸 줄도 같이)
  out.log_imports = count(await d.db`delete from app.log_imports where key_hash in (select key_hash from app.log_imports where expires_at < ${now}::timestamptz limit ${n}) returning key_hash`);
  // 세계형: 되돌릴 수 있는 때가 지난 붙여넣기 묶음(옛 값이 들어 있어서 오래 안 둬요 — W9-②-다)
  out.w_import_undo = count(await d.db`
    delete from app.w_import_undo where (world_id, member_id) in (select world_id, member_id from app.w_import_undo where until_at < ${now}::timestamptz limit ${n}) returning world_id`);
  // 세계형: 오래된 요청 번호표(REQ_TICKET.keepHours — 같은 요청이 다시 올 일이 없을 만큼 지난 것)
  out.w_requests = await d.db.begin((tx) => pruneRequests(tx, now));
  return out;
}

/* ── 4. 오래된 관리 기록 · 알림 ─────────────────────────────── */

export async function stepOldRows(d: StepDeps): Promise<Record<string, number>> {
  const n = DAILY_RUN.rowsPer;
  const yearAgo = new Date(d.now);
  yearAgo.setUTCFullYear(yearAgo.getUTCFullYear() - AUDIT_KEEP.years);
  // 관리 기록은 덧붙이기만 되는 표예요 — 이 거래 안에서만 정리 표시를 켜고 지워요(0002의 지킴이)
  const audit = await d.db.begin(async (tx) => {
    await tx`select set_config('app.audit_cleanup', 'on', true)`;
    return (await tx`delete from app.audit_log where id in (select id from app.audit_log where at < ${yearAgo}::timestamptz order by at limit ${n}) returning id`) as unknown as unknown[];
  });
  const notes = (await d.db`
    delete from app.notifications where id in (select id from app.notifications where created_at < ${ago(d.now, NOTI_KEEP.days * DAY)}::timestamptz limit ${n}) returning id`) as unknown as unknown[];
  return { audit: audit.length, notifications: notes.length };
}

/* ── 5. 파일 — 안 붙은 임시 파일 · 떠도는 파일 · 어디서도 안 쓰는 꾸밈 그림 · 저장 공간 크기 ─────────────── */

/** 꾸밈 그림을 가리킬 수 있는 자리(테마 · 위젯 · 지난 배치 · 홈 정보 · 게시판 꾸밈 · 스티커 · 배너) — 줄을 글자로 모아 파일 번호를 찾아요 */
async function decorRefsText(tx: Tx | Db): Promise<string> {
  const rows = (await tx`
    select t::text as x from app.themes t
    union all select w::text from app.widgets w
    union all select l::text from app.layout_history l
    union all select h::text from app.home_public h
    union all select b::text from app.boards b
    union all select s::text from app.stickers s
    union all select k::text from app.link_banners k`) as unknown as Raw[];
  return rows.map((r) => r.x as string).join("\n");
}

const idOfKey = (key: string): string | null => {
  const m = /^(?:f|d)\/([^/]+)\//.exec(key) ?? /^tmp\/([^/]+)$/.exec(key);
  return m ? m[1]! : null;
};

export type FilesResult = { loose: number; orphans: number; decor: number; gone: number; bytes: number | null; complete: boolean };

export async function stepFiles(d: StepDeps): Promise<FilesResult> {
  let store: Store;
  try {
    store = d.store();
  } catch {
    // 저장소 값이 없는 홈: 줄만 정리할 수 있는 것도 없어요(지우면 저장소에 파일이 남아요) — 크기도 못 재요
    return { loose: 0, orphans: 0, decor: 0, gone: 0, bytes: null, complete: false };
  }
  // ① TEMP_KEEP이 지난 올리다 만 것 · 끝내 안 붙은 것(쓰던 글의 사진은 남음 — X1-15 · S18)
  const loose = await sweepLooseFiles(d.db, store, d.now);

  // ①-2 "바꾸기 · 되돌리기"로 표에서 빠진 파일(files_gone — B15 ②)은 TRASH_DAYS가 지나면 저장소에서도 지워요(D8 6-1 5번).
  //      줄을 먼저 지우고 파일을 지워요(파일 지우기가 실패하면 아래 ③의 떠도는 파일 정리가 다음에 다시 찾아요)
  const goneRows = (await d.db`
    delete from app.files_gone where id in (select id from app.files_gone where gone_at < ${ago(d.now, TRASH_DAYS * DAY)}::timestamptz order by gone_at limit 500)
    returning id, state, type, variants`) as unknown as Raw[];
  for (const g of goneRows) {
    for (const k of allKeys({ id: g.id as string, state: g.state as FileState, type: g.type as string, variants: (g.variants as string[]) ?? [] })) await store.remove(k.bucket, [k.key]).catch(() => undefined);
  }

  // ② 어디서도 안 쓰는 꾸밈 그림(D10-B10 153 · D10-B11 168) — 테마를 지울 때 같이 사라진 위젯의 그림 · 안 설정에서 빠진 옛 그림.
  //    붙은 곳(스티커 · 배너 · 위젯 · 게시판)이 살아 있으면 건드리지 않고, 그 밖에는 모든 자리의 글자에 그 번호가 없을 때만 지워요.
  const graceAt = ago(d.now, DAILY_RUN.orphanHours * 3600_000);
  let decor = 0;
  const cands = (await d.db`
    select f.id, f.state, f.type, f.variants from app.files f
    where f.state = 'decor' and f.created_at < ${graceAt}::timestamptz
      and (f.sticker_id is null or not exists (select 1 from app.stickers s where s.id = f.sticker_id))
      and (f.link_banner_id is null or not exists (select 1 from app.link_banners k where k.id = f.link_banner_id))
      and (f.widget_id is null or not exists (select 1 from app.widgets w where w.id = f.widget_id))
      and (f.board_id is null or not exists (select 1 from app.boards b where b.id = f.board_id))
    order by f.created_at limit 500`) as unknown as Raw[];
  if (cands.length) {
    await inTx(d, async (ctx) => {
      // 같은 때 누가 그 그림을 붙이지 못하게 후보 줄을 붙잡고 다시 봐요
      await ctx.tx`select id from app.files where id = any(${cands.map((c) => c.id as string)}) order by id for update`;
      const text = await decorRefsText(ctx.tx);
      const drop = cands.filter((c) => !text.includes(`"${c.id as string}"`)).slice(0, 200);
      if (!drop.length) return;
      const ids = drop.map((c) => c.id as string);
      await ctx.tx`delete from app.files where id = any(${ids}) and state = 'decor'`;
      const { removeFiles } = await import("../files/refs");
      await removeFiles(drop, ctx.store, ctx.afterCommit);
      decor = drop.length;
    });
  }

  // ③ 떠도는 파일(통에는 있는데 표에 줄이 없음 — 영구 삭제 뒤 지우기가 실패했거나 놓친 것) · 오래된 시험 쪽지(probe/) · 저장 공간 크기
  let bytes = 0;
  let complete = true;
  let orphans = 0;
  const removeBudget = 500;
  for (const bucket of ["priv", "pub"] as BucketRole[]) {
    const { items, more } = await store.scan(bucket, "", DAILY_RUN.scanMax);
    if (more) complete = false;
    for (const it of items) bytes += it.bytes;
    const old = items.filter((it) => it.at.getTime() < graceAt.getTime());
    // 자동 백업 목록에 줄이 없는 자동 백업 파일(지우기가 실패했거나 빌드의 백업이 줄을 못 적음 — B15)
    const strayAuto = bucket === "priv" ? new Set(await orphanAutoKeys(d.db, old, graceAt)) : new Set<string>();
    const ids = [...new Set(old.map((it) => idOfKey(it.key)).filter((x): x is string => !!x))];
    const stateOf = new Map<string, string>();
    for (let i = 0; i < ids.length; i += 1000) {
      const part = ids.slice(i, i + 1000);
      for (const r of (await d.db`select id, state from app.files where id = any(${part})`) as unknown as Raw[]) stateOf.set(r.id as string, r.state as string);
      // 빠진 파일의 자리(files_gone)에 있는 번호도 "줄이 있는 파일"로 봐요 — TRASH_DAYS까지 남겨 둬요(B15 ② · 되돌리기)
      for (const r of (await d.db`select id, state from app.files_gone where id = any(${part})`) as unknown as Raw[]) if (!stateOf.has(r.id as string)) stateOf.set(r.id as string, r.state as string);
    }
    const tempCut = d.now.getTime() - TEMP_KEEP.hours * 3600_000;
    for (const it of old) {
      if (orphans >= removeBudget) break;
      const id = idOfKey(it.key);
      const st = id ? stateOf.get(id) : undefined;
      // 그 자리에 있어야 할 파일인가: 비공개 통 f/ = 꾸밈이 아닌 붙은 파일 · 공개 통 d/ = 꾸밈 그림 · tmp/ = 아직 올리는 중(TEMP_KEEP까지)
      let gone = false;
      if (id && it.key.startsWith("f/")) gone = bucket === "pub" || st === undefined || st === "decor" || st === "uploading";
      else if (id && it.key.startsWith("d/")) gone = bucket === "priv" || st !== "decor";
      else if (id && it.key.startsWith("tmp/")) gone = it.at.getTime() < tempCut && st !== "uploading";
      const probe = it.key.startsWith("probe/");
      // 백업 만들기가 둔 자료 묶음(bk/ — 주소는 BACKUP_LINK 동안만 열려요) · 목록에 없는 자동 백업 파일(B15)
      if (bucket === "priv" && (it.key.startsWith("bk/") || strayAuto.has(it.key))) gone = true;
      if (!gone && !probe) continue; // 그 밖의 자리(목록에 있는 자동 백업 auto-backup/ 등)는 이 일이 안 건드려요
      await store.remove(bucket, [it.key]).catch(() => undefined);
      bytes -= it.bytes;
      orphans++;
    }
  }
  return { loose: loose.rows, orphans, decor, gone: goneRows.length, bytes: Math.max(0, bytes), complete };
}

/* ── 6. 알림(일정 · 백업할 때 · 저장 공간 · 달마다 사용량) ─────────────── */

export type NotesResult = { calendar: number; backup_due: number; storage: number; usage_check: number };

/** 홈 시간대의 이번 달(YYYY-MM) */
export const monthKey = (day: string) => day.slice(0, 7);

export async function stepNotes(d: StepDeps, st: { day: string; storageBytes: number | null; usageMonth: string | null }): Promise<NotesResult> {
  const out: NotesResult = { calendar: 0, backup_due: 0, storage: 0, usage_check: 0 };
  // 오늘의 일정 알림(B13의 함수 — 같은 날 두 번 안 감 · 기기 알림까지 보내요)
  out.calendar = (await dailyCalendarNotes(d.db, { now: d.now, origin: d.origin })).length;

  const pushTo = new Set<string>();
  await d.db.begin(async (tx) => {
    const staff = ((await tx`select id from app.members where role in ('owner', 'co') order by id`) as unknown as Raw[]).map((r) => r.id as string);
    const vs = await viewersOf(tx, staff);
    const t = d.now.getTime();
    const recent = async (to: string, kind: string, days: number, openToo = false) =>
      ((await tx`
        select 1 from app.notifications where to_id = ${to} and kind = ${kind}
          and (created_at > ${new Date(t - days * DAY)}::timestamptz ${openToo ? tx`or read_at is null` : tx``}) limit 1`) as unknown as unknown[]).length > 0;

    // 백업할 때가 됨(BACKUP_REMIND · 백업 탭의 스위치) — 주인 · "백업 · 휴지통 비우기"를 맡은 공동 작성자 · NOTI_REPEAT마다 한 번
    // 마지막 백업 = 백업 기록의 마지막 "만들기"(B15 — 자동 백업은 내려받을 수 없어서 셈에 안 넣어요 · D8 5장)
    const [hp] = (await tx`select backup_remind from app.home_private limit 1`) as unknown as Raw[];
    const [lm] = (await tx`select at from app.backup_log where what = 'make' order by at desc limit 1`) as unknown as Raw[];
    const lastMake: Date | null = lm ? new Date(lm.at as string | Date) : null;
    const due = hp?.backup_remind !== false && (!lastMake || t - lastMake.getTime() >= BACKUP_REMIND.months * 30 * DAY);
    if (due) {
      for (const id of staff) {
        const v = vs.get(id);
        if (!v || !isOk(can(v, "backup.create"))) continue;
        if (await recent(id, "backup_due", NOTI_REPEAT.backupDueDays)) continue;
        for (const x of await addNotes(tx, [id], { kind: "backup_due", ref_kind: "none", ref_id: null, group_key: `backup_due:${st.day}`, actor_id: null }, d.now, vs)) {
          pushTo.add(x);
          out.backup_due++;
        }
      }
    }
    // 사진 저장 공간(USAGE_WARN) — 주인 · NOTI_REPEAT마다 한 번(안 읽은 것이 있으면 새로 안 만들어요)
    if (st.storageBytes !== null && st.storageBytes / STORAGE_FREE.r2Bytes >= USAGE_WARN.ratio) {
      const pct = Math.round((st.storageBytes / STORAGE_FREE.r2Bytes) * 100);
      for (const id of staff) {
        const v = vs.get(id);
        if (!v || !isOk(can(v, "notify.owner_ops"))) continue;
        if (await recent(id, "storage", NOTI_REPEAT.storageDays, true)) continue;
        for (const x of await addNotes(tx, [id], { kind: "storage", ref_kind: "none", ref_id: null, group_key: `storage:${st.day}`, actor_id: null, pct }, d.now, vs)) {
          pushTo.add(x);
          out.storage++;
        }
      }
    }
    // 달마다 "이번 달 사용량을 확인해 주세요"(24 문서 8장 ①) — 주인 · 그 달의 첫 실행에 한 번
    const month = monthKey(st.day);
    if (st.usageMonth !== month) {
      for (const id of staff) {
        const v = vs.get(id);
        if (!v || !isOk(can(v, "notify.owner_ops"))) continue;
        for (const x of await addNotes(tx, [id], { kind: "usage_check", ref_kind: "none", ref_id: null, group_key: `usage_check:${month}`, actor_id: null }, d.now, vs)) {
          pushTo.add(x);
          out.usage_check++;
        }
      }
    }
  });
  if (pushTo.size) await sendPushes(d.db, [...pushTo], { origin: d.origin, now: d.now, log: d.log });
  return out;
}

/* ── 7. 주마다 자동 백업(B15 · D8 6-1 7번 · X1-09 · R12) ─────────────── */

export type AutoBackupResult = { made: boolean; skipped: "same" | "not_due" | "checked" | "no_home" | null; pruned: number };

/**
 * 지난 주마다 백업에서 AUTO_BACKUP_EVERY.everyDays가 지났으면 하나 만들어요 — 그사이 바뀐 것이 없으면 건너뛰어요(R12).
 * 건너뛴 날은 checkedAt에 적어 두고 everyDays 동안 다시 안 살펴요(날마다 모든 표를 읽지 않게).
 * 나이 · 개수를 넘은 자동 백업은 날마다 정리해요(새로 안 만든 날에도 — X1-09 · S20).
 */
export async function stepAutoBackup(d: StepDeps, st: { checkedAt: string | null }): Promise<AutoBackupResult & { checkedAt: string | null }> {
  const store = d.store();
  const pruned = await pruneAutoBackups(d.db, store, d.now);
  const [owner] = (await d.db`select 1 from app.members where role = 'owner' limit 1`) as unknown as unknown[];
  if (!owner) return { made: false, skipped: "no_home", pruned, checkedAt: st.checkedAt };
  if (st.checkedAt && d.now.getTime() - Date.parse(st.checkedAt) < AUTO_BACKUP_EVERY.everyDays * DAY) return { made: false, skipped: "checked", pruned, checkedAt: st.checkedAt };
  const r = await makeAutoBackup(d.db, store, "weekly", d.now, { onlyIfDue: true });
  if ("skipped" in r) return { made: false, skipped: r.skipped, pruned, checkedAt: r.skipped === "same" ? d.now.toISOString() : st.checkedAt };
  return { made: true, skipped: null, pruned, checkedAt: null };
}
