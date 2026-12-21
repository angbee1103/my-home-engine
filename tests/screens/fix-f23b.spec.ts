import { expect, test, type Page } from "@playwright/test";
import { become, horizontalOverflow, smallTargets } from "./helpers";

/**
 * F23 고치기 ②(2026-12-08 · 다시 눌러 보고 찾은 다섯 가지):
 * ① 포스팅: 글 배경(단색 · 사진)이 있으면 화면 효과 입자가 글 배경 밑에 깔려 안 보이던 것
 * ② 글의 화면 효과 › 직접 고르기 › 필터 상세(CRT 색 · 가끔 전환 · 글리치 2 · 트래킹 박스)
 * ③ 프로필 편집: 패널 글이 길면 화면 전체가 길어져 쓸데없는 아래 스크롤이 생기던 것
 * ④ 로그 가져오기 〈처음 보일 모습〉: 같은 종류 줄 사이 · 미리보기 쪽 넘기기
 * ⑤ 흐르는 공지: 칸이 넓으면 흐르다 중간에 끊겨 빈칸이 보이고 처음으로 튀던 것
 */

const pcOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "pc", "PC");

async function patchDb(page: Page, fn: string) {
  await page.goto("/");
  await page.waitForFunction(() => Object.keys(localStorage).some((x) => x.endsWith("v2.fake.db")));
  await page.evaluate((src) => {
    const k = Object.keys(localStorage).find((x) => x.endsWith("v2.fake.db"))!;
    const d = JSON.parse(localStorage.getItem(k)!);
    new Function("d", src)(d);
    localStorage.setItem(k, JSON.stringify(d));
  }, fn);
}

test("① 글 배경이 단색이어도 화면 효과 입자가 글 배경 위(글 뒤)에 보여요", async ({ page }, info) => {
  pcOnly(info);
  await patchDb(
    page,
    `const p = d.posts.find((x) => x.id === "p-diary-extra-1");
     p.data.bg = { mode: "color", color: "#223344", img: null, text: "white", dim: 0 };
     p.data.frame = false;
     p.data.fx = { mode: "custom", p: "heart", f: "none", amt: 10, speed: 4, col: "grad", c1: "#ff3366", c2: "#ff3366" };`,
  );
  await page.goto("/b/b-diary/p-diary-extra-1");
  const area = page.getByTestId("post-view");
  await expect(area).toBeVisible();
  await expect(page.getByTestId("screen-fx")).toHaveAttribute("data-layer", "back");
  // 글 보기 칸이 층을 따로 쌓아서 "뒤" 층이 글 배경 밑으로 안 들어가요
  expect(await area.evaluate((el) => getComputedStyle(el).isolation)).toBe("isolate");
  // 실제로 화면에 빨간 하트가 그려져 보이는지(글 칸 밖 왼쪽 띠에서 빨간 점을 셈)
  await page.waitForTimeout(1500);
  const shot = await page.screenshot({ clip: { x: 0, y: 60, width: 280, height: 800 } });
  const reds = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const x = c.getContext("2d")!;
    x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i]! > 180 && d[i + 1]! < 120 && d[i + 2]! < 160) n++;
    return n;
  }, shot.toString("base64"));
  expect(reds).toBeGreaterThan(30);
});

test("② 글쓰기 › 화면 효과 › 직접 고르기 › CRT 필터 상세(가끔 전환 · 길이 · 간격) → 글 보기에서 가끔 CRT로 바뀌어요", async ({ page }, info) => {
  pcOnly(info);
  await page.goto("/");
  await become(page, "주인");
  await page.goto("/b/b-diary/write");
  await expect(page.getByTestId("post-writer")).toBeVisible();
  await page.getByTestId("settings-toggle").click();
  const fx = page.getByTestId("settings-panel").getByTestId("fx-field");
  await fx.locator("select").first().selectOption("custom");
  await fx.getByLabel("화면 필터").selectOption("crt");
  const det = page.getByTestId("fx-filter-detail");
  await expect(det).toBeVisible();
  await det.getByLabel("모니터 색").selectOption("amber");
  await det.getByTestId("fx-post-crt-mode").selectOption("flash");
  await det.getByLabel("CRT로 바뀌어 있는 시간").fill("10");
  await det.getByLabel("몇 초마다").fill("2");
  await expect(det.getByText("1.0초")).toBeVisible();
  // 글리치 2 · 트래킹 박스도 상세 칸이 나와요
  await fx.getByLabel("화면 필터").selectOption("sig");
  await expect(det.getByLabel("왜곡 정도")).toBeVisible();
  await fx.getByLabel("화면 필터").selectOption("track");
  await expect(det.getByLabel("박스 개수")).toBeVisible();
  await det.getByLabel("박스 색 (선·숫자 같이)").selectOption("custom");
  await expect(det.getByLabel("트래킹 박스 색")).toBeVisible();
  // 다시 CRT로(고른 상세는 남아요) — 입자 없음
  await fx.getByLabel("화면 필터").selectOption("crt");
  await expect(det.getByTestId("fx-post-crt-mode")).toHaveValue("flash");
  await fx.getByLabel("입자 효과").selectOption("none");
  await page.getByRole("textbox", { name: "제목" }).fill("CRT 가끔 전환 시험");
  await page.getByRole("button", { name: "올리기", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: "CRT 가끔 전환 시험" })).toBeVisible();
  await expect(page.getByTestId("post-view")).toBeVisible();
  const filt = page.getByTestId("screen-filter");
  await expect(filt).toHaveAttribute("data-f", "crt");
  // 가끔 전환: 켜졌다 꺼졌다(1초 켜짐 · 약 2초마다)
  const seen = new Set<string>();
  for (let i = 0; i < 30 && seen.size < 2; i++) {
    seen.add(await filt.evaluate((el) => el.querySelector("[data-f]")?.getAttribute("data-on") ?? "off"));
    await page.waitForTimeout(200);
  }
  expect(seen.size).toBeGreaterThanOrEqual(2);
});

test("③ 프로필 편집: 패널 글이 길어도 화면 전체에 아래 스크롤이 안 생겨요", async ({ page }, info) => {
  pcOnly(info);
  await page.goto("/");
  await become(page, "멤버");
  await page.goto(`/b/b-card/${encodeURIComponent("p-카드-all")}`);
  await page.getByTestId("card-edit").click();
  await expect(page.getByTestId("card-edit-bar")).toBeVisible();
  const m = await page.evaluate(() => ({ sh: document.documentElement.scrollHeight, h: innerHeight, sw: document.documentElement.scrollWidth, w: innerWidth }));
  expect(m.sh).toBeLessThanOrEqual(m.h + 1);
  expect(m.sw).toBeLessThanOrEqual(m.w);
  // 패널은 제 안에서 굴러요
  const p = await page.locator("aside[class*=panel]").evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight }));
  expect(p.sh).toBeGreaterThan(p.ch);
});

test("④ 로그 〈처음 보일 모습〉: 같은 종류 줄 사이로 이어지는 줄에 틈 · 미리보기 쪽 넘기기", async ({ page }, info) => {
  const mobile = info.project.name === "mobile";
  await page.goto("/");
  await become(page, "멤버");
  await page.goto(`/b/b-session/${encodeURIComponent("p-session-1")}/log`);
  // 보는 화면: 같은 종류 줄이 이어지면 기본 틈(대본형 2.4 - 줄 간격 1.85 = 0.55줄 · 15px → 8px 남짓)
  const gaps = await page.getByTestId("log-view").evaluate((root) => {
    const out: number[] = [];
    for (const col of Array.from(root.querySelectorAll("[class*=_sc], [class*=_nv]"))) {
      const kids = Array.from(col.children) as HTMLElement[];
      for (let i = 1; i < kids.length; i++) {
        const a = kids[i - 1]!.getAttribute("data-k");
        const b = kids[i]!.getAttribute("data-k");
        if (a && a === b && a !== "chap") out.push(parseFloat(getComputedStyle(kids[i]!).marginTop));
      }
    }
    return out;
  });
  expect(gaps.length).toBeGreaterThan(0);
  expect(Math.min(...gaps)).toBeGreaterThan(4);
  // 가져오기 4단계의 창
  await page.getByRole("link", { name: "로그 편집" }).first().click();
  await page.getByRole("button", { name: "다음 →" }).click();
  await page.getByRole("button", { name: "보기 · 글 모양 바꾸기" }).click();
  const dlg = page.getByTestId("look-dialog");
  const same = dlg.getByRole("group", { name: "같은 종류 줄 사이" });
  await expect(same.getByText("2.4")).toBeVisible();
  for (let i = 0; i < 6; i++) await same.getByRole("button", { name: "같은 종류 줄 사이 늘리기" }).click();
  await expect(same.getByText("3.0")).toBeVisible();
  const pv = dlg.getByTestId("look-preview");
  const pvGap = await pv.evaluate((root) => {
    const col = root.querySelector("[class*=_sc], [class*=_nv]")!;
    const kids = Array.from(col.children) as HTMLElement[];
    for (let i = 1; i < kids.length; i++) if (kids[i - 1]!.getAttribute("data-k") === kids[i]!.getAttribute("data-k") && kids[i]!.getAttribute("data-k") !== "chap") return parseFloat(getComputedStyle(kids[i]!).marginTop);
    return -1;
  });
  expect(pvGap).toBeGreaterThan(12);
  // 미리보기 쪽 넘기기(예시 로그는 44줄 — 한 쪽 24줄이라 두 쪽)
  const nav = dlg.getByTestId("look-preview-nav");
  await expect(nav).toBeVisible();
  {
    const firstText = await pv.innerText();
    await nav.getByRole("button", { name: "미리보기 다음 쪽" }).click();
    await expect(nav.getByText(/^2 \/ \d+쪽$/)).toBeVisible();
    expect(await pv.innerText()).not.toBe(firstText);
    await nav.getByRole("button", { name: "미리보기 앞쪽" }).click();
    await expect(nav.getByText(/^1 \/ \d+쪽$/)).toBeVisible();
  }
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  if (mobile) expect(await smallTargets(page)).toEqual([]);
  await dlg.getByRole("button", { name: "다 정했어요" }).click();
  await expect(page.getByTestId("look-line")).toContainText("같은 종류 줄 사이 3.0");
});

test("⑤ 흐르는 공지: 칸을 넓혀도 한 벌이 칸 폭보다 길어서 흐르다 끊기지 않아요", async ({ page }, info) => {
  pcOnly(info);
  await patchDb(
    page,
    `d.home_public.main_theme = "t-spring";
     for (const w of d.widgets) if (w.kind === "notice" && w.layout === "tape") w.w = 900;`,
  );
  await page.goto("/");
  const all = page.getByTestId("notice-widget");
  await expect(all.first()).toBeVisible();
  for (let i = 0; i < (await all.count()); i++) {
    const m = await all.nth(i).evaluate((el) => {
      const mq = el.querySelector("[role=marquee]") as HTMLElement;
      const tr = mq.firstElementChild as HTMLElement;
      const half = tr.firstElementChild as HTMLElement;
      return { mq: mq.clientWidth, half: half.getBoundingClientRect().width, reps: Number(mq.dataset.reps), dur: getComputedStyle(tr).animationDuration };
    });
    expect(m.half).toBeGreaterThanOrEqual(m.mq);
    if (m.reps > 1) expect(parseFloat(m.dur)).toBeGreaterThan(4);
  }
  // 화면 읽기 · Tab에는 공지 한 벌만 — 되풀이해 넣어도 위젯마다 링크 공지는 하나
  for (let i = 0; i < (await all.count()); i++) await expect(all.nth(i).getByRole("link", { name: /새 일기 올렸어요 · 보러 가기/ })).toHaveCount(1);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
});
