import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { THEME_0 } from "@/lib/data/themeInput";

/**
 * 0009가 B10 전에 설치한 홈에 넣는 기본 테마(SQL에 적은 글자)가 설치 때 쓰는 THEME_0(코드)과 같은지 — 처음 값을 두 곳에 적었으니
 * 한쪽만 고치면 이 시험이 떨어져요(D10-B10). 0009는 한 번 적용하면 못 고치니까, THEME_0을 바꿀 때는 이 시험을 "0009 당시 값"으로 남기고
 * 새 값은 새 변경 파일에서만 다뤄요.
 */
const sql = readFileSync("db/migrations/0009_themes_widgets.sql", "utf8");
const json = (v: unknown) => `'${JSON.stringify(v)}'::jsonb`;

describe("0009의 기본 테마 = THEME_0", () => {
  it("이름 · 색 · 글꼴 · 그림자 · 바탕 · 화면 효과 · 커서 · 브금 · 효과음이 글자까지 같아요", () => {
    const block = sql.slice(sql.indexOf("insert into app.themes"));
    expect(block).toContain(`'${THEME_0.name}', 1,`);
    for (const v of [THEME_0.colors, THEME_0.font, THEME_0.wall, THEME_0.fx, THEME_0.cursor, THEME_0.bgm]) expect(block).toContain(json(v));
    expect(block).toContain(`'${THEME_0.shadow}',`);
    expect(block).toContain(`'${THEME_0.sfx}',`);
    expect(THEME_0.sfx_file).toBeNull();
  });
});
