import { describe, expect, it } from "vitest";
import { amzDate, encodePath, presignUrl, sha256Hex, signHeaders, verifyPresigned, type Creds } from "@/lib/server/storage/sigv4";

/**
 * 저장소 서명(SigV4)이 AWS가 공개한 정답 예시와 같은지(D10-B5).
 * 예시 값은 AWS S3 문서 "Signature Version 4 — Examples"(머리말 서명 · 쿼리 서명)에 실린 그대로예요.
 * 열쇠는 문서의 예시 열쇠라 진짜 열쇠가 아니에요.
 */
const AWS: Creds = { accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", region: "us-east-1", service: "s3" };
const DAY = new Date("2013-05-24T00:00:00Z");
const BASE = "https://examplebucket.s3.amazonaws.com";
const sigOf = (auth: string) => /Signature=([0-9a-f]{64})/.exec(auth)?.[1];

describe("SigV4 — AWS 정답 예시", () => {
  it("날짜 모양 · 길 인코딩", () => {
    expect(amzDate(DAY)).toBe("20130524T000000Z");
    expect(encodePath("/test$file.text")).toBe("/test%24file.text");
    expect(encodePath("/a b/한/c~d")).toBe("/a%20b/%ED%95%9C/c~d");
  });

  it("GET Object(Range 머리말) — 서명이 문서 값과 같음", () => {
    const { headers } = signHeaders(AWS, { method: "GET", base: BASE, path: "/test.txt", headers: { range: "bytes=0-9" }, payloadHash: sha256Hex(""), date: DAY });
    expect(sigOf(headers.authorization!)).toBe("f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41");
    expect(headers.authorization).toContain("SignedHeaders=host;range;x-amz-content-sha256;x-amz-date");
  });

  it("PUT Object(몸 · 날짜 · 저장 등급 머리말 · $가 든 자리) — 서명이 문서 값과 같음", () => {
    const body = "Welcome to Amazon S3.";
    const { headers, url } = signHeaders(AWS, {
      method: "PUT",
      base: BASE,
      path: "/test$file.text",
      headers: { date: "Fri, 24 May 2013 00:00:00 GMT", "x-amz-storage-class": "REDUCED_REDUNDANCY" },
      payloadHash: sha256Hex(body),
      date: DAY,
    });
    expect(headers["x-amz-content-sha256"]).toBe("44ce7dd67c959e0d3524ffac1771dfbba87d2b6b4b4e99e42034a8b803f8b072");
    expect(sigOf(headers.authorization!)).toBe("98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd");
    expect(url).toBe(`${BASE}/test%24file.text`);
  });

  it("잠깐 쓰는 주소(GET · 하루) — 서명이 문서 값과 같음", () => {
    const url = presignUrl(AWS, { method: "GET", base: BASE, path: "/test.txt", date: DAY, expires: 86400 });
    expect(url).toBe(
      `${BASE}/test.txt?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request&X-Amz-Date=20130524T000000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host&X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404`,
    );
  });
});

describe("SigV4 — 잠깐 쓰는 주소 확인(시험용 저장소가 쓰는 흉내)", () => {
  const c: Creds = { accessKeyId: "test-key", secretAccessKey: "test-secret", region: "auto", service: "s3" };
  const now = new Date("2026-12-10T10:00:00Z");
  const put = presignUrl(c, { method: "PUT", base: "https://store.test", path: "/priv/tmp/abc", date: now, expires: 600, headers: { "content-type": "image/png", "content-length": "1234" } });

  it("묶은 머리말이 같으면 됨 · 다르면(크기 · 종류) 안 됨 · 다른 방법 · 다른 자리도 안 됨", () => {
    expect(verifyPresigned(c, { method: "PUT", url: put, headers: { "content-type": "image/png", "content-length": "1234" }, now })).toBe("ok");
    expect(verifyPresigned(c, { method: "PUT", url: put, headers: { "content-type": "image/png", "content-length": "9999" }, now })).toBe("bad");
    expect(verifyPresigned(c, { method: "PUT", url: put, headers: { "content-type": "text/html", "content-length": "1234" }, now })).toBe("bad");
    expect(verifyPresigned(c, { method: "PUT", url: put, headers: { "content-length": "1234" }, now })).toBe("bad");
    expect(verifyPresigned(c, { method: "GET", url: put, headers: { "content-type": "image/png", "content-length": "1234" }, now })).toBe("bad");
    expect(verifyPresigned(c, { method: "PUT", url: put.replace("/tmp/abc", "/tmp/abd"), headers: { "content-type": "image/png", "content-length": "1234" }, now })).toBe("bad");
  });

  it("끝나는 때가 지나면 안 됨 · 서명을 바꾸면 안 됨 · 다른 열쇠로 만든 주소도 안 됨", () => {
    expect(verifyPresigned(c, { method: "PUT", url: put, headers: { "content-type": "image/png", "content-length": "1234" }, now: new Date(now.getTime() + 601_000) })).toBe("expired");
    const tampered = put.replace(/X-Amz-Signature=([0-9a-f])/, (_, ch: string) => `X-Amz-Signature=${ch === "0" ? "1" : "0"}`);
    expect(verifyPresigned(c, { method: "PUT", url: tampered, headers: { "content-type": "image/png", "content-length": "1234" }, now })).toBe("bad");
    const other = presignUrl({ ...c, secretAccessKey: "other" }, { method: "GET", base: "https://store.test", path: "/priv/f/x/orig.png", date: now, expires: 60 });
    expect(verifyPresigned(c, { method: "GET", url: other, headers: {}, now })).toBe("bad");
  });

  it("같은 때 · 같은 자리 = 글자까지 같은 주소(브라우저가 다시 받지 않게 — R9)", () => {
    const a = presignUrl(c, { method: "GET", base: "https://store.test", path: "/priv/f/x/view.webp", date: now, expires: 3600 });
    const b = presignUrl(c, { method: "GET", base: "https://store.test", path: "/priv/f/x/view.webp", date: now, expires: 3600 });
    expect(a).toBe(b);
    expect(a).not.toContain("test-secret");
  });
});
