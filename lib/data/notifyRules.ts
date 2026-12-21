/**
 * 알림의 규칙 — 가짜 문(lib/data/fake/notify.ts)과 서버 문(lib/server/doors/notify.ts · lib/server/notify/)이 **같이 써요**
 * (25 문서 7장 1번 "규칙을 두 번 쓰지 않아요" · 백엔드 B13).
 *
 * - 알림 설정의 처음 값 · 읽기 · 고치기 검사(끌 수 없는 종류 · 시각 모양 — D7 G19)
 * - 그 사람에게 오는 종류(역할마다 — 알림 설정 창)
 * - 받는 사람이 그 종류를 받나(끈 종류는 만들지 않아요 — D7 G17)
 * - 방해 금지 시간인가(홈의 시간대로 — D8 4-4 · 실험 26)
 * - 기기 알림 글(D8 4-5 · 15장 ④: **어디 · 무슨 일만** — 제목 · 닉네임 · 내용 0 · D7 S10)
 * - 알림을 누르면 가는 주소(알림 창 · 기기 알림이 같이)
 */

import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import { NOTIFY_KINDS, NOTIFY_KINDS_OPTIONAL, type NotifyKind, type NotifyKindOptional } from "@/lib/config/keys";
import { DND_0, HOME_TZ } from "@/lib/config/limits";
import { ROUTES } from "@/lib/routes";
import { PUSH_TEXT } from "@/lib/text/notify";
import type { NotifyPrefsRow, NotifyTarget } from "./types";

export type Dnd = { on: boolean; from: string; to: string };
export type Prefs = { kinds: Partial<Record<NotifyKindOptional, boolean>>; site: boolean; dnd: Dnd };

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** 저장된 줄(없을 수도 · 모양이 틀릴 수도) → 알림 설정(없으면 처음 값: 종류 모두 켬 · 사이트 안 켬 · 방해 금지 DND_0) */
export function readPrefs(row: { kinds?: unknown; site?: unknown; dnd?: unknown } | null | undefined): Prefs {
  const kinds: Partial<Record<NotifyKindOptional, boolean>> = {};
  const raw = row?.kinds && typeof row.kinds === "object" && !Array.isArray(row.kinds) ? (row.kinds as Record<string, unknown>) : {};
  for (const k of NOTIFY_KINDS_OPTIONAL) if (typeof raw[k] === "boolean") kinds[k] = raw[k] as boolean;
  const d = row?.dnd && typeof row.dnd === "object" && !Array.isArray(row.dnd) ? (row.dnd as Record<string, unknown>) : null;
  const dnd: Dnd = {
    on: typeof d?.on === "boolean" ? d.on : DND_0.on,
    from: typeof d?.from === "string" && TIME.test(d.from) ? d.from : DND_0.from,
    to: typeof d?.to === "string" && TIME.test(d.to) ? d.to : DND_0.to,
  };
  return { kinds, site: row?.site !== false, dnd };
}

export const isNotifyKind = (k: unknown): k is NotifyKind => typeof k === "string" && (NOTIFY_KINDS as readonly string[]).includes(k);
const isOptional = (k: string): k is NotifyKindOptional => (NOTIFY_KINDS_OPTIONAL as readonly string[]).includes(k);

/** 그 종류를 받나 — 늘 오는 종류는 늘 · 끌 수 있는 종류는 설정대로(처음 값 켬) */
export function wantsKind(p: Prefs, kind: NotifyKind): boolean {
  return isOptional(kind) ? p.kinds[kind] !== false : true;
}

/**
 * 알림 설정 고치기 — 보낸 칸만(종류 켬 / 끔 · 사이트 안 · 방해 금지). 틀린 칸이 하나라도 있으면 아무것도 안 바꿔요.
 * 끌 수 없는 종류(공동 작성자의 백업 · 코드 · 저장 공간 · 백업할 때) · 모르는 종류 · "25:00" 같은 시각 = 값이 틀림(D7 G19).
 */
export function checkPrefsPatch(cur: Prefs, patch: unknown): { ok: true; next: Prefs } | { ok: false; fields: string[] } {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) return { ok: false, fields: ["patch"] };
  const o = patch as Record<string, unknown>;
  const next: Prefs = { kinds: { ...cur.kinds }, site: cur.site, dnd: { ...cur.dnd } };
  if (o.kinds !== undefined) {
    if (!o.kinds || typeof o.kinds !== "object" || Array.isArray(o.kinds)) return { ok: false, fields: ["kinds"] };
    for (const [k, val] of Object.entries(o.kinds as Record<string, unknown>)) {
      if (!isOptional(k) || typeof val !== "boolean") return { ok: false, fields: ["kinds"] };
      next.kinds[k] = val;
    }
  }
  if (o.site !== undefined) {
    if (typeof o.site !== "boolean") return { ok: false, fields: ["site"] };
    next.site = o.site;
  }
  if (o.dnd !== undefined) {
    const x = o.dnd as Record<string, unknown> | null;
    if (!x || typeof x !== "object" || Array.isArray(x)) return { ok: false, fields: ["dnd"] };
    if (x.on !== undefined) {
      if (typeof x.on !== "boolean") return { ok: false, fields: ["dnd"] };
      next.dnd.on = x.on;
    }
    for (const k of ["from", "to"] as const) {
      if (x[k] === undefined) continue;
      if (typeof x[k] !== "string" || !TIME.test(x[k] as string)) return { ok: false, fields: [`dnd_${k}`] };
      next.dnd[k] = x[k] as string;
    }
  }
  return { ok: true, next };
}

/** 알림 설정 창에 보일 종류(이 사람에게 오는 것만 — 역할 · 맡기기마다) · 늘 오는 종류 · 백업할 때 스위치를 볼 수 있나 */
export function prefsKindsFor(v: Viewer): { kinds: NotifyKindOptional[]; always: NotifyKind[]; backupDue: boolean } {
  const memberish = v.role === "member" || v.role === "co" || v.role === "owner";
  const kinds: NotifyKindOptional[] = ["memo", "comment", ...(memberish ? (["calendar"] as const) : []), ...(isOk(can(v, "join.approve", {})) ? (["join"] as const) : [])];
  const always: NotifyKind[] = isOk(can(v, "notify.owner_ops")) ? ["co_backup", "co_reset", "storage", "usage_check"] : [];
  return { kinds, always, backupDue: isOk(can(v, "backup.create")) };
}

/** 알림을 받을 수 있는 사람인가(손님 · 승인 대기 · 거절됨은 종 모양이 없어요 — notify.own) */
export const canReceive = (v: Viewer): boolean => v.id !== null && isOk(can(v, "notify.own"));

/* ── 방해 금지(D8 4-4 · 실험 26) ──────────────────────────── */

/** 그 시각의 홈 시간대 "HH:MM"(홈의 시간대 — HOME_TZ의 처음 값 · D10-B11 175와 같은 기준) */
export function clockIn(now: Date, tz: string = HOME_TZ.default): string {
  try {
    const f = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    return f.format(now);
  } catch {
    return now.toISOString().slice(11, 16);
  }
}

/**
 * 지금이 방해 금지 시간인가 — 시작 ≤ 지금 < 끝(끝이 시작보다 이르면 자정을 넘는 시간 · 같으면 하루 내내).
 * 꺼져 있으면 늘 아니요.
 */
export function inDnd(d: Dnd, now: Date, tz?: string): boolean {
  if (!d.on) return false;
  const t = clockIn(now, tz);
  if (d.from === d.to) return true;
  return d.from < d.to ? t >= d.from && t < d.to : t >= d.from || t < d.to;
}

/* ── 기기 알림 글(D8 4-5 · 15장 ④ — 어디 · 무슨 일만) ─────── */

export type PushMessage = { title: string; body: string; url: string; tag: string };

/**
 * 기기 알림에 실을 글. title = 홈 이름 · body = 무슨 일(종류와 개수만 — 글 제목 · 닉네임 · 내용 0) ·
 * held = 방해 금지 동안 세어 둔 수(있으면 "그동안 N개"를 앞에) · url = 누르면 갈 곳(알림 창과 같은 곳).
 */
export function pushMessage(home: string, n: { kind: NotifyKind; count: number; pct?: number | null; to: NotifyTarget | null; group: string; /** 세계의 대화방 알림이면 세계 이름 — 대화 내용 · 방 이름 · 캐릭터 이름은 안 실어요 */ world?: string | null }, held = 0): PushMessage {
  const what = PUSH_TEXT.body(n.kind, n.count, n.pct ?? null);
  const body = n.world ? `${n.world} · ${what}` : what;
  return { title: home, body: held > 0 ? `${PUSH_TEXT.held(held)} · ${body}` : body, url: targetUrl(n.to), tag: n.group.slice(0, 120) };
}

/** 알림을 누르면 가는 주소(알림 창 · 기기 알림이 같이) — 갈 곳이 없으면 홈 */
export function targetUrl(to: NotifyTarget | null): string {
  if (!to) return ROUTES.home;
  if (to.t === "post") {
    if (to.entry) return ROUTES.entry(to.board, to.post, to.entry);
    return to.comments ? `${ROUTES.post(to.board, to.post)}#comments` : ROUTES.post(to.board, to.post);
  }
  if (to.t === "day") return ROUTES.homeDay(to.date);
  if (to.t === "world") return ROUTES.world(to.board, to.world);
  if (to.t === "room") return ROUTES.worldPlay(to.board, to.world, to.room);
  return `${ROUTES.admin(to.section)}?tab=${encodeURIComponent(to.tab)}`;
}

/** 저장된 알림 설정 줄 모양(가짜 자료) ↔ 규칙의 모양 */
export const prefsRow = (memberId: string, p: Prefs): NotifyPrefsRow => ({ member_id: memberId, kinds: { ...p.kinds }, site: p.site, dnd: { ...p.dnd } });
