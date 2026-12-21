/**
 * 가짜 문 — 제어판 › 버전 · 공지 · 연결 점검 · 홈 첫 화면의 보안 공지 띠(F21 ② · 시안 12-7 · D8 7-2 · 7-3).
 *
 * 누가: 버전 · 공지 · 연결 점검 = 주인 · 공동 작성자(admin.misc — D2 4-5) / 홈 첫 화면의 띠 = **보안 공지만 · 주인에게만**(notice.band).
 * - 공지 파일은 진짜 서버가 날마다 한 번 · 이 탭을 열 때 읽어 와요(방문자의 브라우저가 바깥으로 나가지 않아요 · 보내는 것 없음).
 *   가짜 자료는 아래 SAMPLE_NOTICE_FILE(지어낸 공지 셋)을 그 파일인 척 읽어요(읽는 함수는 서버 문과 같은 lib/data/noticeFile.ts). 공지 파일의 주소(NOTICE_FILE_URL)는 배포 전에 정해요.
 * - 공지는 **글자로만**(주소가 적혀 있어도 누를 수 없는 글자 — 화면도 링크로 만들지 않아요) · 길이는 NOTICE_MAX · 모르는 꼬리표는 "안내".
 * - 읽음은 사람마다(notice_reads — 알림 설정과 기기 표의 notice_read 칸 흉내).
 * - 연결 점검은 가짜 자료라 DB · 저장소가 늘 "좋아요"예요. 날마다 도는 일은 가짜 자료에 없어서 fake 표시(백엔드부터 돌아요).
 */

import { can, isOk } from "@/lib/auth/can";
import { ENGINE_VERSION, GUIDE_URL } from "@/lib/config/keys";
import { AUTO_BACKUP_KEEP, BACKUP_REMIND, STORAGE_FREE, USAGE_WARN } from "@/lib/config/limits";
import { latestOf, readNoticeFile } from "../noticeFile";
import type { Fail, HealthRow, NoticeItem, Result, VersionInfo } from "../types";
import { FORBIDDEN } from "./read";
import { getDb, mutate } from "./store";
import { currentViewer } from "./targets";

const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", fields });
const done = <T>(data: T): Result<T> => ({ ok: true, data: structuredClone(data) });
const DAY = 86_400_000;

/** 가짜 공지 파일(D8 18장 D의 모양 — latest · items) — 지어낸 글이에요. 서버 문의 시험도 이 파일을 "읽어 온 것"으로 써요(두 문이 같은 답) */
export const SAMPLE_NOTICE_FILE: unknown = {
  latest: "0.1.1",
  items: [
    { id: "n-3", tag: "sec", date: "2026-11-26", title: "0.1.1 · 로그인 시도 제한을 고쳤어요", body: "업데이트를 권해요. 가이드의 \"업데이트하기\"를 따라 하면 돼요. https://example.invalid 같은 주소도 글자로만 보여요." },
    { id: "n-2", tag: "info", date: "2026-11-15", title: "무료 DB 조건이 바뀌었어요", body: "7일 동안 접속이 없으면 쉬게 돼요. 홈은 그대로예요." },
    { id: "n-1", tag: "info", date: "2026-11-02", title: "새 파일 형식 안내", body: "옛 파일도 그대로 열려요." },
  ],
};

function gate(): Fail | null {
  return isOk(can(currentViewer(getDb()), "admin.misc")) ? null : FORBIDDEN;
}

export async function version_info(): Promise<Result<VersionInfo>> {
  const g = gate();
  if (g) return g;
  const d = getDb();
  const { latest, note } = latestOf(readNoticeFile(SAMPLE_NOTICE_FILE), ENGINE_VERSION);
  return done({ engine: ENGINE_VERSION, latest, latest_note: note, installed_at: d.home_private.installed_at, guide_url: GUIDE_URL });
}

function itemsFor(memberId: string | null): NoticeItem[] {
  const d = getDb();
  const read = new Set(d.notice_reads.filter((r) => r.member_id === memberId).map((r) => r.notice_id));
  return readNoticeFile(SAMPLE_NOTICE_FILE).items.map((n) => ({ ...n, read: read.has(n.id) }));
}

export async function notice_list(): Promise<Result<NoticeItem[]>> {
  const g = gate();
  if (g) return g;
  return done(itemsFor(currentViewer(getDb()).id));
}

/** 홈 첫 화면의 띠 — 안 읽은 보안 공지(주인에게만 · 그 밖의 사람에게는 늘 빈 목록) */
export async function notice_band(): Promise<Result<NoticeItem[]>> {
  const v = currentViewer(getDb());
  if (!isOk(can(v, "notice.band"))) return done([]);
  return done(itemsFor(v.id).filter((n) => n.tag === "sec" && !n.read));
}

/** [읽음] · [모두 읽음](ids = "all") — 사람마다 */
export async function notice_read(ids: unknown): Promise<Result<{ count: number }>> {
  const d = getDb();
  const v = currentViewer(d);
  if (!isOk(can(v, "admin.misc")) || !v.id) return FORBIDDEN;
  const all = readNoticeFile(SAMPLE_NOTICE_FILE).items.map((n) => n.id);
  const pick = ids === "all" ? all : Array.isArray(ids) && ids.every((x) => typeof x === "string" && all.includes(x)) ? (ids as string[]) : null;
  if (!pick || !pick.length) return invalid("ids");
  const me = v.id;
  let n = 0;
  mutate((db) => {
    for (const id of pick) {
      if (db.notice_reads.some((r) => r.member_id === me && r.notice_id === id)) continue;
      db.notice_reads.push({ member_id: me, notice_id: id });
      n++;
    }
  });
  return done({ count: n });
}

/** [지금 점검하기](D8 7-2 — 시안 네 줄 + 더한 네 줄 · 서버 문과 같은 줄 · 같은 차례 — B14) */
export async function health_check(): Promise<Result<HealthRow[]>> {
  const g = gate();
  if (g) return g;
  const d = getDb();
  const now = Date.now();
  const daysAgo = (iso: string | undefined) => (iso ? Math.max(0, Math.floor((now - Date.parse(iso)) / DAY)) : null);
  const lastMake = d.backup_log.filter((r) => r.what === "make").sort((a, b) => b.at.localeCompare(a.at))[0]?.at;
  const lastAuto = [...d.auto_backups].sort((a, b) => b.at.localeCompare(a.at))[0]?.at;
  const bk = daysAgo(lastMake);
  const used = d.files.reduce((s, f) => s + (f.bytes || 0), 0);
  const ratio = used / STORAGE_FREE.r2Bytes;
  // DB 크기 — 가짜 자료는 이 브라우저에 둔 자료의 글자 수로 어림해요(진짜 서버는 DB가 알려 주는 크기)
  const dbUsed = JSON.stringify(d).length;
  return done([
    { key: "db", state: "ok" },
    { key: "r2", state: "ok" },
    { key: "backup", state: bk === null || bk > BACKUP_REMIND.months * 30 ? "warn" : "ok", n: bk },
    { key: "rls", state: "ok", n: 0 },
    { key: "daily", state: "ok", n: null, fake: true },
    { key: "auto", state: daysAgo(lastAuto) !== null && daysAgo(lastAuto)! > AUTO_BACKUP_KEEP.maxAgeDays ? "warn" : "ok", n: daysAgo(lastAuto) }, // 서버와 같은 규칙(B15)
    { key: "usage", state: ratio >= USAGE_WARN.ratio ? "warn" : "ok", used, limit: STORAGE_FREE.r2Bytes },
    { key: "dbsize", state: dbUsed / STORAGE_FREE.dbBytes >= USAGE_WARN.ratio ? "warn" : "ok", used: dbUsed, limit: STORAGE_FREE.dbBytes },
  ]);
}
