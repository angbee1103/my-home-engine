import { describe, expect, it } from "vitest";
import { bgmSource } from "@/lib/media/youtube";
import { HOME_TABS, ROUTES, toHomeTab } from "@/lib/routes";
import { contrast, fontValue, onAccent, themeVars, warnColor } from "@/lib/shell/theme";
import { pageTitle } from "@/lib/shell/title";
import { SFX_TONES, sfxPlayable, SFX_RECORDED } from "@/lib/shell/sfx";
import { soundLabel } from "@/lib/text/shell";
import { buildSeed } from "@/lib/data/fake/seed";

describe("테마 입히기의 셈", () => {
  it("포인트 위 글자는 흰색 · 검정 가운데 대비가 큰 쪽", () => {
    expect(onAccent("#111111")).toBe("#ffffff");
    expect(onAccent("#e0a458")).toBe("#111111");
    expect(onAccent("#c4553f")).toBe("#ffffff");
  });

  it("경고 색은 바탕 밝기로", () => {
    expect(warnColor("#f4f3ef")).toBe("#b3261e");
    expect(warnColor("#1b2030")).toBe("#ff8a7a");
  });

  it("예시 테마 세 벌 모두 글씨 · 바탕 대비가 본문 기준(4.5)을 넘어요", () => {
    for (const t of buildSeed().themes) {
      expect(contrast(t.colors.tx, t.colors.bg), t.name).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.colors.tx, t.colors.sf), t.name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("색 코드가 아닌 값은 처음 색으로(CSS를 끼워 넣지 못하게)", () => {
    const v = themeVars({ colors: { bg: "red;}body{display:none", sf: "#FFFFFF", tx: "#111111", ac: "url(x)" }, font: { body: "sans", title: "serif" }, shadow: "4" });
    expect(v["--c-bg"]).toBe("#ebe6dd");
    expect(v["--c-sf"]).toBe("#ffffff");
    expect(v["--c-ac"]).toBe("#c4553f");
    expect(Object.values(v).join(" ")).not.toMatch(/[;{}]|url\(/);
  });

  it("글꼴: 기본 글꼴 넷 · 구글 폰트(이름 검사) · 올린 파일(F20) — 이상한 값은 기본으로", () => {
    expect(fontValue("hand", "sans")).toBe("var(--font-hand)");
    expect(fontValue({ google: "Comic Neue" }, "sans")).toBe("'Comic Neue', var(--font-sans)");
    expect(fontValue({ google: "x'; } body{" }, "sans")).toBe("var(--font-sans)");
    expect(fontValue({ file: "f_1" } as never, "serif")).toMatch(/^'[A-Za-z0-9_-]+', var\(--font-serif\)$/);
    expect(fontValue({ file: "a'}" } as never, "serif")).toBe("'pf-a', var(--font-serif)");
    expect(fontValue("x;}" as never, "serif")).toBe("var(--font-serif)");
  });

  it("그림자는 0 · 2 · 4 · 6만", () => {
    expect(themeVars({ colors: { bg: "#ffffff", sf: "#ffffff", tx: "#111111", ac: "#111111" }, font: { body: "sans", title: "sans" }, shadow: "9" as never })["--shadow-step"]).toBe("4px");
  });
});

describe("브금 주소", () => {
  it("플레이리스트 · 영상 · 처음 곡", () => {
    expect(bgmSource("https://www.youtube.com/playlist?list=PLabcdefghij")).toEqual({ kind: "playlist", list: "PLabcdefghij", first: null });
    expect(bgmSource("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLabcdefghij")).toEqual({ kind: "playlist", list: "PLabcdefghij", first: "dQw4w9WgXcQ" });
    expect(bgmSource("https://youtu.be/dQw4w9WgXcQ")).toEqual({ kind: "video", id: "dQw4w9WgXcQ" });
  });

  it("유튜브 https 주소가 아니면 null", () => {
    for (const bad of ["http://youtu.be/dQw4w9WgXcQ", "https://youtube.evil.com/watch?v=dQw4w9WgXcQ", "https://www.youtube.com/playlist?list=a b", "not a url", "", null, 3]) {
      expect(bgmSource(bad as never), String(bad)).toBeNull();
    }
  });
});

describe("메뉴줄 ♪ 글 · 페이지 제목 · 주소", () => {
  it("♪ 글", () => {
    expect(soundLabel({ status: "none", title: null, muted: false, source: null })).toBe("브금 없음");
    expect(soundLabel({ status: "playing", title: "곡", muted: true, source: "home" })).toBe("곡 재생 중 · 소리 끔");
    expect(soundLabel({ status: "playing", title: "곡", muted: false, source: "home", short: true })).toBe("재생 중");
    expect(soundLabel({ status: "waiting", title: null, muted: false, source: "home" })).toBe("멈춤");
    expect(soundLabel({ status: "playing", title: "곡", muted: false, source: "post" })).toBe("[글 브금] 재생 중");
  });

  it("페이지 제목 = 그 화면 · 홈 이름(모르면 홈 이름만)", () => {
    expect(pageTitle("예시 홈", "일기")).toBe("일기 · 예시 홈");
    expect(pageTitle("예시 홈", null)).toBe("예시 홈");
    expect(pageTitle(null, "일기")).toBe("일기 · 홈");
  });

  it("주소 모양", () => {
    expect(ROUTES.board("b-diary")).toBe("/b/b-diary");
    expect(ROUTES.board("a/b?c")).toBe("/b/a%2Fb%3Fc");
    expect(ROUTES.post("b-diary", "p-1")).toBe("/b/b-diary/p-1");
    expect(ROUTES.homeTab("home")).toBe("/");
    expect(ROUTES.homeTab("menu")).toBe("/?tab=menu");
    expect(ROUTES.me).toBe("/admin/me");
    expect(toHomeTab("boards")).toBe("boards");
    expect(toHomeTab("<script>")).toBe("home");
    expect(HOME_TABS).toHaveLength(4);
  });

  it("클릭 효과음: 코드 소리 다섯 + 녹음 소리 다섯(F20) · 내 음원은 파일이 있을 때만", () => {
    expect(Object.keys(SFX_TONES).sort()).toEqual(["pong", "ppyong", "taja", "tok", "ttalkkak"]);
    expect(Object.keys(SFX_RECORDED).sort()).toEqual(["bubble", "light", "mouse", "quiet", "ttogak"]);
    expect(Object.values(SFX_RECORDED).every((u) => /^\/sfx\/[a-z]+\.mp3$/.test(u))).toBe(true);
    expect(sfxPlayable("tok")).toBe(true);
    expect(sfxPlayable("mouse")).toBe(true);
    expect(sfxPlayable("custom")).toBe(false);
    expect(sfxPlayable("custom", "blob:x")).toBe(true);
    expect(sfxPlayable("none")).toBe(false);
  });
});
