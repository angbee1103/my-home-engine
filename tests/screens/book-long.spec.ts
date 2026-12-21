import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { become } from "./helpers";

/**
 * 백엔드 B9 — 리플레이북이 이 기기에서 한 번에 만들기에 길 때(BOOK_MAKE · 폰 · 태블릿 400쪽).
 * 지어낸 긴 로그(본문 3,600줄 · 2시간씩 비는 곳 12군데 — 실제 로그 아님) → 권 하나가 넘으면 [권 나누기 켜기] →
 * 권들의 합이 넘으면 권을 하나씩 골라 만들기 → [다른 권 만들기]. PC 끝(1,000쪽)은 단위 시험(book-make)이 봐요.
 */
const LIST = "/b/b-session";
const DRAWER = "p-session-3"; // 멤버 1 · 로그 없음
const base = `${LIST}/${encodeURIComponent(DRAWER)}/log`;

function longHtml(): string {
  const o = ['<!DOCTYPE html><html><head><meta charset="utf-8"><title>시험 로그</title></head><body>'];
  let t = Date.UTC(2026, 2, 20, 12, 0, 0);
  for (let i = 0; i < 3600; i++) {
    t += (i > 0 && i % 300 === 0 ? 7200 : 20) * 1000;
    const ts = new Date(t).toISOString();
    const who = i % 3 === 0 ? "KP" : "유하";
    o.push(
      `<article class="message" data-channel="main"><div class="body"><div class="speaker-and-time"><span class="speaker" style="--speaker-color:#888888">${who}</span><time datetime="${ts}">${ts}</time></div><div class="message-text">${"바람이 분다 ".repeat(25)}${i}</div></div><span class="channel-name">[메인]</span></article>`,
    );
  }
  o.push("</body></html>");
  return o.join("\n");
}

test("긴 책(폰): 권 하나가 끝을 넘으면 [권 나누기 켜기] → 권을 하나씩 골라 만들기 → [다른 권 만들기]", async ({ page }, t) => {
  test.skip(t.project.name !== "mobile", "폰만(손가락 기기의 끝 400쪽)");
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // 시험 도구는 한글이 든 경로의 파일을 넣지 못해서(화면 문제 아님 · 시험 결과 폴더 이름에 시험 이름이 들어가요) 임시 폴더에 영어 이름으로
  const file = join(tmpdir(), `long-test-log-${t.workerIndex}.html`);
  writeFileSync(file, longHtml());
  await page.goto("/");
  await become(page, "멤버");
  expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
  await page.goto(`${base}/import`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("로그 가져오기");
  await page.locator("input[type=file]").setInputFiles(file);
  await expect(page.getByTestId("sum-total")).toHaveText("3,600줄", { timeout: 60_000 });
  const next = () => page.getByRole("button", { name: "다음 →" }).click();
  await next();
  await next();
  await next();
  await page.getByRole("button", { name: "90분 넘게 비면 새 장으로 나누기" }).click();
  await page.getByRole("button", { name: "가져오기 끝내기" }).click();
  await expect(page.getByTestId("log-view")).toBeVisible({ timeout: 60_000 });
  await page.goto(`${base}/book`);
  await expect(page.getByTestId("book-total")).toHaveText(/^\d+쪽$/, { timeout: 120_000 });
  const pages = Number((await page.getByTestId("book-total").textContent())!.replace(/\D/g, ""));
  expect(pages).toBeGreaterThan(400);

  // 권 하나가 끝을 넘어요 → [권 나누기 켜기]
  await page.getByRole("button", { name: "PDF 내보내기" }).click();
  const big = page.getByTestId("book-big");
  await expect(big).toContainText(`한 권이 ${pages.toLocaleString()}쪽이에요`);
  await big.getByRole("button", { name: "권 나누기 켜기 (한 권 120쪽)" }).click();
  await expect(big).toHaveCount(0);
  await expect(page.getByTestId("book-total")).toHaveText(/\d+쪽 · \d+쪽/, { timeout: 120_000 });

  // 권들의 합이 끝을 넘어요 → 하나씩
  await page.getByRole("button", { name: "PDF 내보내기" }).click();
  const pick = page.getByTestId("book-pick");
  await expect(pick).toContainText("한 번에 400쪽까지");
  await expect(pick.getByRole("button", { name: "만들기" }).first()).toBeVisible();
  const n = await pick.getByRole("button", { name: "만들기" }).count();
  expect(n).toBeGreaterThan(3); // 권 넷 이상 + 표지
  await pick.getByRole("button", { name: "만들기" }).first().click();
  const done = page.getByTestId("book-done");
  await expect(done).toBeVisible({ timeout: 120_000 });
  await expect(page.getByTestId("book-dl")).toHaveCount(1);
  await expect(page.getByTestId("book-dl")).toHaveAttribute("download", /_1권_내지\.pdf$/);
  await done.getByRole("button", { name: "다른 권 만들기" }).click();
  await expect(page.getByTestId("book-pick")).toBeVisible();
  // 표지만 따로
  await page.getByTestId("book-pick").getByRole("button", { name: "만들기" }).last().click();
  await expect(page.getByTestId("book-done")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("book-dl").first()).toHaveAttribute("download", /_표지/);
  expect(errors).toEqual([]);
});
