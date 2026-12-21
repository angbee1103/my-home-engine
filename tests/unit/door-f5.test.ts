import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { PEOPLE, THEMES } from "@/lib/data/fake/seed";
import { _resetAllForTests, clearPasses, getDb, mutate, setSession } from "@/lib/data/fake/store";
import type { Result } from "@/lib/data/types";
import { HOME_NAME_MAX } from "@/lib/config/limits";
import { DELEGATE_KEYS } from "@/lib/config/keys";

/**
 * F5 — 테마 · 홈 설정의 문.
 * 누가: 테마 목록 = 누구나 / 대표 테마 · 테마 고치기 = can "theme.manage" / 홈 설정 = can "home.info".
 * 화면에서 버튼을 숨기는 것과 상관없이 문이 한 번 더 막는지 봐요(D7 — "테마 ▾를 멤버가 눌러도 대표 테마가 안 바뀌는지").
 */

type Who = "guest" | keyof typeof PEOPLE;
function as(who: Who) {
  setSession({ id: who === "guest" ? null : PEOPLE[who], keepLogin: false });
  clearPasses();
}
const ok = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(`실패: ${JSON.stringify(r)}`);
  return r.data;
};
const setDelegate = (key: (typeof DELEGATE_KEYS)[number], on: boolean) => mutate((d) => void (d.home_private.delegates[key] = on));

beforeEach(() => {
  _resetAllForTests();
  getDb();
});

describe("테마 목록 — 누구나 읽어요", () => {
  it.each(["guest", "pending", "world", "member1", "co", "owner"] as const)("%s도 세 벌과 대표 테마를 받아요", async (who) => {
    as(who);
    const r = ok(await door.list_themes());
    expect(r.themes.map((t) => t.id)).toEqual([THEMES.paper, THEMES.night, THEMES.spring]);
    expect(r.main).toBe(THEMES.paper);
  });

  it("대표 테마가 목록에서 없어졌으면 첫 테마를 대표로 봐요", async () => {
    mutate((d) => void (d.home_public.main_theme = "t-gone"));
    expect(ok(await door.list_themes()).main).toBe(THEMES.paper);
  });

  it("홈 정보에 대표 테마 번호가 같이 와요", async () => {
    as("guest");
    expect(ok(await door.get_home()).main_theme).toBe(THEMES.paper);
  });
});

describe("대표 테마 바꾸기 — 주인 · '테마 · 꾸미기'를 맡은 공동 작성자만", () => {
  it.each(["guest", "pending", "world", "member1", "member2"] as const)("%s는 권한 없음이고 대표 테마가 그대로예요", async (who) => {
    as(who);
    const r = await door.theme_set_main(THEMES.night);
    expect(!r.ok && r.error).toBe("forbidden");
    expect(getDb().home_public.main_theme).toBe(THEMES.paper);
  });

  it("주인은 바꿔요 · 손님에게도 새 대표 테마가 가요", async () => {
    as("owner");
    expect(ok(await door.theme_set_main(THEMES.night)).main).toBe(THEMES.night);
    as("guest");
    expect(ok(await door.list_themes()).main).toBe(THEMES.night);
  });

  it("공동 작성자는 '테마 · 꾸미기'를 맡았을 때만", async () => {
    as("co");
    expect(ok(await door.theme_set_main(THEMES.spring)).main).toBe(THEMES.spring);
    setDelegate("theme", false);
    const r = await door.theme_set_main(THEMES.paper);
    expect(!r.ok && r.error).toBe("forbidden");
    expect(getDb().home_public.main_theme).toBe(THEMES.spring);
  });

  it("없는 테마는 '없음'", async () => {
    as("owner");
    const r = await door.theme_set_main("t-nope");
    expect(!r.ok && r.error).toBe("notfound");
  });
});

describe("테마 고치기(F5가 쓰는 칸 — 브금 주소 · 클릭 효과음)", () => {
  it("멤버는 권한 없음", async () => {
    as("member1");
    const r = await door.theme_update(THEMES.paper, { bgm_url: "https://www.youtube.com/playlist?list=PLabcdefghij" });
    expect(!r.ok && r.error).toBe("forbidden");
    expect(getDb().themes[0]!.bgm.url).toBe("");
  });

  it("유튜브 플레이리스트 · 영상 주소만 받아요(https)", async () => {
    as("owner");
    expect(ok(await door.theme_update(THEMES.paper, { bgm_url: "https://www.youtube.com/playlist?list=PLabcdefghij" })).bgm.url).toContain("list=PLabcdefghij");
    expect(ok(await door.theme_update(THEMES.paper, { bgm_url: "https://youtu.be/dQw4w9WgXcQ" })).bgm.url).toBe("https://youtu.be/dQw4w9WgXcQ");
    for (const bad of ["http://www.youtube.com/watch?v=dQw4w9WgXcQ", "https://evil.example.com/watch?v=dQw4w9WgXcQ", "javascript:alert(1)", "https://www.youtube.com/playlist?list=<script>"]) {
      const r = await door.theme_update(THEMES.paper, { bgm_url: bad });
      expect(!r.ok && r.error, bad).toBe("invalid");
    }
    expect(ok(await door.theme_update(THEMES.paper, { bgm_url: "" })).bgm.url).toBe("");
  });

  it("주소를 바꾸면 빼 둔 곡 목록은 비워요(다른 플리의 곡 번호라서)", async () => {
    mutate((d) => void (d.themes[0]!.bgm = { ...d.themes[0]!.bgm, url: "https://youtu.be/dQw4w9WgXcQ", skip: ["aaaaaaaaaaa"] }));
    as("owner");
    expect(ok(await door.theme_update(THEMES.paper, { bgm_url: "https://youtu.be/dQw4w9WgXcQ" })).bgm.skip).toEqual(["aaaaaaaaaaa"]);
    expect(ok(await door.theme_update(THEMES.paper, { bgm_url: "https://youtu.be/9bZkp7q19f0" })).bgm.skip).toEqual([]);
  });

  it("클릭 효과음은 정해진 열쇠만(내 음원은 F20의 올리기 길로)", async () => {
    as("owner");
    expect(ok(await door.theme_update(THEMES.paper, { sfx: "pong" })).sfx).toBe("pong");
    for (const bad of ["custom", "nope"]) {
      const r = await door.theme_update(THEMES.paper, { sfx: bad as never });
      expect(!r.ok && r.error).toBe("invalid");
    }
  });
});

describe("홈 설정 — 주인 · '홈 정보'를 맡은 공동 작성자만", () => {
  it("모션 끄기", async () => {
    as("member1");
    expect((await door.home_update({ motion_off: true })).ok).toBe(false);
    as("owner");
    expect(ok(await door.home_update({ motion_off: true })).motion_off).toBe(true);
    as("guest");
    expect(ok(await door.get_home()).motion_off).toBe(true);
  });

  it("공동 작성자는 '홈 정보'를 맡았을 때만", async () => {
    as("co");
    expect(ok(await door.home_update({ motion_off: true })).motion_off).toBe(true);
    setDelegate("info", false);
    const r = await door.home_update({ motion_off: false });
    expect(!r.ok && r.error).toBe("forbidden");
  });

  it("홈 이름은 비울 수 없고 HOME_NAME_MAX자까지", async () => {
    as("owner");
    expect((await door.home_update({ name: "  " })).ok).toBe(false);
    expect((await door.home_update({ name: "가".repeat(HOME_NAME_MAX + 1) })).ok).toBe(false);
    expect(ok(await door.home_update({ name: " 새 이름 " })).name).toBe("새 이름");
  });
});

describe("꾸밈 그림(테마 바탕 사진)은 누구나 받아요 · 글에는 못 붙여요", () => {
  it("손님도 바탕 사진 주소를 받아요", async () => {
    as("guest");
    const spring = ok(await door.list_themes()).themes.find((t) => t.id === THEMES.spring)!;
    expect(spring.wall.kind).toBe("photo");
    for (const ref of spring.wall.photos) expect((await door.file_url(ref)).ok).toBe(true);
  });

  it("꾸밈 그림을 글 본문에 끼워 넣으면 거절해요(X1-15 — 내가 올린 것 · 이 글의 것만)", async () => {
    as("owner");
    const fine = await door.post_create("b-diary", { title: "그림 없는 글", vis: "all", tags: [], blocks: { v: 1, blocks: [{ t: "p", c: [{ text: "글" }] }] } });
    expect(fine.ok).toBe(true);
    const r = await door.post_create("b-diary", { title: "꾸밈 그림 넣기", vis: "all", tags: [], blocks: { v: 1, blocks: [{ t: "img", img: { file: "f-decor-1" } }] } });
    expect(!r.ok && r.error).toBe("invalid");
    expect(!r.ok && r.fields).toContain("image");
  });
});
