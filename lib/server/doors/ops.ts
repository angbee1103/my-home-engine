import "server-only";
import { can, isOk } from "@/lib/auth/can";
import { ENGINE_VERSION, GUIDE_URL } from "@/lib/config/keys";
import { AUTO_BACKUP_KEEP, BACKUP_REMIND, STORAGE_FREE, USAGE_WARN } from "@/lib/config/limits";
import { latestOf, type NoticeFile } from "@/lib/data/noticeFile";
import type { DailyStep, HealthRow, NoticeItem, Result, VersionInfo } from "@/lib/data/types";
import type { Tx } from "../db";
import { FORBIDDEN, defineDoor, invalid, type DoorCtx } from "../door";
import { checkStorage } from "../files/check";
import { noticeStale, readNoticeCache, refreshNotice } from "../notice";

/**
 * 제어판 › 휴지통 · 백업 › [버전 · 공지] 탭의 문 넷 + 홈 첫 화면의 보안 공지 띠(D8 7-2 · 7-3 · 25 문서 6장 B14) —
 * 가짜 문(lib/data/fake/notice.ts)과 같은 이름 · 같은 답.
 *
 * 누가: 버전 · 공지 · 연결 점검 = 주인 · 공동 작성자(admin.misc — 맡기기 스위치와 상관없음 · D7 I2-b) /
 *       띠 = **보안 공지만 · 주인에게만**(notice.band — 그 밖의 사람에게는 늘 빈 목록 · I6).
 * - 공지는 서버가 읽어 둔 파일(job_state의 notice 줄 — 서버만 읽는 자리)에서 와요. 읽은 지 오래됐으면 **답을 보낸 뒤에** 다시 읽어요(../notice.ts).
 *   그래서 이 문들은 서버 그대로 읽어요(reads: "server") — 사람마다 다른 것(읽음 · 띠)은 문이 지금 보는 사람 번호로만 걸러요.
 * - 공지는 글자로만(S13 — 모양 밖의 칸 · 길이 · 제어 문자는 읽을 때 걸러요 · 화면은 링크로 만들지 않아요).
 * - 연결 점검은 그 자리에서 재요(DB · 사진 저장소 쓰기 · 읽기 · 지우기 · 잠금 규칙이 꺼진 표 · DB 크기) + 날마다 도는 일이 적어 둔 것
 *   (마지막으로 돈 때 · 실패한 일 · 사진 저장 공간 크기).
 */

type Raw = Record<string, unknown>;
const DAY = 86_400_000;
const done = <T>(data: T): Result<T> => ({ ok: true, data });
const none = () => ({ ok: true as const, value: null });

/** 읽은 지 오래됐으면 답을 보낸 뒤에 다시 읽어요(둘이 같은 때 불러도 한 번 — refreshNotice가 잡아요) */
function refreshLater(ctx: DoorCtx, stale: boolean): void {
  if (stale) ctx.later((db) => refreshNotice(db, new Date()).then(() => undefined));
}

async function itemsFor(tx: Tx, file: NoticeFile, memberId: string | null): Promise<NoticeItem[]> {
  const read = new Set(
    memberId ? ((await tx`select notice_id from app.notice_reads where member_id = ${memberId}`) as unknown as Raw[]).map((r) => r.notice_id as string) : [],
  );
  return file.items.map((n) => ({ ...n, read: read.has(n.id) }));
}

export const version_info = defineDoor<null, VersionInfo>({
  name: "version_info",
  mode: "read",
  open: "anyone",
  reads: "server", // 공지 파일(서버만 읽는 자리) · 설치한 날(홈 안쪽 설정 — 공동 작성자도 봐야 해서)
  input: none,
  run: async (ctx) => {
    if (!isOk(can(ctx.viewer, "admin.misc"))) return FORBIDDEN;
    const cache = await readNoticeCache(ctx.tx);
    refreshLater(ctx, noticeStale(cache, ctx.now));
    const { latest, note } = latestOf(cache.file, ENGINE_VERSION);
    const [h] = (await ctx.tx`select installed_at from app.home_private limit 1`) as unknown as Raw[];
    const at = h?.installed_at ? new Date(h.installed_at as string).toISOString() : null;
    return done({ engine: ENGINE_VERSION, latest, latest_note: note, installed_at: at, guide_url: GUIDE_URL });
  },
});

export const notice_list = defineDoor<null, NoticeItem[]>({
  name: "notice_list",
  mode: "read",
  open: "anyone",
  reads: "server", // 공지 파일(서버만 읽는 자리) — 읽음은 지금 보는 사람 번호로만
  input: none,
  run: async (ctx) => {
    if (!isOk(can(ctx.viewer, "admin.misc"))) return FORBIDDEN;
    const cache = await readNoticeCache(ctx.tx);
    refreshLater(ctx, noticeStale(cache, ctx.now));
    return done(await itemsFor(ctx.tx, cache.file, ctx.viewer.id));
  },
});

/** 홈 첫 화면의 띠 — 안 읽은 보안 공지(주인에게만 · 그 밖의 사람에게는 늘 빈 목록 · I6) */
export const notice_band = defineDoor<null, NoticeItem[]>({
  name: "notice_band",
  mode: "read",
  open: "anyone",
  reads: "server", // 공지 파일(서버만 읽는 자리) — 주인 말고는 묻지도 않아요
  input: none,
  run: async (ctx) => {
    if (!isOk(can(ctx.viewer, "notice.band"))) return done([]);
    const cache = await readNoticeCache(ctx.tx);
    refreshLater(ctx, noticeStale(cache, ctx.now));
    return done((await itemsFor(ctx.tx, cache.file, ctx.viewer.id)).filter((n) => n.tag === "sec" && !n.read));
  },
});

/** [읽음] · [모두 읽음](ids = "all") — 사람마다 · 지금 공지 파일에 있는 번호만 */
export const notice_read = defineDoor<{ ids: unknown }, { count: number }>({
  name: "notice_read",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { ids: args[0] } }),
  run: async (ctx, { ids }) => {
    const me = ctx.viewer.id;
    if (!isOk(can(ctx.viewer, "admin.misc")) || !me) return FORBIDDEN;
    const all = (await readNoticeCache(ctx.tx)).file.items.map((n) => n.id);
    const pick = ids === "all" ? all : Array.isArray(ids) && ids.every((x) => typeof x === "string" && all.includes(x)) ? [...new Set(ids as string[])] : null;
    if (!pick || !pick.length) return invalid("ids");
    const rows = (await ctx.tx`
      insert into app.notice_reads (member_id, notice_id, read_at)
      select ${me}, x, ${ctx.now}::timestamptz from unnest(${pick}::text[]) as x
      on conflict do nothing returning notice_id`) as unknown as unknown[];
    return done({ count: rows.length });
  },
});

/** [지금 점검하기](D8 7-2 — 시안 네 줄 + 더한 네 줄 · 가짜 문과 같은 줄 · 같은 차례) */
export const health_check = defineDoor<null, HealthRow[]>({
  name: "health_check",
  mode: "read",
  open: "anyone",
  reads: "server", // 날마다 도는 일의 자리 · 잠금 규칙 · DB 크기(서버만 보는 것) — 사람마다 다른 것은 없어요
  input: none,
  run: async (ctx) => {
    if (!isOk(can(ctx.viewer, "admin.misc"))) return FORBIDDEN;
    const now = ctx.now.getTime();
    const daysAgo = (at: unknown) => (at ? Math.max(0, Math.floor((now - new Date(at as string).getTime()) / DAY)) : null);

    // 사진 저장소 — 통 둘에 쓰고 읽고 지워 봐요(설치 화면과 같은 함수 · 새 계정의 인증서 대기도 가려요)
    const r2 = await checkStorage(ctx.store);
    // 잠금 규칙이 꺼진 표(0이어야 해요 — 하나라도 있으면 빌드도 멈춰요)
    const [rls] = (await ctx.tx`
      select count(*)::int as n from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'app' and c.relkind in ('r', 'p') and not c.relrowsecurity`) as unknown as Raw[];
    const [daily] = (await ctx.tx`select ok_at, fails, data from app.job_state where key = 'daily'`) as unknown as Raw[];
    const [size] = (await ctx.tx`select pg_database_size(current_database())::bigint as n`) as unknown as Raw[];
    const data = (daily?.data as Raw | null) ?? {};
    const fails = (Array.isArray(daily?.fails) ? (daily!.fails as DailyStep[]) : []).filter((x) => typeof x === "string");
    const left = Array.isArray(data.left) ? (data.left as DailyStep[]) : [];
    const dailyN = daysAgo(daily?.ok_at);
    // 사진 저장 공간 — 날마다 도는 일이 잰 크기(아직 안 쟀으면 파일 표의 원본 크기 합)
    let used = typeof data.storage_bytes === "number" ? (data.storage_bytes as number) : null;
    if (used === null) {
      const [f] = (await ctx.tx`select coalesce(sum(bytes), 0)::bigint as n from app.files`) as unknown as Raw[];
      used = Number(f?.n ?? 0);
    }
    const dbUsed = Number(size?.n ?? 0);
    // 마지막 백업(백업 기록의 마지막 "만들기") · 마지막 자동 백업(갈래 상관없이 가장 새 것) — B15
    const [lastMake] = (await ctx.tx`select max(at) as at from app.backup_log where what = 'make'`) as unknown as Raw[];
    const [lastAuto] = (await ctx.tx`select max(at) as at from app.auto_backups`) as unknown as Raw[];
    const bk = daysAgo(lastMake?.at ?? null);
    const auto = daysAgo(lastAuto?.at ?? null);
    return done<HealthRow[]>([
      { key: "db", state: "ok" },
      r2.ok ? { key: "r2", state: "ok" } : { key: "r2", state: "warn", why: r2.why ?? "write" },
      { key: "backup", state: bk === null || bk > BACKUP_REMIND.months * 30 ? "warn" : "ok", n: bk },
      { key: "rls", state: (rls?.n as number) === 0 ? "ok" : "warn", n: rls?.n as number },
      { key: "daily", state: dailyN === null || dailyN >= 2 || fails.length || left.length ? "warn" : "ok", n: dailyN, ...(fails.length || left.length ? { fails: [...new Set([...fails, ...left])] } : {}) },
      // 자동 백업은 주마다(바뀐 것이 없으면 건너뜀) — 만든 지 TRASH_DAYS가 지나면 지워지니 그보다 오래됐으면 노랑
      { key: "auto", state: auto !== null && auto > AUTO_BACKUP_KEEP.maxAgeDays ? "warn" : "ok", n: auto },
      { key: "usage", state: used / STORAGE_FREE.r2Bytes >= USAGE_WARN.ratio ? "warn" : "ok", used, limit: STORAGE_FREE.r2Bytes },
      { key: "dbsize", state: dbUsed / STORAGE_FREE.dbBytes >= USAGE_WARN.ratio ? "warn" : "ok", used: dbUsed, limit: STORAGE_FREE.dbBytes },
    ]);
  },
});
