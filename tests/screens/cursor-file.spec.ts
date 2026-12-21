import { expect, test, type Page } from "@playwright/test";
import { aniFile, curFile, dib32, type Px } from "../fixtures/cursorBytes";
import { become, horizontalOverflow, smallTargets } from "./helpers";

/**
 * B10 뒤 커서 고침(25-B10 기록 9장) — 내 그림 커서:
 * - 원래 비율 그대로(정사각형 칸에 줄여 넣지 않아요) · 누르는 점은 아홉 칸에서 고르고(처음 값 왼쪽 위) 그 점이 마우스 자리에 와요.
 * - 윈도우 커서 파일(.cur · .ani)을 고르면 이 기기에서 PNG(움직이면 APNG)로 바꿔 올리고, 파일에 적힌 누르는 점으로 맞춰요.
 */

const red: Px = [220, 40, 30, 255];
const blue: Px = [20, 60, 230, 255];

async function openCursor(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => Object.keys(localStorage).some((x) => x.endsWith("v2.fake.db")));
  await become(page, "주인");
  await page.goto("/admin/cursor");
  await expect(page.getByTestId("cursor-stage")).toBeVisible();
  const on = page.getByTestId("cursor-shape-on").getByRole("button", { name: "켜기" });
  if ((await on.getAttribute("aria-pressed")) !== "true") await on.click();
  await page.getByTestId("cursor-shape-pick").getByRole("button", { name: "내 그림" }).click();
}

async function upload(page: Page, name: string, bytes: Uint8Array) {
  const picker = page.getByTestId("image-picker");
  await expect(picker).toBeVisible();
  await picker.getByTestId("picker-file").setInputFiles({ name, mimeType: "application/octet-stream", buffer: Buffer.from(bytes) });
  const put = picker.getByRole("button", { name: "넣기" });
  await expect(put).toBeEnabled({ timeout: 10_000 });
  await put.click();
  await expect(picker).toBeHidden();
}

/** 미리보기 판 안에서 마우스를 움직여 커서 그림을 켜요 */
async function shapeAt(page: Page, x: number, y: number) {
  const stage = page.getByTestId("cursor-stage");
  const shape = stage.getByTestId("cursor-shape");
  let i = 0;
  await expect(async () => {
    i += 1;
    await page.mouse.move(x + (i % 2), y);
    await page.mouse.move(x, y);
    await expect(shape).toHaveAttribute("data-on", "1", { timeout: 300 });
    // 내 그림을 다 받았는지(받기 전에는 기본 화살표 SVG)
    expect(await shape.evaluate((el) => el.style.backgroundImage)).not.toContain("svg");
  }).toPass({ timeout: 8000 });
  return (await shape.boundingBox())!;
}

test(".cur → 원래 비율 · 파일의 누르는 점 · 아홉 칸으로 바꾸기 · .ani는 움직이는 PNG", async ({ page }, info) => {
  test.skip(info.project.name !== "pc", "PC 마우스");
  await openCursor(page);
  await page.getByRole("button", { name: "그림 올리기 (PNG · GIF)" }).click();
  await expect(page.getByTestId("image-picker").getByText("윈도우 커서 파일(.cur · 움직이는 .ani)도 돼요")).toBeVisible();
  // 가로 32 × 세로 16 · 누르는 점 (16, 4) = 비율 (0.5, 0.25)
  await upload(page, "arrow.cur", curFile([{ w: 32, h: 16, hot: [16, 4], data: dib32(32, 16, (x) => (x < 16 ? red : blue)) }]));

  const hot = page.getByTestId("cursor-hot");
  await expect(hot).toBeVisible();
  await expect(hot.getByTestId("cursor-hot-dot")).toHaveAttribute("style", /left: 50%; top: 25%/);
  await expect(hot.getByText("커서 파일에 적힌 점이에요")).toBeVisible();
  await expect(hot.getByRole("button", { name: /누르는 점:/, pressed: true })).toHaveCount(0);

  // 미리보기 판에서 버튼 · 글 칸이 아닌 빈 자리(평소 모양이 나오는 곳)
  const [mx, my] = await page.getByTestId("cursor-stage").evaluate((st) => {
    const r = st.getBoundingClientRect();
    const busy = 'a, button, [role="button"], label, input, textarea, select, [contenteditable]';
    for (let y = r.top + 40; y < r.bottom - 40; y += 16)
      for (let x = r.left + 40; x < r.right - 60; x += 16) {
        const hit = [x, x + 22].every((xx) => [y - 6, y, y + 14].every((yy) => {
          const el = document.elementFromPoint(xx, yy);
          return !!el && st.contains(el) && !el.closest(busy);
        }));
        if (hit) return [Math.round(x), Math.round(y)];
      }
    return [r.left + 10, r.top + 10];
  });
  let box = await shapeAt(page, mx, my);
  // 긴 변 = 커서 크기 · 원래 비율(2:1) · 누르는 점(가운데 위쪽 1/4)이 마우스 자리
  expect(Math.round(box.width / box.height)).toBe(2);
  expect(Math.abs(box.x + box.width * 0.5 - mx)).toBeLessThan(1.5);
  expect(Math.abs(box.y + box.height * 0.25 - my)).toBeLessThan(1.5);

  // 아홉 칸에서 왼쪽 위 → 그림의 왼쪽 위 모서리가 마우스 자리
  await hot.getByRole("button", { name: "누르는 점: 왼쪽 위" }).click();
  await expect(hot.getByRole("button", { name: "누르는 점: 왼쪽 위" })).toHaveAttribute("aria-pressed", "true");
  await expect(hot.getByText("커서 파일에 적힌 점이에요")).toHaveCount(0);
  box = await shapeAt(page, mx + 20, my);
  expect(Math.abs(box.x - (mx + 20))).toBeLessThan(1.5);
  expect(Math.abs(box.y - my)).toBeLessThan(1.5);

  // 저절로 저장 → 가짜 자료에 누르는 점이 남아요
  await page.waitForFunction(() => {
    const k = Object.keys(localStorage).find((x) => x.endsWith("v2.fake.db"));
    const d = k ? JSON.parse(localStorage.getItem(k)!) : null;
    const t = d?.themes?.find((x: { id: string }) => x.id === d.home_public.main_theme);
    return JSON.stringify(t?.cursor?.mine_hot?.n) === "[0,0]";
  });

  // .ani(두 장 · 누르는 점 (4, 4) of 8×8 = 0.5, 0.5) → 움직이는 PNG
  const f0 = curFile([{ w: 8, h: 8, hot: [4, 4], data: dib32(8, 8, () => red) }]);
  const f1 = curFile([{ w: 8, h: 8, hot: [4, 4], data: dib32(8, 8, () => blue) }]);
  await page.getByRole("button", { name: "그림 바꾸기" }).click();
  await upload(page, "busy.ani", aniFile([f0, f1], { rate: [6, 6] }));
  await expect(hot.getByRole("button", { name: "누르는 점: 한가운데" })).toHaveAttribute("aria-pressed", "true");
  box = await shapeAt(page, mx, my);
  expect(Math.abs(box.x + box.width / 2 - mx)).toBeLessThan(1.5);
  // 브라우저가 두 장짜리 움직이는 그림으로 읽어요
  const frames = await page.getByTestId("cursor-stage").getByTestId("cursor-shape").evaluate(async (el) => {
    const url = getComputedStyle(el).backgroundImage.replace(/^url\("?|"?\)$/g, "");
    const data = await (await fetch(url)).arrayBuffer();
    const Dec = (window as unknown as { ImageDecoder?: new (o: { data: ArrayBuffer; type: string }) => { tracks: { ready: Promise<void>; selectedTrack: { frameCount: number } | null } } }).ImageDecoder;
    if (!Dec) return -1;
    const d = new Dec({ data, type: "image/png" });
    await d.tracks.ready;
    return d.tracks.selectedTrack?.frameCount ?? 0;
  });
  expect(frames).toBe(2);

  // 깨진 커서 파일은 올리기 줄에 까닭 한 줄
  await page.getByRole("button", { name: "그림 바꾸기" }).click();
  const picker = page.getByTestId("image-picker");
  await picker.getByTestId("picker-file").setInputFiles({ name: "bad.cur", mimeType: "application/octet-stream", buffer: Buffer.from([0, 0, 2, 0, 1, 0, 9, 9]) });
  await expect(picker.getByText("커서 파일을 읽지 못했어요")).toBeVisible();
  await picker.getByRole("button", { name: "취소" }).click();
  expect(await horizontalOverflow(page)).toBe(0);
});

test("폰: 누르는 점 아홉 칸도 손가락 크기 · 옆으로 안 넘침", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "모바일만");
  await openCursor(page);
  await page.getByRole("button", { name: "그림 올리기 (PNG · GIF)" }).click();
  await upload(page, "arrow.cur", curFile([{ w: 16, h: 16, hot: [0, 0], data: dib32(16, 16, () => red) }]));
  await expect(page.getByTestId("cursor-hot")).toBeVisible();
  await expect(page.getByTestId("cursor-hot").getByRole("button", { name: "누르는 점: 왼쪽 위" })).toHaveAttribute("aria-pressed", "true");
  expect(await smallTargets(page)).toEqual([]);
  expect(await horizontalOverflow(page)).toBe(0);
});
