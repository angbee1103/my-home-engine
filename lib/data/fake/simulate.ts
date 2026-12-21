/**
 * 가짜 문의 고장 흉내(F6 확인용) — "서버에 못 닿음"(D8 7-4 첫 줄)과 "저장하지 못했어요"(셋째 줄)를 미리보기에서 눌러 보려고 있어요.
 *
 * - 값은 그 탭의 sessionStorage에만 있어요(탭을 닫으면 사라져요). 확인용 화면 /dev/doors에서만 켜고 꺼요.
 * - 켜져 있으면 문이 답 대신 **오류를 던져요**(진짜 서버에 못 닿았을 때와 같은 모양). 화면은 그 오류를 받아 안내를 그려요.
 * - 진짜 자료 빌드에는 이 파일이 안 들어가요(가짜 문 전체가 빠져요 — lib/data/index.ts).
 */

import { LOCAL_KEYS } from "@/lib/config/keys";
import { readRaw, writeRaw } from "./store";

export type Sim = { down: boolean; saveFail: boolean };

/** "저장"에 드는 문 — 저장 실패 흉내는 이것들만 막아요(읽기 · 로그인은 그대로) */
const SAVE_DOORS = new Set([
  "post_create",
  "post_update",
  "card_create",
  "card_update",
  "comment_create",
  "session_create",
  "session_update",
  "log_import_begin",
  "log_import_part",
  "log_import_finish",
  "board_look",
  "board_update",
  "board_order",
  "board_create",
  "link_create",
  "theme_import",
  "comment_update",
  "draft_save",
  "theme_update",
  "theme_set_main",
  "home_update",
  "upload_begin",
  "put_file",
  "upload_finish",
]);

export function getSim(): Sim {
  try {
    const s = JSON.parse(readRaw("session", LOCAL_KEYS.fakeSim.name) ?? "{}") as Partial<Sim>;
    return { down: s.down === true, saveFail: s.saveFail === true };
  } catch {
    return { down: false, saveFail: false };
  }
}

export function setSim(next: Sim): void {
  writeRaw("session", LOCAL_KEYS.fakeSim.name, next.down || next.saveFail ? JSON.stringify(next) : null);
}

/** 문을 부르기 직전에(lib/data/index.ts) — 흉내가 켜져 있으면 오류를 던져요 */
export function simGuard(name: string): void {
  const s = getSim();
  if (s.down) throw new Error("door unreachable (simulated)");
  if (s.saveFail && SAVE_DOORS.has(name)) throw new Error("save failed (simulated)");
}
