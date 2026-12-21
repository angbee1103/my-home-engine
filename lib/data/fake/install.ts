/**
 * 가짜 문 — 설치(D8 7-1 · X1-08 · F6).
 *
 * - `install_state`는 누구나 물어요. 답은 ready / setup / broken 한 칸뿐이에요(홈 내용 0).
 * - 설치 화면(세 걸음: 설치 비밀 값 → 연결 점검 → 주인 계정)은 **주인이 0명이고 설치를 마친 적도 없을 때만** 열려요.
 *   한 번 마치면 영영 닫혀요(그 뒤 주인 줄이 없어져도 다시 안 열리고 broken — 〈주인 계정에 문제가 있어요〉).
 * - 설치 비밀 값은 서버 설정에 있는 값이에요(가짜는 seed.ts의 FAKE_SETUP_SECRET). SETUP_SECRET_MIN보다 짧으면 못 가요.
 *   틀리면 SETUP_LOCK(먼저 세고 나서 확인 — X1-18). 연결 점검은 비밀 값을 맞힌 사람에게만 보여요.
 * - 비밀 값은 어떤 답에도 실리지 않아요.
 */

import { SETUP_LOCK, SETUP_SECRET_MIN } from "@/lib/config/limits";
import type { FakeDb, InstallState, Result, SetupCheck } from "../types";
import { checkAccountPassword, checkHomeName, checkLoginId, checkNickname } from "../validate";
import { NOT_FOUND } from "./read";
import { FAKE_SETUP_SECRET } from "./seed";
import { clearCount, clearPasses, countHits, getDb, mutate, setSession } from "./store";
import { noteAudit } from "./audit";

const ok = <T>(data: T): Result<T> => ({ ok: true, data: structuredClone(data) });

/** 서버 설정의 설치 비밀 값 — 가짜는 늘 같은 값(시험이 바꿔 볼 수 있게 함수로) */
let configuredSecret: string | null = FAKE_SETUP_SECRET;
export function _setSetupSecretForTests(v: string | null): void {
  configuredSecret = v;
}

export function installStateOf(d: FakeDb): InstallState["state"] {
  const owners = d.members.filter((m) => m.role === "owner").length;
  if (owners > 0) return "ready";
  return d.home_private.installed_at ? "broken" : "setup";
}

export async function install_state(): Promise<Result<InstallState>> {
  return ok({ state: installStateOf(getDb()) });
}

/** 비밀 값 확인 — 설치 화면이 아니면 없는 길과 같은 답 */
function checkSecret(raw: unknown): Result<true> {
  if (installStateOf(getDb()) !== "setup") return NOT_FOUND;
  if (!configuredSecret) return { ok: false, error: "blocked", reason: "no_secret" };
  if (configuredSecret.length < SETUP_SECRET_MIN) return { ok: false, error: "blocked", reason: "short_secret" };
  const key = "setup:here"; // 서버에서는 접속한 곳의 해시
  const n = countHits(key, SETUP_LOCK.minutes * 60_000, true);
  if (n > SETUP_LOCK.tries) return { ok: false, error: "blocked", reason: "locked", left: 0 };
  if (typeof raw !== "string" || raw !== configuredSecret) {
    const left = Math.max(0, SETUP_LOCK.tries - n);
    return { ok: false, error: "blocked", reason: left <= 0 ? "locked" : "wrong", left };
  }
  clearCount(key);
  return { ok: true, data: true };
}

/** 연결 점검 줄(D8 7-2 가운데 설치 때 보는 것) — 가짜 자료라 "가짜" 안내만 */
function fakeChecks(): SetupCheck[] {
  const note = "가짜 자료예요 — 진짜 점검은 백엔드에서 해요";
  return [
    { key: "db", ok: true, note },
    { key: "storage", ok: true, note },
    { key: "rls", ok: true, note },
    { key: "usage", ok: true, note },
  ];
}

/** ① 설치 비밀 값 → ② 연결 점검 줄 */
export async function setup_unlock(input: { secret: unknown }): Promise<Result<{ checks: SetupCheck[] }>> {
  const s = checkSecret(input.secret);
  if (!s.ok) return s;
  return ok({ checks: fakeChecks() });
}

export type SetupInput = { secret: unknown; nickname: unknown; login_id: unknown; password: unknown; password2?: unknown; home_name: unknown };

/** ③ 주인 계정 + 홈 이름 — 만들면 주인으로 로그인돼요. 둘이 동시에 눌러도 한 명만(설치 상태를 한 번 더 봄) */
export async function setup_create(input: SetupInput): Promise<Result<{ done: true }>> {
  const fields: string[] = [];
  const nick = checkNickname(input.nickname);
  const id = checkLoginId(input.login_id);
  const pw = checkAccountPassword(input.password);
  const home = checkHomeName(input.home_name);
  if (!nick.ok) fields.push("nickname");
  if (!id.ok) fields.push("login_id");
  if (!pw.ok) fields.push("password");
  if (input.password2 !== undefined && input.password2 !== input.password) fields.push("password2");
  if (!home.ok) fields.push("home_name");
  if (fields.length || !nick.ok || !id.ok || !pw.ok || !home.ok) return { ok: false, error: "invalid", fields };
  const s = checkSecret(input.secret);
  if (!s.ok) return s;

  const ownerId = `u-owner-${Date.now().toString(36)}`;
  const made = mutate((db) => {
    if (installStateOf(db) !== "setup") return false; // 먼저 누른 쪽만
    // 같은 아이디 · 닉네임의 남은 줄(지금은 승인 대기 · 거절된 줄만 있을 수 있어요)은 비켜 줘요
    const gone = new Set(db.members.filter((m) => m.login_id === id.value).map((m) => m.id));
    db.members = db.members.filter((m) => !gone.has(m.id));
    db.member_secrets = db.member_secrets.filter((x) => !gone.has(x.member_id));
    const now = new Date().toISOString();
    db.members.push({ id: ownerId, login_id: id.value, nickname: nick.value, role: "owner", applied_at: now, approved_at: now });
    db.member_secrets.push({ member_id: ownerId, pw: pw.value });
    db.home_private.installed_at = now;
    db.home_public.name = home.value;
    noteAudit(db, ownerId, "owner.setup", { kind: "home", label: home.value });
    return true;
  });
  if (!made) return NOT_FOUND;
  setSession({ id: ownerId, keepLogin: false });
  clearPasses();
  return ok({ done: true as const });
}
