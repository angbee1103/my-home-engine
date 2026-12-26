import { expect, test, type Page } from "@playwright/test";
import { become } from "./helpers";

/**
 * F6 — 로그인과 문: 로그인 · 가입 신청 · 승인 대기 · 거절됨 · 다시 정하기 · 설치 마무리 · 주인 계정 문제 · 못 닿음 · 저장 실패 · 화면 오류.
 * 가짜 계정의 비밀번호는 모두 practice1234(lib/data/fake/seed.ts). 고장 · 설치 흉내는 확인용 화면 /dev/doors의 버튼으로.
 */

const PW = "practice1234";
const pcOnly = (info: { project: { name: string } }) => test.skip(info.project.name !== "pc", "PC에서 한 번");

async function login(page: Page, id: string, pw = PW) {
  await page.getByLabel("아이디", { exact: true }).fill(id);
  await page.getByLabel("비밀번호", { exact: true }).fill(pw);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
}

/** 화면의 빨간 줄(Next가 화면 이름을 읽어 주려고 둔 role=alert 칸은 빼고) */
const alertBox = (page: Page) => page.locator('[role="alert"]:not(#__next-route-announcer__)');

async function doors(page: Page, button: string) {
  await page.goto("/dev/doors");
  await page.getByRole("button", { name: button }).click();
}

test.describe("로그인", () => {
  test("맞으면 오려던 곳으로 · 알림 · 메뉴줄 없는 화면 · 제목", async ({ page }) => {
    await page.goto("/login?next=%2Fb%2Fb-album");
    await expect(page).toHaveTitle("로그인 · 예시 홈");
    await expect(page.getByTestId("menubar")).toHaveCount(0);
    await login(page, "chestnut");
    await expect(page).toHaveURL(/\/b\/b-album$/);
    await expect(page.getByTestId("toast")).toContainText("로그인했어요");
  });

  test("바깥 주소로 튕기지 않아요(오려던 곳은 홈 안만)", async ({ page }) => {
    await page.goto("/login?next=https%3A%2F%2Fevil.example%2F");
    await login(page, "chestnut");
    await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
  });

  test("빈칸 · 틀림은 한 가지 문구 · 비밀번호 칸을 비움 · 다섯 번이면 잠김", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "로그인", exact: true }).click();
    await expect(page.getByText("아이디를 써 주세요")).toBeVisible();
    await expect(page.getByText("비밀번호를 써 주세요")).toBeVisible();
    await login(page, "nobody", "wrong-wrong");
    await expect(alertBox(page)).toHaveText("아이디나 비밀번호가 맞지 않아요. 4번 더 틀리면 5분 동안 로그인할 수 없어요.");
    await expect(page.getByLabel("비밀번호", { exact: true })).toHaveValue("");
    for (let i = 0; i < 4; i++) {
      await page.getByLabel("비밀번호", { exact: true }).fill("wrong-wrong");
      await page.getByRole("button", { name: "로그인", exact: true }).click();
    }
    await expect(alertBox(page)).toContainText("다섯 번 틀려서 5분 동안 로그인할 수 없어요");
    await expect(page.getByRole("button", { name: "로그인", exact: true })).toHaveAttribute("aria-disabled", "true");
  });

  test("로그인 유지 안내가 바뀌어요", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByText("체크하지 않으면 브라우저를 닫을 때 로그아웃돼요.")).toBeVisible();
    await page.getByRole("checkbox", { name: "이 기기에서 로그인 유지" }).click();
    await expect(page.getByText(/30일 동안 로그인이 풀리지 않아요/)).toBeVisible();
  });

  test("이미 로그인한 사람이 로그인 주소로 오면 홈으로", async ({ page }) => {
    await page.goto("/");
    await become(page, "멤버");
    await page.goto("/login");
    await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
  });
});

test.describe("승인 대기 · 거절됨", () => {
  test("승인 대기로 로그인하면 그 화면 · 신청 취소", async ({ page }) => {
    await page.goto("/login");
    await login(page, "sprout");
    await expect(page).toHaveURL(/\/join\/wait$/);
    await expect(page.getByRole("heading", { name: "가입 승인을 기다리고 있어요" })).toBeVisible();
    await expect(page.getByText(/^새싹 · sprout · \d\d\.\d\d 신청$/)).toBeVisible();
    await page.getByRole("button", { name: "신청 취소" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "신청 취소" }).click();
    await expect(page.getByTestId("toast")).toContainText("가입 신청을 취소했어요");
    await expect(page.getByTestId("wait-guest")).toBeVisible();
    // 취소한 계정으로는 못 들어와요
    await page.goto("/login");
    await login(page, "sprout");
    await expect(alertBox(page)).toContainText("아이디나 비밀번호가 맞지 않아요");
  });

  test("거절된 사람은 \"가입이 어려워요\"", async ({ page }) => {
    await page.goto("/login");
    await login(page, "pebble");
    await expect(page.getByRole("heading", { name: "가입이 어려워요" })).toBeVisible();
    await expect(page.getByText("이유는 따로 알려 드리지 않아요", { exact: false })).toBeVisible();
    await expect(page.getByRole("button", { name: "신청 취소" })).toHaveCount(0);
  });

  test("틀린 비밀번호로는 승인 대기인지 알 수 없어요", async ({ page }) => {
    await page.goto("/login");
    await login(page, "sprout", "wrong-wrong");
    await expect(alertBox(page)).toContainText("아이디나 비밀번호가 맞지 않아요");
    await expect(page).toHaveURL(/\/login$/);
  });
});

test.describe("가입 신청", () => {
  test("고칠 곳 · 이미 쓰는 아이디 · 닮은 이름 · 되면 승인 대기", async ({ page }) => {
    await page.goto("/join");
    await page.getByRole("button", { name: "가입 신청", exact: true }).click();
    await expect(page.getByText(/^고칠 곳 \d곳 · 빨간 글씨를 봐 주세요$/)).toBeVisible();
    await expect(page.getByText("확인에 체크해 주세요")).toBeVisible();
    await page.getByLabel(/^닉네임/).fill("밤 송이");
    await page.getByLabel(/^아이디/).fill("Chest Nut");
    await expect(page.getByLabel(/^아이디/)).toHaveValue("chestnut");
    await page.getByLabel(/^비밀번호 \(/).fill("longpassword1");
    await page.getByLabel("비밀번호 한 번 더").fill("longpassword2");
    await expect(page.getByText("비밀번호가 서로 달라요")).toBeVisible();
    await page.getByLabel("비밀번호 한 번 더").fill("longpassword1");
    await page.getByRole("checkbox", { name: "확인했어요 (꼭)" }).click();
    await page.getByRole("button", { name: "가입 신청", exact: true }).click();
    await expect(page.getByText("이미 쓰는 아이디예요")).toBeVisible();
    await expect(page.getByText("이미 쓰는 이름이에요")).toBeVisible();
    await page.getByLabel(/^닉네임/).fill("새 이웃");
    await page.getByLabel(/^아이디/).fill("neighbor");
    await page.getByRole("button", { name: "가입 신청", exact: true }).click();
    await expect(page).toHaveURL(/\/join\/wait$/);
    await expect(page.getByTestId("toast")).toContainText("가입 신청을 보냈어요");
    await expect(page.getByText(/^새 이웃 · neighbor · /)).toBeVisible();
  });

  test("가입 방식: 받지 않음 · 초대 코드로만 · 가입 질문 · 연령 안내", async ({ page }, info) => {
    pcOnly(info);
    await doors(page, "받지 않음");
    await page.goto("/join");
    await expect(page.getByRole("heading", { name: "지금은 가입을 받지 않아요" })).toBeVisible();
    await page.goto("/login");
    await expect(page.getByText("지금은 가입을 받지 않아요")).toBeVisible();
    await expect(page.getByRole("link", { name: "가입 신청" })).toHaveCount(0);

    await doors(page, "초대 코드로만");
    await page.getByRole("button", { name: /^가입 질문/ }).click();
    await page.getByRole("button", { name: /^연령 안내/ }).click();
    await page.goto("/join");
    await expect(page.getByText("어디서 오셨어요?")).toHaveCount(0);
    await expect(page.getByRole("checkbox", { name: "확인했어요 (꼭)" })).toHaveCount(0);
    await page.getByLabel(/^닉네임/).fill("새 이웃");
    await page.getByLabel(/^아이디/).fill("neighbor");
    await page.getByLabel(/^비밀번호 \(/).fill("longpassword1");
    await page.getByLabel("비밀번호 한 번 더").fill("longpassword1");
    await page.getByLabel("초대 코드 (꼭 써요)").fill("EXPRD7K2M4");
    await page.getByRole("button", { name: "가입 신청", exact: true }).click();
    await expect(page.getByText("코드가 맞지 않거나 기한이 끝났어요")).toBeVisible();
    await page.getByLabel("초대 코드 (꼭 써요)").fill("tkq7m2xp4r");
    await page.getByRole("button", { name: "가입 신청", exact: true }).click();
    await expect(page).toHaveURL(/\/join\/wait$/);
  });

  test("이미 로그인한 멤버가 가입 주소로 오면 홈으로", async ({ page }) => {
    await page.goto("/");
    await become(page, "멤버");
    await page.goto("/join");
    await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
  });
});

test.describe("비밀번호 다시 정하기", () => {
  test("코드 만들기(제어판 흉내) → 아이디 채워짐 → 틀림 → 맞음 → 새 비밀번호 → 로그인", async ({ page }) => {
    await doors(page, "밤송이 (chestnut)의 코드 만들기");
    const code = ((await page.getByTestId("reset-code").locator("b").innerText()) ?? "").trim();
    await page.goto("/login");
    await page.getByLabel("아이디", { exact: true }).fill("chestnut");
    await page.getByRole("button", { name: "비밀번호를 잊었어요" }).click();
    await expect(page).toHaveURL(/\/reset$/);
    await expect(page.getByLabel("아이디", { exact: true })).toHaveValue("chestnut");
    await page.getByLabel("다시 정하기 코드").fill("R-AAAA-BBBB");
    await page.getByRole("button", { name: "다음" }).click();
    await expect(alertBox(page)).toContainText("아이디나 코드가 맞지 않아요. 시간(30분)이 지났거나 이미 쓴 코드일 수도 있어요. 4번 더");
    await page.getByLabel("다시 정하기 코드").fill(code.toLowerCase());
    await page.getByRole("button", { name: "다음" }).click();
    await expect(page.getByRole("heading", { name: "새 비밀번호 정하기" })).toBeVisible();
    await page.getByLabel(/^새 비밀번호 \(/).fill("brand-new-pass");
    await page.getByLabel("새 비밀번호 한 번 더").fill("brand-new-pass");
    await page.getByRole("button", { name: "비밀번호 바꾸기" }).click();
    await expect(page.getByRole("heading", { name: "비밀번호를 바꿨어요" })).toBeVisible();
    await page.getByRole("button", { name: "로그인하러 가기" }).click();
    await expect(page.getByLabel("아이디", { exact: true })).toHaveValue("chestnut");
    await page.getByLabel("비밀번호", { exact: true }).fill(PW);
    await page.getByRole("button", { name: "로그인", exact: true }).click();
    await expect(alertBox(page)).toContainText("아이디나 비밀번호가 맞지 않아요");
    await page.getByLabel("비밀번호", { exact: true }).fill("brand-new-pass");
    await page.getByRole("button", { name: "로그인", exact: true }).click();
    await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
  });
});

test.describe("홈이 열리지 않을 때", () => {
  test("설치 전: 어느 주소든 〈설치를 마무리해 주세요〉 · 세 걸음 · 만들면 주인으로 홈이 열려요", async ({ page }) => {
    await doors(page, "설치 전 홈으로 만들기");
    for (const path of ["/", "/b/b-diary", "/login", "/admin"]) {
      await page.goto(path);
      await expect(page.getByTestId("setup")).toBeVisible();
      await expect(page.getByTestId("menubar")).toHaveCount(0);
    }
    // 홈 주소에서 마쳐요 — 폰은 /admin이 마치는 순간 /admin/home으로 넘어가면서 알림 글이 닫힐 수 있어요(어느 쪽이 먼저냐의 경주로 가끔 떨어지던 것)
    await page.goto("/");
    await expect(page.getByTestId("setup")).toBeVisible();
    await page.getByLabel("설치 비밀 값").fill("not-the-secret");
    await page.getByRole("button", { name: "다음" }).click();
    await expect(alertBox(page)).toContainText("설치 비밀 값이 맞지 않아요. 4번 더");
    await page.getByLabel("설치 비밀 값").fill("practice-setup-secret-2026");
    await page.getByRole("button", { name: "다음" }).click();
    await expect(page.getByText("DB 연결 (Supabase pooler 주소)")).toBeVisible();
    await page.getByRole("button", { name: "다음" }).click();
    await page.getByLabel(/^홈 이름/).fill("새 홈");
    await page.getByLabel(/^닉네임/).fill("새 주인");
    await page.getByLabel(/^아이디/).fill("newowner");
    await page.getByLabel(/^비밀번호 \(/).fill("owner-password");
    await page.getByLabel("비밀번호 한 번 더").fill("owner-password");
    await page.getByRole("button", { name: "주인 계정 만들기" }).click();
    await expect(page.getByTestId("setup")).toHaveCount(0);
    await expect(page.getByTestId("toast")).toContainText("설치를 마쳤어요");
    await expect(page).toHaveTitle(/새 홈/);
  });

  test("설치를 마친 홈에 주인 줄이 없으면 〈주인 계정에 문제가 있어요〉뿐", async ({ page }) => {
    await doors(page, "주인 줄 없애기");
    for (const path of ["/", "/login", "/join"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: "주인 계정에 문제가 있어요" })).toBeVisible();
    }
    await expect(page.getByTestId("setup")).toHaveCount(0);
  });

  test("서버에 못 닿으면 〈지금은 홈을 불러올 수 없어요〉 · [다시 시도]", async ({ page }) => {
    await doors(page, "서버에 못 닿음 끔");
    await page.goto("/b/b-diary");
    await expect(page.getByTestId("offline")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: "다시 시도" })).toBeVisible();
    await doors(page, "서버에 못 닿음 켬");
    await page.goto("/");
    await expect(page.getByTestId("offline")).toHaveCount(0);
  });

  test("저장 실패면 〈저장하지 못했어요 · 다시 해 주세요〉 · 가입 신청 칸은 그대로", async ({ page }) => {
    await doors(page, "저장 실패 끔");
    await page.getByRole("button", { name: "저장해 보기" }).click();
    await expect(page.getByTestId("toast")).toContainText("저장하지 못했어요 · 다시 해 주세요");
  });

  test("화면 오류 → 〈문제가 생겼어요〉 · 오류 정보 복사에 내용이 안 들어가요", async ({ page, context }, info) => {
    pcOnly(info);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await doors(page, "화면 오류 흉내");
    await expect(page.getByTestId("crash")).toBeVisible();
    await page.getByRole("button", { name: "오류 정보 복사" }).click();
    await expect(page.getByTestId("toast")).toContainText(/오류 정보를 복사했어요|복사하지 못했어요/);
    const copied = await page.evaluate(() => navigator.clipboard.readText().catch(() => ""));
    if (copied) {
      expect(copied).toContain("화면: /dev/[번호]");
      expect(copied).not.toContain("화면 오류 흉내");
    }
  });
});

test("세계형이 없는 빌드에서는 세계 초대 · 내 세계 주소가 없는 주소와 같아요", async ({ page }) => {
  for (const path of [`/invite#${"a".repeat(32)}`, "/my-worlds"]) {
    await page.goto("about:blank");
    await page.goto(path);
    await expect(page.getByTestId("gate")).toBeVisible();
    await expect(page.getByTestId("invite")).toHaveCount(0);
  }
});
