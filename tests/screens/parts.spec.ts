import { expect, test, type Page } from "@playwright/test";
import { TOAST_SEC } from "@/lib/config/limits";
import { become, horizontalOverflow, smallTargets } from "./helpers";

/**
 * F2 — 공통 부품이 화면에서 맞게 도는지(창 · 알림 · 지우기 세 갈래 · 빈 화면 · 막힘 · 못 들어가는 화면 · 저장 줄).
 * 진짜 게시판 · 제어판 화면은 F3부터 이 부품을 써요. 여기서는 확인용 화면(/dev/parts)에서 눌러 봐요.
 */

async function open(page: Page, tab: string) {
  await page.goto(`/dev/parts?tab=${tab}`);
  await expect(page.getByTestId("parts-viewer")).not.toHaveText("…");
}

test.beforeEach(async ({ page }) => {
  await page.goto("/dev/parts");
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
});

test.describe("알림", () => {
  test(`${TOAST_SEC}초 뒤 사라지고 · 한 번에 하나 · 밀려난 것은 그때 진짜로 지워요`, async ({ page }) => {
    await open(page, "toast");
    await page.getByRole("button", { name: "알림 하나" }).click();
    const toast = page.getByTestId("toast");
    await expect(toast).toHaveText("저장했어요 · 홈에 바로 적용돼요");
    await expect(toast).toBeHidden({ timeout: TOAST_SEC * 1000 + 1500 });

    await page.getByRole("button", { name: "되돌리기 있는 알림" }).click();
    await page.getByRole("button", { name: "되돌리기 있는 알림" }).click();
    await expect(page.getByTestId("toast")).toHaveCount(1);
    await expect(page.getByTestId("toast-log")).toContainText("예시 1번 — 알림이 사라져서 진짜로 지움");
    await page.getByRole("button", { name: "되돌리기", exact: true }).click();
    await expect(page.getByTestId("toast-log")).toContainText("예시 2번 — 되돌림(지우지 않음)");
  });

  test("폰에서는 화면 아래에 떠도 옆으로 넘치지 않아요", async ({ page }, info) => {
    test.skip(info.project.name !== "mobile");
    await open(page, "toast");
    await page.getByRole("button", { name: "되돌리기 있는 알림" }).click();
    const box = (await page.getByTestId("toast").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(box.y + box.height).toBeGreaterThan(844 - 120);
    expect(await smallTargets(page)).toEqual([]);
  });
});

test.describe("창", () => {
  test("Esc · 바깥 누르기 · [취소]로 닫히고, 쓰던 내용이 있으면 바깥을 눌러도 안 닫혀요", async ({ page }) => {
    await open(page, "toast");
    const opener = page.getByRole("button", { name: "가운데 창 열기" });
    const dlg = page.getByTestId("demo-dialog");

    await opener.click();
    await expect(dlg).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dlg).toBeHidden();
    await expect(opener).toBeFocused(); // 초점이 연 버튼으로 돌아옴

    await opener.click();
    await page.mouse.click(4, 4); // 바깥(어두운 바탕)
    await expect(dlg).toBeHidden();

    await opener.click();
    await dlg.getByLabel("예시 칸").fill("쓰던 내용");
    await page.mouse.click(4, 4);
    await expect(dlg).toBeVisible();
    // 열려 있는 동안 Tab을 여러 번 눌러도 초점이 창 안에
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab");
      expect(await dlg.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    }
    await dlg.getByRole("button", { name: "취소" }).click();
    await expect(dlg).toBeHidden();
  });

  test("PC는 누른 버튼 아래 작은 창 · 폰은 아래에서 올라오는 창", async ({ page }, info) => {
    await open(page, "toast");
    const btn = page.getByRole("button", { name: "누른 버튼 아래 작은 창" });
    await btn.click();
    const dlg = page.getByTestId("demo-small");
    await expect(dlg).toBeVisible();
    const b = (await btn.boundingBox())!;
    const d = (await dlg.boundingBox())!;
    if (info.project.name === "mobile") {
      expect(Math.round(d.y + d.height)).toBeGreaterThanOrEqual(843); // 화면 맨 아래에 붙음
      expect(Math.round(d.width)).toBe(390);
    } else {
      expect(d.y).toBeGreaterThanOrEqual(b.y + b.height); // 버튼 바로 아래
      expect(d.y - (b.y + b.height)).toBeLessThan(20);
    }
    await expect(dlg).toHaveAttribute("role", "alertdialog");
    await page.keyboard.press("Escape");
    await expect(dlg).toBeHidden();
  });
});

test("창이 열리는 동안 안쪽에 스크롤 막대가 생기지 않아요(움직이는 동안에도 · 확인 2026-12-01)", async ({ page }) => {
  await open(page, "toast");
  for (const [btn, id] of [
    ["가운데 창 열기", "demo-dialog"],
    ["누른 버튼 아래 작은 창", "demo-small"],
  ] as const) {
    await page.getByRole("button", { name: btn }).click();
    for (let i = 0; i < 6; i++) {
      const [sh, ch] = await page.getByTestId(id).evaluate((d) => [d.scrollHeight, d.clientHeight]);
      expect(sh, `${id} ${i * 50}ms`).toBeLessThanOrEqual(ch);
      await page.waitForTimeout(50);
    }
    await page.keyboard.press("Escape");
  }
});

test.describe("지우기 세 갈래", () => {
  test("가. 고른 글을 휴지통으로 → 다 지우면 빈 화면 → [되돌리기]로 그대로 돌아와요", async ({ page }) => {
    await open(page, "delete");
    await become(page, "주인");
    await page.getByRole("group", { name: "게시판" }).getByRole("button", { name: "세션" }).click();
    const rows = page.getByTestId("trash-rows");
    await expect(rows.getByRole("checkbox").first()).toBeVisible();
    const n = await rows.getByRole("checkbox").count();
    for (const box of await rows.getByRole("checkbox").all()) await box.check();
    await page.getByRole("button", { name: `고른 ${n}개 삭제` }).click();
    const ask = page.getByTestId("ask-delete");
    await expect(ask).toContainText("정말 삭제할까요?");
    await expect(ask).toContainText("휴지통에서 30일 동안 되살릴 수 있어요.");
    await ask.getByRole("button", { name: "삭제" }).click();
    await expect(page.getByTestId("toast")).toContainText(`${n}개를 휴지통으로 옮겼어요`);
    await expect(page.getByTestId("empty")).toContainText("아직 세션이 없어요.");
    await expect(page.getByTestId("trash-total")).toHaveText("전체 0");
    await page.getByRole("button", { name: "되돌리기", exact: true }).click();
    await expect(rows.getByRole("checkbox")).toHaveCount(n);
  });

  test("가. 한 줄의 [삭제]는 묻고, [취소]하면 아무 일도 없어요", async ({ page }) => {
    await open(page, "delete");
    await become(page, "멤버 2");
    const before = await page.getByTestId("trash-total").innerText();
    const del = page.getByTestId("trash-rows").getByRole("button", { name: "삭제", exact: true }).first();
    await del.click();
    const ask = page.getByTestId("ask-delete");
    await expect(ask).toContainText("이 글과 댓글이 지워져요.");
    await ask.getByRole("button", { name: "취소" }).click();
    await expect(ask).toBeHidden();
    await expect(page.getByTestId("trash-total")).toHaveText(before);
  });

  test("나. 작은 것은 알림이 떠 있는 동안 숨기기만 하고, 사라지면 진짜로 지워요", async ({ page }) => {
    await open(page, "delete");
    const soft = page.getByTestId("soft-rows");
    await soft.getByRole("listitem").filter({ hasText: "정기 모임" }).getByRole("button", { name: "빼기" }).click();
    await page.getByTestId("ask-delete").getByRole("button", { name: "빼기" }).click();
    await expect(soft).not.toContainText("정기 모임");
    await expect(page.getByTestId("toast")).toContainText("정기 모임을 뺐어요");
    await page.getByRole("button", { name: "되돌리기", exact: true }).click();
    await expect(soft).toContainText("정기 모임");
    await expect(page.getByTestId("soft-log")).toContainText("아직 진짜로 지운 것이 없어요.");

    await soft.getByRole("listitem").filter({ hasText: "여행 계획" }).getByRole("button", { name: "빼기" }).click();
    await page.getByTestId("ask-delete").getByRole("button", { name: "빼기" }).click();
    await expect(page.getByTestId("soft-log")).toContainText("진짜로 지움: 여행 계획", { timeout: TOAST_SEC * 1000 + 2000 });
  });

  test("다. 위험한 것은 글자를 그대로 써야 눌려요 · 알림에 [되돌리기]가 없어요", async ({ page }) => {
    await open(page, "delete");
    await page.getByRole("button", { name: "글자를 써야 하는 창 (예시)" }).click();
    const ask = page.getByTestId("ask-delete");
    await expect(ask).toContainText("되돌릴 수 없어요.");
    const go = ask.getByRole("button", { name: "비우기" });
    await expect(go).toBeDisabled();
    await ask.getByRole("textbox").fill("비우");
    await expect(go).toBeDisabled();
    await ask.getByRole("textbox").fill("비우기");
    await go.click();
    await expect(page.getByTestId("toast")).toContainText("휴지통을 비웠어요");
    await expect(page.getByRole("button", { name: "되돌리기", exact: true })).toHaveCount(0);
  });

  test("다. 휴지통의 게시판 줄 [영구 삭제]는 공동 작성자에게 안 보여요(X1-11)", async ({ page }) => {
    await open(page, "delete");
    await become(page, "공동 작성자");
    const row = page.getByTestId("hard-rows").getByRole("listitem").filter({ hasText: "옛 게시판" });
    await expect(row).toBeVisible();
    await expect(row.getByRole("button", { name: "영구 삭제" })).toHaveCount(0);
    await become(page, "주인");
    await expect(row.getByRole("button", { name: "영구 삭제" })).toBeVisible();
  });
});

test.describe("보이되 막힘", () => {
  test("흐리게 + 까닭 · 눌러도 일은 안 일어나고 같은 까닭이 알림으로", async ({ page }) => {
    await open(page, "blocked");
    const item = page.getByTestId("reason-list").getByRole("listitem").filter({ hasText: "대표 테마는 못 지워요" }).first();
    const btn = item.getByRole("button", { name: "지우기" });
    await expect(btn).toHaveAttribute("aria-disabled", "true");
    await btn.click({ force: true }); // 흐린 버튼도 눌리기는 해요(까닭을 다시 알려 주려고)
    await expect(page.getByTestId("toast")).toHaveText("대표 테마는 못 지워요 · 먼저 다른 테마를 대표로 정해요");
  });

  test("같은 버튼이 사람마다: 손님 = 됨 / 멤버 = 안 보임(가입 신청) · 로그인 유지 없이 들어온 멤버 = 막힘(알림 켜기)", async ({ page }) => {
    await open(page, "blocked");
    await expect(page.getByTestId("ans-join").getByRole("button", { name: "가입 신청" })).not.toHaveAttribute("aria-disabled", "true");
    await expect(page.getByTestId("ans-push").getByRole("button")).toHaveCount(0);
    await become(page, "멤버 2");
    await expect(page.getByTestId("ans-join").getByRole("button")).toHaveCount(0);
    await expect(page.getByTestId("ans-push").getByRole("button", { name: "알림 켜기" })).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByTestId("ans-push")).toContainText("이 기기에서 로그인 유지");
  });
});

test.describe("못 들어가는 화면", () => {
  test("보는 사람에 맞게: 손님 = 로그인 안내 / 멤버 = 권한 없음", async ({ page }) => {
    await open(page, "gate");
    const gate = page.getByTestId("gate");
    await expect(gate).toContainText("멤버에게만 보이는 글이에요");
    await expect(gate.getByRole("link", { name: "로그인" })).toHaveAttribute("href", /^\/login\?next=%2Fdev%2Fparts/);
    await expect(gate.getByRole("link", { name: "가입 신청" })).toHaveAttribute("href", "/join");
    await become(page, "멤버 2");
    await expect(gate).toContainText("볼 수 있는 권한이 없어요");
    await expect(gate.getByRole("link", { name: "홈으로" })).toHaveAttribute("href", "/");
  });

  test("승인 대기의 [신청 취소]: 묻고 → 계정이 지워지고 손님이 돼요", async ({ page }) => {
    await open(page, "gate");
    await become(page, "승인 대기");
    await page.getByRole("button", { name: "⑥ 제어판 · 승인 대기" }).click();
    await page.getByTestId("gate").getByRole("button", { name: "신청 취소" }).click();
    const ask = page.getByTestId("ask-delete");
    await expect(ask).toContainText("가입 신청을 취소할까요?");
    await ask.getByRole("button", { name: "신청 취소" }).click();
    await expect(page.getByTestId("toast")).toContainText("가입 신청을 취소했어요");
    await expect(page.getByTestId("parts-viewer")).toContainText("손님");
  });

  test("없는 주소는 \"글을 찾을 수 없어요\" — 남의 비공개 글 화면과 같아요", async ({ page }) => {
    const res = await page.goto("/no-such-page");
    expect(res?.status()).toBe(404);
    const text = (await page.getByTestId("gate").innerText()).trim();
    expect(text).toContain("글을 찾을 수 없어요");
    expect(text).toContain("지워졌거나 볼 수 없는 글이에요.");
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });
});

test("저장 줄: 바꾸면 \"바뀐 곳 N개\" · 고칠 곳이 있으면 저장이 막히고 · 저장하면 알림", async ({ page }) => {
  await open(page, "save");
  const bar = page.getByTestId("savebar");
  await expect(bar).toContainText("바뀐 것 없음");
  await expect(bar.getByRole("button", { name: "저장" })).toBeDisabled();
  const name = page.getByLabel(/홈 이름/);
  await name.fill("");
  await expect(bar).toContainText("바뀐 곳 1개 · 저장 전이에요");
  await expect(bar.getByRole("button", { name: "저장" })).toBeDisabled();
  await bar.getByRole("button", { name: /고칠 곳: 홈 이름이 비었어요/ }).click();
  await expect(name).toBeFocused();
  await name.fill("새 이름");
  await bar.getByRole("button", { name: "저장" }).click();
  await expect(page.getByTestId("toast")).toHaveText("저장했어요 · 홈에 바로 적용돼요");
  await expect(page.getByTestId("saved-now")).toContainText("새 이름");
  await expect(bar).toContainText("바뀐 것 없음");
});

test("조사: 받침에 맞춰 하나만", async ({ page }) => {
  await open(page, "josa");
  await page.getByTestId("josa-input").fill("작업실");
  const t = page.getByTestId("josa-table");
  await expect(t).toContainText("작업실을");
  await expect(t).toContainText("작업실로");
  await expect(t).not.toContainText("(으)");
});
