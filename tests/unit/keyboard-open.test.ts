import { describe, expect, it } from "vitest";
import { KEYBOARD_MIN } from "@/lib/config/limits";
import { keyboardUp } from "@/lib/shell/useKeyboardOpen";

describe("화면 자판이 올라왔는지(2026-12-15)", () => {
  it("글 칸에 초점이 있고 화면이 자판만큼 줄었을 때만", () => {
    expect(keyboardUp({ typing: true, base: 700, visible: 420 })).toBe(true);
    expect(keyboardUp({ typing: false, base: 700, visible: 420 })).toBe(false);
    expect(keyboardUp({ typing: true, base: 700, visible: 700 })).toBe(false);
  });

  it("주소 줄(56) + 브라우저 아래 메뉴줄(56)이 나오고 들어가는 것은 자판이 아니에요", () => {
    expect(KEYBOARD_MIN).toBeGreaterThan(112);
    expect(keyboardUp({ typing: true, base: 812, visible: 700 })).toBe(false);
  });
});
