import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CAL_COLORS } from "@/lib/config/limits";
import { CAL_COLORS_0 } from "@/lib/data/calendarInput";

/**
 * 0010이 B11 전에 설치한 홈에 넣는 일정 색 넷(SQL에 적은 글자)이 설치 때 쓰는 CAL_COLORS_0(코드)과 같은지 — 처음 값을 두 곳에 적었으니
 * 한쪽만 고치면 이 시험이 떨어져요(D10-B11). 0010은 한 번 적용하면 못 고치니까, CAL_COLORS_0을 바꿀 때는 이 시험을 "0010 당시 값"으로 남기고
 * 새 값은 새 변경 파일에서만 다뤄요.
 */
const sql = readFileSync("db/migrations/0010_calendar_dday.sql", "utf8");

describe("0010의 일정 색 = CAL_COLORS_0", () => {
  it("번호 · 색 · 이름이 글자까지 같고, 색은 작은 글자 #rrggbb(DB의 검사와 같은 모양)예요", () => {
    const block = sql.slice(sql.indexOf("insert into app.calendar_colors"));
    const values = CAL_COLORS_0.map((c) => `(${c.i}, '${c.color}', '${c.name}')`).join(", ");
    expect(block).toContain(`(values ${values})`);
    expect(CAL_COLORS_0).toHaveLength(CAL_COLORS);
    for (const c of CAL_COLORS_0) expect(c.color).toMatch(/^#[0-9a-f]{6}$/);
  });
});
