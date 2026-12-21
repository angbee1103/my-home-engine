import { describe, expect, it } from "vitest";
import * as limits from "@/lib/config/limits";
import * as keys from "@/lib/config/keys";
import { ICON_PATHS } from "@/components/icons/paths";
import { securityHeaders, storageOrigins } from "@/lib/security/headers";

/** 목록 안에 같은 이름이 두 번 들어가지 않았는지 */
function hasNoDuplicates(list: readonly string[]): boolean {
  return new Set(list).size === list.length;
}

describe("숫자 표 (D1 4장)", () => {
  it("D1에 적힌 개수와 열쇠 이름의 개수가 맞아요", () => {
    expect(keys.BOARD_KINDS).toHaveLength(limits.BOARD_TYPES);
    expect(keys.WIDGET_KINDS).toHaveLength(limits.WIDGET_KINDS);
    expect(keys.THEME_COLOR_KEYS).toHaveLength(limits.THEME_COLORS);
    expect(keys.WIDGET_COLOR_LINES).toHaveLength(limits.WIDGET_COLORS);
    expect(keys.DELEGATE_KEYS).toHaveLength(limits.DELEGATES.count);
    expect(keys.DELEGATE_KEYS_V1).toHaveLength(limits.DELEGATES.visibleInV1);
    expect(keys.SHADOWS.map(Number)).toEqual([...limits.SHADOW_STEPS]);
    // 기본 소리 10개 = none · custom을 뺀 것
    expect(keys.SFX_KEYS.filter((k) => k !== "none" && k !== "custom")).toHaveLength(limits.SFX_BASE);
    expect(keys.LIST_THEMES.posting).toHaveLength(limits.LIST_THEMES.posting);
    expect(keys.LIST_THEMES.pair).toHaveLength(limits.LIST_THEMES.pair);
    expect(keys.LIST_THEMES.todo).toHaveLength(limits.LIST_THEMES.todo);
    expect(keys.LIST_THEMES.session).toHaveLength(limits.LIST_THEMES.session);
    expect(keys.CARD_RATIOS).toHaveLength(limits.LIST_THEMES.cardRatios);
  });

  it("범위 값은 작은 쪽이 큰 쪽보다 작아요", () => {
    const ranges = [limits.ID_LEN, limits.NICK_LEN, limits.PER_PAGE, limits.PAIR_CHARS];
    for (const r of ranges) expect(r.min).toBeLessThan(r.max);
  });

  it("한 쪽 개수의 처음 값은 고를 수 있는 범위 안이에요", () => {
    for (const v of Object.values(limits.PER_PAGE_0)) {
      for (const n of [v.pc, v.mobile]) {
        expect(n).toBeGreaterThanOrEqual(limits.PER_PAGE.min);
        expect(n).toBeLessThanOrEqual(limits.PER_PAGE.max);
      }
    }
  });

  it("아이디 규칙은 영어 소문자와 숫자만 받아요", () => {
    expect(limits.ID_LEN.pattern.test("spring2026")).toBe(true);
    expect(limits.ID_LEN.pattern.test("Spring")).toBe(false);
    expect(limits.ID_LEN.pattern.test("spring day")).toBe(false);
    expect(limits.ID_LEN.pattern.test("가나다")).toBe(false);
  });

  it("초대 코드 글자에는 헷갈리는 글자(I · O · 0 · 1)가 없어요", () => {
    for (const ch of "IO01") expect(limits.INVITE_FORM.alphabet).not.toContain(ch);
  });

  it("백업 가져오기의 자료 묶음 끝은 실험(21 · 23)으로 정했어요 — 눌러 담은 크기 < 푼 크기 · 브라우저가 여는 글자 끝 안", () => {
    expect(limits.BACKUP_PART.gzBytes).toBeLessThan(limits.BACKUP_PART.jsonBytes);
    expect(limits.BACKUP_PART.jsonBytes).toBeGreaterThanOrEqual(limits.BACKUP_FILE_MAX.jsonChars);
  });

  it("바탕 사진 넘김 간격은 F5에서 정했어요(시안 1-1 · 겹치는 시간이 간격보다 짧아요)", () => {
    expect(limits.WALL_SLIDE).toEqual({ sec: 6, fadeSec: 1.4 });
    expect(limits.WALL_SLIDE.fadeSec).toBeLessThan(limits.WALL_SLIDE.sec);
  });
});

describe("열쇠 이름 (D5 15장 C)", () => {
  it("목록마다 같은 이름이 두 번 없어요", () => {
    const lists: readonly (readonly string[])[] = [
      keys.ROLES,
      keys.MEMBER_STATES,
      keys.DELEGATE_KEYS,
      keys.BOARD_KINDS,
      keys.VISIBILITY,
      keys.BOARD_VIEW,
      keys.BOARD_WRITE,
      keys.WIDGET_KINDS,
      keys.PAIR_FRAMES,
      keys.FX_PARTICLES,
      keys.FX_FILTERS,
      keys.CURSOR_SHAPES,
      keys.CURSOR_TRAILS,
      keys.SFX_KEYS,
      keys.CALENDAR_STICKERS,
      keys.QUOTE_MOTIONS,
      keys.LOG_ROLES,
      keys.LOG_LINE_KINDS,
      ...Object.values(keys.LIST_THEMES),
      ...Object.values(keys.WIDGET_LAYOUTS),
    ];
    for (const list of lists) expect(hasNoDuplicates(list)).toBe(true);
  });

  it("공개 범위는 이 순서예요: 전체 공개 · 멤버 공개 · 비밀번호 · 비공개", () => {
    expect([...keys.VISIBILITY]).toEqual(["all", "member", "password", "private"]);
  });

  it("역할은 처음부터 여섯 가지예요(세계 전용 멤버 포함)", () => {
    expect([...keys.ROLES]).toEqual(["guest", "pending", "world_only", "member", "co", "owner"]);
  });

  it("V1 목록에는 세계형이 없어요", () => {
    expect(keys.BOARD_KINDS_V1).not.toContain("world");
    expect(keys.DELEGATE_KEYS_V1).not.toContain("world");
  });

  it("위젯 종류마다 레이아웃 칸이 있어요", () => {
    for (const k of keys.WIDGET_KINDS) expect(keys.WIDGET_LAYOUTS).toHaveProperty(k);
  });

  it("엔진 이름은 상수 하나이고 홈 이름이 아니에요", () => {
    expect(keys.ENGINE_NAME).toBe("V2");
  });
});

describe("아이콘", () => {
  it("아이콘마다 그림 조각이 하나 이상 있어요", () => {
    for (const [name, parts] of Object.entries(ICON_PATHS)) {
      expect(parts.length, name).toBeGreaterThan(0);
      for (const p of parts) expect(p.d.length, name).toBeGreaterThan(0);
    }
  });
});

describe("보안 머리말 (X1-76 자리)", () => {
  it("다른 사이트의 틀 안에 못 들어가고, 파일 종류를 추측하지 않아요", () => {
    const h = Object.fromEntries(securityHeaders(false).map((x) => [x.key, x.value]));
    expect(h["X-Frame-Options"]).toBe("DENY");
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
  });

  it("CSP는 진짜로 걸려요(B16 · 보고만 하기 머리말은 없음)", () => {
    const keys = securityHeaders(false).map((x) => x.key);
    expect(keys).toContain("Content-Security-Policy");
    expect(keys).not.toContain("Content-Security-Policy-Report-Only");
    const csp = Object.fromEntries(securityHeaders(false).map((x) => [x.key, x.value]))["Content-Security-Policy"]!;
    for (const d of ["default-src 'self'", "object-src 'none'", "base-uri 'self'", "frame-ancestors 'none'", "form-action 'self'", "worker-src 'self'"]) expect(csp, d).toContain(d);
    // 스크립트는 이 홈 · 유튜브만(바깥 출처 · 저장소 · 와일드카드 0)
    const script = csp.split("; ").find((x) => x.startsWith("script-src"))!;
    expect(script.split(" ").filter((t) => t.startsWith("http")).sort()).toEqual(["https://s.ytimg.com", "https://www.youtube.com"]);
    expect(csp).not.toMatch(/(^|\s)\*(\s|;|$)/);
  });

  it("배포 판의 CSP에는 unsafe-eval이 없어요", () => {
    const h = Object.fromEntries(securityHeaders(false).map((x) => [x.key, x.value]));
    expect(h["Content-Security-Policy"]).not.toContain("unsafe-eval");
  });

  it("사진 저장소의 주소(B5)를 그림 · 영상 · 글꼴 · 올리기에만 더하고, 모양이 틀린 값은 안 넣어요", () => {
    const acct = "0123456789abcdef0123456789abcdef";
    const o = storageOrigins({ R2_ACCOUNT_ID: acct, R2_PUBLIC_URL: "https://pics.example.com/base/" });
    expect(o).toEqual([`https://${acct}.r2.cloudflarestorage.com`, "https://pics.example.com"]);
    const csp = Object.fromEntries(securityHeaders(false, o).map((x) => [x.key, x.value]))["Content-Security-Policy"]!;
    for (const d of ["img-src", "media-src", "font-src", "connect-src"]) expect(csp.split("; ").find((x) => x.startsWith(d)), d).toContain(o[0]);
    expect(csp.split("; ").find((x) => x.startsWith("script-src"))).not.toContain("r2.cloudflarestorage.com");
    expect(storageOrigins({ R2_ACCOUNT_ID: "x; script-src *", R2_PUBLIC_URL: "javascript:alert(1)" })).toEqual([]);
    expect(storageOrigins({ R2_ENDPOINT: "http://evil.example" })).toEqual([]);
  });
});

describe("웹 앱 설명서(F23 2.5번 · 2026-12-09 안드로이드)", () => {
  it("홈 화면 아이콘이 앱으로 열리게 display: standalone · id는 안 넣음", async () => {
    const { default: manifest } = await import("@/app/manifest");
    const m = await manifest();
    expect(m.display).toBe("standalone");
    expect(m.start_url).toBe("/");
    expect(m.scope).toBe("/");
    expect(m.id).toBeUndefined();
  });

  it("안드로이드(크롬 · 삼성 인터넷)가 앱으로 설치하는 조건 — 이름(엔진 이름 상수) · 192px과 512px PNG · 가려도 되는 아이콘", async () => {
    const { default: manifest } = await import("@/app/manifest");
    const { ENGINE_NAME } = await import("@/lib/config/keys");
    const m = await manifest();
    expect(m.name).toBe(ENGINE_NAME);
    expect(m.short_name).toBe(ENGINE_NAME);
    const icons = m.icons ?? [];
    const any = icons.filter((i) => i.purpose === "any" && i.type === "image/png");
    expect(any.map((i) => i.sizes).sort()).toEqual(["192x192", "512x512"]);
    expect(icons.some((i) => i.purpose === "maskable" && i.sizes === "512x512")).toBe(true);
    expect(icons.every((i) => i.src.startsWith("/app-icon/"))).toBe(true);
  });

  it("앱 아이콘의 색은 탭 아이콘(app/icon.svg)과 같아요", async () => {
    const { readFileSync } = await import("node:fs");
    const { ENGINE_ICON } = await import("@/lib/shell/engineIcon");
    const svg = readFileSync("app/icon.svg", "utf8");
    for (const c of Object.values(ENGINE_ICON)) expect(svg).toContain(c);
  });

  it("서비스 워커는 화면 · 자료를 가로채거나 기기에 저장하지 않아요(로그아웃하면 남는 것 0 — X1-80)", async () => {
    const { readFileSync } = await import("node:fs");
    const sw = readFileSync("public/sw.js", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(sw).not.toMatch(/addEventListener\(\s*["']fetch["']/);
    expect(sw).not.toMatch(/\bcaches\b|indexedDB|localStorage/);
  });
});
