/**
 * 브라우저 쪽 문이 서버 문을 부르는 길 하나(백엔드 B0).
 *
 * - `POST /api/door/<문 이름>` · 몸은 `{ args: [...] }` · 답은 가짜 문과 같은 `Result`.
 * - 200이 아니면 오류를 던져요(가짜 문의 "서버에 못 닿음"과 같은 모양 — 화면은 〈지금은 홈을 불러올 수 없어요〉 ·
 *   〈저장하지 못했어요〉를 그려요 · D8 7-4).
 * - 응답은 어디에도 저장하지 않아요(`cache: "no-store"` — 서버도 같은 머리말을 붙여요 · X1-05).
 * - 읽기 문은 잠깐(DOOR_BATCH.waitMs) 모아 `POST /api/door/_batch` 한 번으로 보내요(B16 · 서버 호출 수 · Vercel 요청 수를 줄이려고).
 */
import { WORLD_READ_DOORS } from "@/lib/world/doors";
import { DOOR_BATCH } from "@/lib/config/limits";

/** 아직 서버에 만들지 않은 문을 불렀을 때 — 시험용 홈에서 "준비 중" 화면을 그리려고 종류를 따로 둬요 */
export class DoorNotReady extends Error {
  constructor() {
    super("server data door is not ready yet (backend stage)");
    this.name = "DoorNotReady";
  }
}
export const isDoorNotReady = (err: unknown): boolean => err instanceof Error && err.name === "DoorNotReady";

export const notReady = async (): Promise<never> => {
  throw new DoorNotReady();
};

/**
 * 한 번에 묶어 보내도 되는 읽기 문(서버의 `mode: "read"` 문과 같은 목록 — tests/db/final.test.ts가 서버 목록과 견줘요).
 * 쓰기 문은 늘 하나씩 보내요(거래 하나 = 문 하나 · 쿠키도 그 문의 것).
 */
export const READ_DOORS: ReadonlySet<string> = new Set([
  "install_state", "my_application", "get_viewer", "get_home", "member_list", "join_pending_list", "join_config_get", "delegate_get", "my_account", "audit_list",
  "list_boards", "get_board", "list_posts", "get_post", "find_posts", "board_admin_list", "file_url", "file_original", "file_urls", "list_album_photos",
  "trash_list", "list_comments", "draft_get", "list_memo_entries", "find_cards", "get_log", "get_log_parts", "log_speakers_known", "log_style_mine",
  "book_presets_mine", "list_themes", "list_widgets", "layout_history_list", "list_other_widgets", "color_sets_list", "dday_list", "calendar_list",
  "calendar_month", "calendar_sticker_days", "sticker_list", "placed_sticker_list", "notify_list", "notify_count", "notify_prefs_get", "version_info", "notice_list", "notice_band",
  "health_check", "theme_export", "backup_status", "backup_preview", "backup_restore_preview",
  ...WORLD_READ_DOORS,
]);

type Waiting = { name: string; args: unknown[]; ok: (v: unknown) => void; bad: (e: unknown) => void };
let queue: Waiting[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

const failed = (name: string, status: number) => new Error(`door ${name} failed (${status})`);

async function single(name: string, args: unknown[], stay = false): Promise<unknown> {
  const res = await fetch(`/api/door/${encodeURIComponent(name)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ args }),
    credentials: "same-origin",
    cache: "no-store",
    ...(stay ? { keepalive: true } : {}),
  });
  if (res.status !== 200) throw failed(name, res.status);
  return res.json();
}

/**
 * 모인 읽기 문을 보내요 — 하나면 그대로 하나(`/api/door/<이름>`), 둘 이상이면 `/api/door/_batch` 한 번(DOOR_BATCH.max개씩).
 * 답은 문마다 하나씩 따로 부른 것과 같게 풀어요(200이 아니면 그 문만 오류 · 묶음 요청이 실패하면 묶은 문 모두 같은 오류).
 */
async function flush(): Promise<void> {
  timer = null;
  const all = queue;
  queue = [];
  for (let i = 0; i < all.length; i += DOOR_BATCH.max) {
    const part = all.slice(i, i + DOOR_BATCH.max);
    if (part.length === 1) {
      const w = part[0]!;
      single(w.name, w.args).then(w.ok, w.bad);
      continue;
    }
    void (async () => {
      try {
        const res = await fetch("/api/door/_batch", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ args: part.map((w) => [w.name, w.args]) }),
          credentials: "same-origin",
          cache: "no-store",
        });
        if (res.status !== 200) {
          for (const w of part) w.bad(failed(w.name, res.status));
          return;
        }
        const body = (await res.json()) as { r?: { s: number; b: unknown }[] };
        part.forEach((w, k) => {
          const one = body.r?.[k];
          if (!one) w.bad(failed(w.name, 0));
          else if (one.s !== 200) w.bad(failed(w.name, one.s));
          else w.ok(one.b);
        });
      } catch (err) {
        for (const w of part) w.bad(err);
      }
    })();
  }
}

/** stay = 탭을 닫거나 다른 주소로 가는 순간에 보내도 끝까지 가요(그냥 보내면 브라우저가 끊어요) — 몸이 아주 작은 쓰기 문에만 */
export function remote<F extends (...args: never[]) => Promise<unknown>>(name: string, stay = false): F {
  const call = (...args: unknown[]): Promise<unknown> => {
    if (!READ_DOORS.has(name)) return single(name, args, stay);
    // 읽기 문은 DOOR_BATCH.waitMs 동안 모아서 한 번에(화면 하나가 여는 문들 · 홈을 새로 열 때의 화면 틀 문들)
    return new Promise((ok, bad) => {
      queue.push({ name, args, ok, bad });
      if (!timer) timer = setTimeout(() => void flush(), DOOR_BATCH.waitMs);
    });
  };
  return call as unknown as F;
}
