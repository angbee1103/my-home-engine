import type { Page } from "@playwright/test";
import { TOUCH_MIN } from "@/lib/config/limits";

/** 화면이 옆으로 넘치는지(가로 스크롤이 생기는지) */
export async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(() => {
    const el = document.scrollingElement ?? document.documentElement;
    return el.scrollWidth - window.innerWidth;
  });
}

export type SmallTarget = { text: string; width: number; height: number };

/**
 * 누르는 자리가 TOUCH_MIN보다 작은 것(모바일만 봄).
 * 예외: 브라우저 기본 범위 슬라이더(00 문서 디자인 규칙 3) · 화면에 안 보이는 것.
 */
export async function smallTargets(page: Page): Promise<SmallTarget[]> {
  return page.evaluate((min) => {
    const sel = "a[href], button, input:not([type=hidden]):not([type=range]), select, textarea, [role=button], [tabindex]:not([tabindex='-1'])";
    const out: { text: string; width: number; height: number }[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
      // 글 칸 · 고르는 칸이 <label> 안에 있으면 누르는 자리는 label 전체예요
      const target = el.matches("input, select, textarea") ? (el.closest("label") ?? el) : el;
      const r = target.getBoundingClientRect();
      const style = getComputedStyle(target);
      if (r.width === 0 || r.height === 0 || style.visibility === "hidden" || style.display === "none") continue;
      // 직접 "작아도 잘 눌린다"고 정한 칸(투두 · 위시 폰 태그 줄 — F9 고칠 것)은 빼요
      if (target.closest("[data-small='ok']")) continue;
      // 원 크기보다 1px 덜 나오는 것은 소수점 반올림이라 봐줘요
      if (r.width < min - 1 || r.height < min - 1) {
        out.push({ text: (el.innerText || el.getAttribute("aria-label") || el.tagName).trim().slice(0, 40), width: Math.round(r.width), height: Math.round(r.height) });
      }
    }
    return out;
  }, TOUCH_MIN);
}

/** 글자도 aria-label도 없는 버튼 · 링크(화면 읽기 도구가 이름을 못 읽음) */
export async function unnamedControls(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>("a[href], button, [role=button]"))) {
      // 글자가 빈칸(nbsp)뿐이면 이름이 아니에요 — 그때는 aria-label · title을 봐요(화면 읽기 도구처럼)
      const name = [el.innerText, el.getAttribute("aria-label"), el.getAttribute("title")].map((x) => (x ?? "").trim()).find(Boolean) ?? "";
      if (!name) out.push(el.outerHTML.slice(0, 80));
    }
    return out;
  });
}

/** 보는 사람 바꾸기 막대로 사람을 바꿔요(F1 도구) */
export async function become(page: Page, label: string) {
  const bar = page.getByRole("button", { name: /^보는 사람 · / });
  if ((await bar.getAttribute("aria-expanded")) !== "true") await bar.click();
  await page.getByRole("dialog", { name: "보는 사람 바꾸기" }).getByRole("button", { name: new RegExp(`^${label}`) }).first().click();
  if ((await bar.getAttribute("aria-expanded")) === "true") await bar.click();
}

/** 알림(토스트) 네모 안 글자의 왼쪽 · 오른쪽 여백(px) — F9: 양쪽이 같아야 해요 */
export async function toastGaps(page: Page): Promise<{ left: number; right: number }> {
  return page.getByTestId("toast").evaluate((box) => {
    const b = box.getBoundingClientRect();
    // 글자(텍스트 마디)만 재요 — [되돌리기] 단추의 누르는 여백은 빼고
    const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    let left = Infinity;
    let right = -Infinity;
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      left = Math.min(left, r.left);
      right = Math.max(right, r.right);
    }
    return { left: Math.round(left - b.left), right: Math.round(b.right - right) };
  });
}
