import { describe, expect, it } from "vitest";
import { cleanName, nameKey, sameName } from "@/lib/text/names";
import { browserKind, errorInfoText, routePattern } from "@/lib/shell/errorInfo";
import { joinErrors } from "@/components/login/JoinScreen";
import { checkLoginId, checkNickname, checkAccountPassword, checkHomeName } from "@/lib/data/validate";
import { LOGIN, RESET, SETUP } from "@/lib/text/login";
import { ENGINE_NAME, ENGINE_VERSION } from "@/lib/config/keys";

describe("이름 정리(X1-79)", () => {
  it("안 보이는 글자 · 빈칸을 정리해요", () => {
    expect(cleanName("  밤​송이  ")).toBe("밤송이");
    expect(cleanName("밤   송이")).toBe("밤 송이");
    expect(cleanName("‮솔방울‬")).toBe("솔방울");
    expect(cleanName("ＡＢＣ")).toBe("ABC"); // 전각 → 보통
  });
  it("닮은 글자 · 대소문자 · 빈칸은 같은 이름", () => {
    expect(sameName("Ari", "ari")).toBe(true);
    expect(sameName("Ari", "Аri")).toBe(true); // 키릴 А
    expect(sameName("Ari", "A r i")).toBe(true);
    expect(sameName("Ari", "Ar1")).toBe(true);
    expect(sameName("Moon", "M00n")).toBe(true);
    expect(sameName("밤송이", "밤송이2")).toBe(false);
    expect(nameKey("")).toBe("");
  });
});

describe("계정 칸 검사", () => {
  it("아이디 · 닉네임 · 비밀번호 · 홈 이름", () => {
    expect(checkLoginId(" ChestNut ")).toEqual({ ok: true, value: "chestnut" });
    expect(checkLoginId("abc").ok).toBe(false);
    expect(checkLoginId("한글아이디").ok).toBe(false);
    expect(checkNickname("​가​").ok).toBe(false); // 정리하면 한 글자
    expect(checkNickname(" 새 이웃 ")).toEqual({ ok: true, value: "새 이웃" });
    expect(checkAccountPassword("123456789").ok).toBe(false);
    expect(checkAccountPassword("1234567890").ok).toBe(true);
    expect(checkHomeName("   ").ok).toBe(false);
  });
  it("가입 화면이 미리 보는 고칠 곳(시안 joErrs)", () => {
    const f = { name: "", id: "", pw: "", pw2: "", code: "", ans: "", age: false };
    const o = { needCode: true, hasQ: true, hasAge: true };
    expect(Object.keys(joinErrors(f, o, false))).toEqual([]);
    expect(Object.keys(joinErrors(f, o, true)).sort()).toEqual(["age", "code", "id", "name", "pw", "pw2"].sort());
    expect(joinErrors({ ...f, id: "ab" }, o, false).id).toBe("4자 이상으로 정해 주세요 (지금 2자)");
    expect(joinErrors({ ...f, id: "a_b" }, o, false).id).toBe("영어 소문자와 숫자만 써요");
    expect(joinErrors({ ...f, pw: "abcdefghij", pw2: "x" }, o, false).pw2).toBe("비밀번호가 서로 달라요");
  });
});

describe("화면 글(숫자는 숫자 표에서)", () => {
  it("시안 글과 같아요", () => {
    expect(LOGIN.wrong(4)).toBe("아이디나 비밀번호가 맞지 않아요. 4번 더 틀리면 5분 동안 로그인할 수 없어요.");
    expect(LOGIN.locked.startsWith("다섯 번 틀려서 5분 동안 로그인할 수 없어요.")).toBe(true);
    expect(RESET.wrong(3)).toBe("아이디나 코드가 맞지 않아요. 시간(30분)이 지났거나 이미 쓴 코드일 수도 있어요. 3번 더 틀리면 5분 동안 쓸 수 없어요.");
    expect(RESET.locked).toBe("다섯 번 틀려서 5분 동안 코드를 쓸 수 없어요.");
    expect(SETUP.locked).toBe("다섯 번 틀려서 5분 동안 쓸 수 없어요.");
    expect(LOGIN.keepOn).toContain("30일");
  });
});

describe("오류 정보 복사(D8 7-4)", () => {
  it("주소는 번호를 뺀 틀만", () => {
    expect(routePattern("/")).toBe("/");
    expect(routePattern("/b/b-diary")).toBe("/b/[번호]");
    expect(routePattern("/b/b-diary/p-%EC%9D%BC%EA%B8%B0-all/edit?q=비밀")).toBe("/b/[번호]/[번호]/edit");
    expect(routePattern("/admin/me")).toBe("/admin/me");
    expect(routePattern("/admin/members")).toBe("/admin/[번호]");
    expect(routePattern("/something-secret/x")).toBe("/[주소]");
  });
  it("브라우저는 종류만", () => {
    expect(browserKind("Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0 Mobile Safari/537.36")).toBe("삼성 인터넷 · 모바일");
    expect(browserKind("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")).toBe("Safari · 모바일");
    expect(browserKind("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36")).toBe("Chrome · PC");
  });
  it("오류 글 · 글 번호 · 검색어 · 아이디는 안 들어가요", () => {
    const e = new TypeError("chestnut의 비밀번호 practice1234 · 글 p-일기-private");
    const text = errorInfoText({ error: e, pathname: "/b/b-diary/p-일기-private?q=비밀", ua: "Mozilla/5.0 Chrome/131.0", now: new Date("2026-12-01T10:00:00Z"), digest: "abc123" });
    expect(text).toBe([`엔진: ${ENGINE_NAME} ${ENGINE_VERSION}`, "때: 2026-12-01T10:00:00Z", "화면: /b/[번호]/[번호]", "오류: TypeError", "브라우저: Chrome · PC", "오류 번호: abc123"].join("\n"));
    for (const bad of ["chestnut", "practice1234", "p-일기", "비밀"]) expect(text).not.toContain(bad);
    const odd = new Error("x");
    odd.name = "이름 <script>";
    expect(errorInfoText({ error: odd, pathname: "/", ua: "" })).toContain("오류: Error");
  });
});
