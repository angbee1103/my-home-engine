/**
 * 가짜 문 — 리플레이북 설정 묶음(F15 · D3 5-4 "책 설정 묶음" · D4 4-7 "설정 묶음은 만든 사람 것").
 *
 * 누가: **본인만**(쓰던 글과 같은 규칙 — can "draft.own"): 승인된 멤버 · 공동 작성자 · 주인이 자기 묶음만 읽고 써요.
 * 주인 · 공동 작성자도 남의 묶음은 못 보고 못 지워요(번호를 알아도 "없음"). 손님 · 승인 대기 · 세계 전용 멤버는 거절.
 * 묶음에는 판형 · 여백 · 글 · 색 · 표지 모양만 — 표지 사진 · 표지 글은 형에 아예 없어요(checkSettings가 모르는 칸을 거절).
 * 같은 이름으로 저장하면 그 묶음을 덮어써요(시안 9-7). 한 사람 `BOOK_PRESETS.max`개까지.
 */

import { can, isOk } from "@/lib/auth/can";
import { checkSettings, readSettings } from "@/lib/book/settings";
import { BOOK_PRESETS } from "@/lib/config/limits";
import { cleanName } from "@/lib/text/names";
import type { BookPreset, Fail, FakeDb, Result } from "../types";
import { FORBIDDEN, NOT_FOUND } from "./read";
import { getDb, mutate } from "./store";
import { currentViewer } from "./targets";

const done = <T>(data: T): Result<T> => ({ ok: true, data });
const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", fields });

function newId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return `bp-${crypto.randomUUID()}`;
  } catch {
    /* 예비 길로 */
  }
  return `bp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** 이 사람이 설정 묶음을 쓸 수 있나(본인 것만) */
function owner(d: FakeDb): string | null {
  const v = currentViewer(d);
  if (v.id === null || !isOk(can(v, "draft.own", { owner_id: v.id }))) return null;
  return v.id;
}

const out = (r: FakeDb["book_presets"][number]): BookPreset => ({ id: r.id, name: r.name, settings: readSettings(r.settings), updated_at: r.updated_at });

export async function book_presets_mine(): Promise<Result<BookPreset[]>> {
  const d = getDb();
  const me = owner(d);
  if (!me) return FORBIDDEN;
  return done(
    d.book_presets
      .filter((r) => r.owner_id === me)
      .sort((a, b) => a.updated_at.localeCompare(b.updated_at))
      .map(out),
  );
}

export async function book_preset_save(input: { name: unknown; settings: unknown }): Promise<Result<BookPreset>> {
  const d = getDb();
  const me = owner(d);
  if (!me) return FORBIDDEN;
  const name = typeof input?.name === "string" ? cleanName(input.name) : "";
  if (!name || [...name].length > BOOK_PRESETS.name) return invalid("name");
  const st = checkSettings(input?.settings);
  if (!st.ok) return invalid("settings");
  const mine = d.book_presets.filter((r) => r.owner_id === me);
  const same = mine.find((r) => r.name === name);
  if (!same && mine.length >= BOOK_PRESETS.max) return { ok: false, error: "blocked", reason: "full" };
  const now = new Date().toISOString();
  const row = { id: same?.id ?? newId(), owner_id: me, name, settings: st.value, updated_at: now };
  mutate((db) => {
    db.book_presets = [...db.book_presets.filter((r) => r.id !== row.id), row];
  });
  return done(out(row));
}

/** 지우기(D4 3-1 나 — 화면이 알림이 사라질 때 불러요) · 남의 것 · 없는 것은 같은 "없음" */
export async function book_preset_delete(id: unknown): Promise<Result<{ done: true }>> {
  const d = getDb();
  const me = owner(d);
  if (!me) return FORBIDDEN;
  const row = typeof id === "string" ? d.book_presets.find((r) => r.id === id && r.owner_id === me) : undefined;
  if (!row) return NOT_FOUND;
  mutate((db) => {
    db.book_presets = db.book_presets.filter((r) => r.id !== row.id);
  });
  return done({ done: true });
}
