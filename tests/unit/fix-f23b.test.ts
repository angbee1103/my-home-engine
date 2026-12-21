import { describe, expect, it } from "vitest";
import { resolvePostFx } from "@/components/effects/ThemeEffects";
import { SCREEN_FX_0 } from "@/lib/effects/config";
import { CUSTOM_FX_0, normalizeFx } from "@/lib/fx";
import { LOG_VIEW_0 } from "@/lib/data/log";
import { logTypeVars } from "@/lib/log/type";
import { typeLine } from "@/lib/text/log";

/**
 * F23 고치기 ②(2026-12-08):
 * - 글마다의 화면 효과 › 직접 고르기 › 필터 상세(CRT · 글리치 2 · 트래킹 박스) — 있는 칸만 글의 것 · 나머지는 테마 것
 * - 로그 글 모양 "같은 종류 줄 사이"
 */

const THEME = { ...SCREEN_FX_0, p: "snowdot" as const, f: "noise" as const, crt: "blue" as const, crt_mode: "always" as const, crt_len: 20, crt_gap: 9, sig_amt: 3, tb_n: 5 };

describe("글의 화면 효과 › 필터 상세", () => {
  it("옛 글(상세 칸 없음)은 그대로 테마 값을 따라가요", () => {
    const v = normalizeFx({ mode: "custom", p: "heart", f: "crt", amt: 3, speed: 2, col: "theme", c1: "#ffffff", c2: "#000000" });
    expect("crt" in v).toBe(false);
    const r = resolvePostFx(v, THEME)!;
    expect(r).toMatchObject({ p: "heart", f: "crt", crt: "blue", crt_mode: "always", crt_len: 20, crt_gap: 9 });
  });

  it("고른 칸만 글의 것 · 범위 밖은 끝 값으로 · 모르는 값 · 이상한 색은 버려요(테마 값)", () => {
    const v = normalizeFx({ ...CUSTOM_FX_0, f: "crt", crt: "amber", crt_mode: "flash", crt_len: 999, crt_gap: 0, sig_amt: "7", tb_col: "pink", tb_c: "red;x", tb_mouse: false, tb_n: 2.4 });
    expect(v).toMatchObject({ crt: "amber", crt_mode: "flash", crt_len: 40, crt_gap: 2, tb_mouse: false, tb_n: 2 });
    expect("sig_amt" in v).toBe(false);
    expect("tb_col" in v).toBe(false);
    expect("tb_c" in v).toBe(false);
    const r = resolvePostFx(v, THEME)!;
    expect(r).toMatchObject({ crt: "amber", crt_mode: "flash", crt_len: 40, crt_gap: 2, sig_amt: 3, tb_n: 2, tb_mouse: false, tb_col: THEME.tb_col });
  });

  it("테마 따라가기 · 끄기는 상세 칸을 남기지 않아요", () => {
    expect(normalizeFx({ mode: "theme", crt: "amber" })).toEqual({ mode: "theme" });
    expect(normalizeFx({ mode: "off", crt_mode: "flash" })).toEqual({ mode: "off" });
    expect(resolvePostFx({ mode: "off" }, THEME)).toBeNull();
  });
});

describe("로그 글 모양 › 같은 종류 줄 사이", () => {
  it("기본은 보기 방식마다(대본형 2.4 · 소설형 2.6) · 고르면 그 값 · 요약 줄에 적혀요", () => {
    expect(logTypeVars(LOG_VIEW_0)["--lt-same"]).toBe("2.4");
    expect(logTypeVars({ ...LOG_VIEW_0, mode: "novel" })["--lt-same"]).toBe("2.6");
    expect(logTypeVars({ ...LOG_VIEW_0, same: 3.5 })["--lt-same"]).toBe("3.5");
    expect(typeLine({ ...LOG_VIEW_0, same: 3 })).toBe("같은 종류 줄 사이 3.0");
  });
});
