import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { PEOPLE, BOARDS } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, mutate, setSession } from "@/lib/data/fake/store";
import { canonical, pickData } from "@/lib/data/fake/backup";
import { readNoticeFile } from "@/lib/data/noticeFile";
import { DELEGATE_KEYS, ENGINE_VERSION, type DelegateKey } from "@/lib/config/keys";
import type { BackupMade, Result } from "@/lib/data/types";
import { buildBackupFile, openBackupFile, backupNameOk, backupFileName } from "@/lib/pack/backupFile";
import { trashGroup } from "@/features/admin/trash/TrashTab";

/**
 * F21 ② — 제어판 › 휴지통 · 백업 · 버전 · 공지(시안 12-7 · D2 4-6 · D5 8장 · 9장 · D8 5장 · 7-2 · 7-3 · X1-02 · X1-03 · X1-09 · X1-10 · X1-11).
 * 누가 무엇을:
 * - 휴지통 비우기 = 주인 · "모든 사람의 휴지통" + "백업 · 휴지통 비우기"(보이는 것만 · 공동 작성자에게 게시판 줄은 남음)
 * - 백업 만들기 · 가져오기 · 되돌리기 = 주인 · "백업 · 휴지통 비우기"
 * - 버전 · 공지 · 연결 점검 = 주인 · 공동 작성자 / 홈 첫 화면의 보안 공지 띠 = 주인만
 */

type Who = "guest" | keyof typeof PEOPLE;
const NOT_STAFF: Who[] = ["guest", "pending", "world", "member1"];
function as(who: Who) {
  setSession({ id: who === "guest" ? null : PEOPLE[who], keepLogin: false });
  clearPasses();
}
const ok = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(`실패: ${JSON.stringify(r)}`);
  return r.data;
};
function delegates(patch: Partial<Record<DelegateKey, boolean>>) {
  mutate((d) => {
    d.home_private.delegates = { ...(Object.fromEntries(DELEGATE_KEYS.map((k) => [k, true])) as Record<DelegateKey, boolean>), ...patch };
  });
}
const livePost = (board: string = BOARDS.diary) => getDb().posts.find((p) => p.board_id === board && p.deleted_at === null && p.vis === "all")!;

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

describe("누가 문을 여나(D7 J · K · S · 정답지)", () => {
  it("손님 · 승인 대기 · 세계 전용 멤버 · 멤버는 백업 · 비우기 · 버전 · 공지 · 점검 모두 거절 · 띠는 빈 목록", async () => {
    for (const w of NOT_STAFF) {
      as(w);
      for (const r of [
        await door.backup_status(),
        await door.backup_remind_set(false),
        await door.backup_make({}),
        await door.backup_preview({}),
        await door.backup_import({ mode: "merge" }),
        await door.backup_restore_preview("x"),
        await door.backup_restore({ id: "x" }),
        await door.trash_empty(),
        await door.version_info(),
        await door.notice_list(),
        await door.notice_read("all"),
        await door.health_check(),
      ]) {
        expect(r.ok, w).toBe(false);
      }
      expect(ok(await door.notice_band()), w).toEqual([]);
    }
  });

  it("공동 작성자: 백업을 안 맡으면 백업 문 거절 · 휴지통 비우기는 두 스위치를 다 맡아야 · 띠는 늘 빈 목록", async () => {
    as("co");
    delegates({ backup: false });
    expect((await door.backup_status()).ok).toBe(false);
    expect((await door.backup_make({})).ok).toBe(false);
    expect((await door.backup_import({ mode: "merge" })).ok).toBe(false);
    expect((await door.trash_empty()).ok).toBe(false);
    delegates({ trash: false });
    expect((await door.trash_empty()).ok).toBe(false);
    delegates({});
    expect((await door.backup_status()).ok).toBe(true);
    expect((await door.trash_empty()).ok).toBe(true);
    expect((await door.version_info()).ok).toBe(true);
    expect(ok(await door.notice_band())).toEqual([]);
  });
});

describe("휴지통 줄 · 비우기(X1-11)", () => {
  it("줄에 종류 · 게시판 이름(볼 수 있을 때만) · 게시판 줄은 글 수", async () => {
    as("owner");
    const p = livePost();
    ok(await door.post_trash([p.id]));
    const list = ok(await door.trash_list());
    const row = list.find((t) => t.id === p.id)!;
    expect(row.post_kind).toBe("posting");
    expect(row.board_name).toBeTruthy();
    expect(trashGroup(row)).toBe("post");
    const board = list.find((t) => t.kind === "board");
    if (board) {
      expect(board.board_name).toBeNull();
      expect(typeof board.post_count).toBe("number");
      expect(trashGroup(board)).toBe("board");
    }
  });

  it("공동 작성자가 비우면 보이는 것만 지우고 게시판 줄은 남아요 · 남의 비공개 글은 안 건드려요", async () => {
    as("owner");
    const priv = getDb().posts.find((p) => p.author_id === PEOPLE.owner && p.vis === "private" && p.deleted_at === null)!;
    ok(await door.post_trash([priv.id]));
    as("co");
    const p = getDb().posts.find((x) => x.author_id === PEOPLE.co && x.deleted_at === null)!;
    ok(await door.post_trash([p.id]));
    const before = ok(await door.trash_list());
    expect(before.some((t) => t.id === priv.id)).toBe(false);
    const hadBoard = before.some((t) => t.kind === "board");
    const r = ok(await door.trash_empty());
    expect(r.kept_boards).toBe(hadBoard ? before.filter((t) => t.kind === "board").length : 0);
    const after = ok(await door.trash_list());
    expect(after.every((t) => t.kind === "board")).toBe(true);
    as("owner");
    expect(ok(await door.trash_list()).some((t) => t.id === priv.id)).toBe(true);
    ok(await door.trash_empty());
    expect(ok(await door.trash_list())).toEqual([]);
  });
});

describe("백업 파일 만들기(D5 8-2 · X1-03)", () => {
  it("휴지통 · 사람 쪽 · 문 여닫는 칸 · 본인만 읽는 표는 안 들어가요 · 비공개 글은 들어가요", async () => {
    as("owner");
    const gone = livePost();
    ok(await door.post_trash([gone.id]));
    const made = ok(await door.backup_make({}));
    const keys = Object.keys(made.data);
    for (const k of ["members", "member_secrets", "invite_codes", "reset_codes", "drafts", "log_styles", "book_presets", "backup_log", "auto_backups", "notice_reads", "layout_history", "home_private"]) expect(keys, k).not.toContain(k);
    const home = made.data.home as Record<string, unknown>;
    for (const k of ["join_mode", "join_q", "age_on", "age_text", "guest_calendar", "guest_dday"]) expect(home[k], k).toBeUndefined();
    const posts = made.data.posts as { id: string; vis: string; deleted_at: unknown }[];
    expect(posts.some((p) => p.id === gone.id)).toBe(false);
    expect(posts.every((p) => p.deleted_at === null)).toBe(true);
    expect(posts.some((p) => p.vis === "private")).toBe(true);
    const authors = made.data.authors as Record<string, unknown>[];
    expect(authors.every((a) => Object.keys(a).sort().join() === "id,login_id,nickname")).toBe(true);
    expect(made.manifest.seal).toMatch(/^[0-9a-f]{64}$/);
    expect(made.manifest.counts.posts).toBe(posts.length);
    expect(JSON.stringify(made)).not.toContain(getDb().home_private.backup_key!);
    expect(getDb().backup_log.at(-1)?.what).toBe("make");
  });

  it("zip으로 묶고 다시 열면 같은 자료 · 이름 허용 목록 밖은 안 읽어요", async () => {
    as("owner");
    const made = ok(await door.backup_make({}));
    const blob = buildBackupFile(made, new Date("2026-12-07T03:00:00Z"));
    const opened = await openBackupFile(blob);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(canonical(opened.data)).toBe(canonical(made.data));
    expect(backupNameOk("../x.json")).toBe(false);
    expect(backupNameOk("data/posts.json")).toBe(true);
    expect(backupNameOk("files/../a.png")).toBe(false);
    expect(backupFileName("Sample Home!", new Date("2026-12-07T03:00:00Z"))).toBe("samplehome-백업-2026.12.07.zip");
  });
});

describe("가져오기(D5 8-3 · 8-6 · 9장 · X1-03 · X1-10)", () => {
  async function made(): Promise<BackupMade> {
    as("owner");
    return ok(await door.backup_make({}));
  }

  it("같은 홈의 파일 = 도장이 맞음 · 고치면 다른 홈처럼", async () => {
    const m = await made();
    const pv = ok(await door.backup_preview({ manifest: m.manifest, data: m.data }));
    expect(pv.same_home).toBe(true);
    const tampered = structuredClone(m.data);
    (tampered.posts as { title: string }[])[0]!.title = "고친 제목";
    expect(ok(await door.backup_preview({ manifest: m.manifest, data: tampered })).same_home).toBe(false);
  });

  it("바꾸기: 지운 글이 돌아오고 휴지통은 사라지고 · 사람 쪽 · 맡기기 · 가입 방식은 그대로 · 직전 자동 백업", async () => {
    const m = await made();
    const p = livePost();
    ok(await door.post_trash([p.id]));
    mutate((d) => {
      d.home_public.join_mode = "closed";
    });
    const pv = ok(await door.backup_preview({ manifest: m.manifest, data: m.data }));
    expect(pv.trash_gone).toBeGreaterThan(0);
    const membersBefore = JSON.stringify(getDb().members);
    const delBefore = JSON.stringify(getDb().home_private.delegates);
    expect((await door.backup_import({ manifest: m.manifest, data: m.data, mode: "replace", confirm: "틀린 이름" })).ok).toBe(false);
    ok(await door.backup_import({ manifest: m.manifest, data: m.data, mode: "replace", confirm: getDb().home_public.name }));
    const d = getDb();
    expect(d.posts.find((x) => x.id === p.id)?.deleted_at).toBeNull();
    expect(d.posts.some((x) => x.deleted_at !== null)).toBe(false);
    expect(JSON.stringify(d.members)).toBe(membersBefore);
    expect(JSON.stringify(d.home_private.delegates)).toBe(delBefore);
    expect(d.home_public.join_mode).toBe("closed");
    expect(d.auto_backups.some((a) => a.kind === "before_import")).toBe(true);
    expect(d.backup_log.at(-1)?.what).toBe("import_replace");
  });

  it("더하기: 없는 것만 더함 · 있는 글은 그대로 · 넓어진 게시판의 글은 좁혀서", async () => {
    const m = await made();
    const p = livePost();
    ok(await door.trash_purge([(ok(await door.post_trash([p.id])), p.id)]));
    // 파일 때보다 넓어진 게시판(파일: 멤버부터 → 지금: 누구나)
    const fileBoards = m.data.boards as { id: string; view: string }[];
    fileBoards.find((b) => b.id === p.board_id)!.view = "member";
    const other = livePost(p.board_id === BOARDS.diary ? BOARDS.hidden : BOARDS.diary);
    mutate((d) => {
      d.posts.find((x) => x.id === other.id)!.title = "지금 고친 제목";
    });
    const r = ok(await door.backup_import({ manifest: m.manifest, data: m.data, mode: "merge", confirm: getDb().home_public.name }));
    const back = getDb().posts.find((x) => x.id === p.id)!;
    expect(back).toBeTruthy();
    expect(back.vis).toBe("member");
    expect(r.narrowed).toBeGreaterThan(0);
    expect(getDb().posts.find((x) => x.id === other.id)!.title).toBe("지금 고친 제목");
  });

  it("다른 홈의 파일: 주인이 가져오면 같은 아이디로 승인된 사람에게만 · 공동 작성자면 아무에게도", async () => {
    const m = await made();
    mutate((d) => {
      d.home_private.home_id = "another-home";
    });
    const pv = ok(await door.backup_preview({ manifest: m.manifest, data: m.data }));
    expect(pv.same_home).toBe(false);
    expect(pv.authors_kept).toBe(true);
    expect(pv.link_people.length).toBeGreaterThan(0);
    as("co");
    const pv2 = ok(await door.backup_preview({ manifest: m.manifest, data: m.data }));
    expect(pv2.authors_kept).toBe(false);
    expect(pv2.link_people).toEqual([]);
    ok(await door.backup_import({ manifest: m.manifest, data: m.data, mode: "replace", confirm: getDb().home_public.name }));
    expect(getDb().posts.every((p) => p.author_id === null)).toBe(true);
  });

  it("못 믿는 줄은 건너뛰고 세요 · 사람 쪽 표는 안 읽어요 · 바깥 링크는 https만", () => {
    const p = pickData({
      posts: [{ id: "x", board_id: "b", kind: "posting", vis: "everyone", title: "t", data: {}, tags: [], created_at: "2026" }],
      boards: [{ id: "l", t: "link", kind: null, name: "나쁜 링크", url: "javascript:alert(1)" }],
      members: [{ id: "u", role: "owner" }],
      home: { name: "새 이름", join_mode: "open", guest_dday: true },
    })!;
    expect(p.rows.posts).toEqual([]);
    expect(p.rows.boards).toEqual([]);
    expect(p.skipped).toBe(3);
    expect(p.home).toEqual({ name: "새 이름" });
  });

  it("직전 백업으로 되돌리기(같은 길 · 두 줄 요약 · 홈 이름)", async () => {
    as("owner");
    const st = ok(await door.backup_status());
    const weekly = st.auto.find((a) => a.kind === "weekly")!;
    expect(weekly).toBeTruthy();
    const p = livePost();
    ok(await door.post_trash([p.id]));
    const pv = ok(await door.backup_restore_preview(weekly.id));
    expect(pv.trash_gone).toBeGreaterThan(0);
    ok(await door.backup_restore({ id: weekly.id, confirm: getDb().home_public.name }));
    expect(getDb().posts.find((x) => x.id === p.id)?.deleted_at).toBeNull();
    expect(getDb().backup_log.at(-1)?.what).toBe("restore");
  });

  it("백업 알림 스위치는 [저장]으로", async () => {
    as("owner");
    ok(await door.backup_remind_set(false));
    expect(ok(await door.backup_status()).remind).toBe(false);
    expect((await door.backup_remind_set("x")).ok).toBe(false);
  });
});

describe("버전 · 공지 · 연결 점검(D8 7-2 · 7-3)", () => {
  it("새 버전은 더 높을 때만 · 공지는 글자로만 다듬고 · 띠는 주인의 안 읽은 보안 공지 · 읽으면 사라짐", async () => {
    as("owner");
    const v = ok(await door.version_info());
    expect(v.engine).toBe(ENGINE_VERSION);
    expect(v.latest).toBe("0.1.1");
    const band = ok(await door.notice_band());
    expect(band.length).toBe(1);
    ok(await door.notice_read([band[0]!.id]));
    expect(ok(await door.notice_band())).toEqual([]);
    expect(ok(await door.notice_list()).filter((n) => !n.read).length).toBe(2);
    ok(await door.notice_read("all"));
    expect(ok(await door.notice_list()).every((n) => n.read)).toBe(true);
    expect((await door.notice_read(["없는 공지"])).ok).toBe(false);
    const f = readNoticeFile({ latest: "x", items: [{ id: "a", tag: "evil", title: "t".repeat(200), body: "<script>x</script>", date: "2026-01-01", extra: 1 }] });
    expect(f.latest).toBeNull();
    expect(f.items[0]!.tag).toBe("info");
    expect([...f.items[0]!.title].length).toBe(60);
    expect(Object.keys(f.items[0]!).sort().join()).toBe("body,date,id,tag,title");
  });

  it("공동 작성자의 읽음은 따로 · 연결 점검 여덟 줄", async () => {
    as("owner");
    ok(await door.notice_read("all"));
    as("co");
    expect(ok(await door.notice_list()).some((n) => !n.read)).toBe(true);
    const rows = ok(await door.health_check());
    expect(rows.map((r) => r.key)).toEqual(["db", "r2", "backup", "rls", "daily", "auto", "usage", "dbsize"]);
    expect(rows.find((r) => r.key === "usage")!.limit).toBeGreaterThan(0);
  });
});
