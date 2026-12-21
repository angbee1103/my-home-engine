import { describe, expect, it } from "vitest";
import { r2Store } from "@/lib/server/storage/r2";
import { sha256Hex, signHeaders, type Creds } from "@/lib/server/storage/sigv4";

/**
 * 저장소 길(lib/server/storage/r2.ts)을 **진짜 S3 꼴 저장소**에 HTTP로 해 봐요(D10-B5 · 실험 17 · 19의 앞 단계).
 *
 * - S3_TEST_ENDPOINT가 있을 때만 돌아요: 자동 시험 = MinIO(서명 · 끝나는 때 · 묶은 머리말을 엄격히 봐요 — S3_TEST_STRICT=1),
 *   작업 공간 = moto(서명을 덜 따져서 엄격한 줄은 건너뛰어요). 진짜 R2에서 같은지는 시험용 홈에서 봐요.
 * - 통 둘은 시험이 만들어요(이름에 시각을 붙여 겹치지 않게). 시험용 열쇠예요(진짜 열쇠 아님).
 */
const ENDPOINT = process.env.S3_TEST_ENDPOINT ?? "";
const STRICT = process.env.S3_TEST_STRICT === "1";
const creds: Creds = { accessKeyId: process.env.S3_TEST_KEY ?? "testkey", secretAccessKey: process.env.S3_TEST_SECRET ?? "testsecret", region: process.env.S3_TEST_REGION ?? "us-east-1", service: "s3" };
const stamp = Date.now().toString(36);
const buckets = { pub: `v2pub-${stamp}`, priv: `v2priv-${stamp}` };

async function makeBucket(name: string) {
  const { url, headers } = signHeaders(creds, { method: "PUT", base: ENDPOINT, path: `/${name}`, payloadHash: sha256Hex(""), date: new Date() });
  const res = await fetch(url, { method: "PUT", headers });
  expect([200, 409], await res.text()).toContain(res.status);
}

describe.runIf(!!ENDPOINT)("저장소 길 — S3 꼴 저장소에 HTTP로", () => {
  const store = r2Store({ endpoint: ENDPOINT, creds, buckets, publicBase: null });

  it("통 만들기 · 쓰기 · 읽기 · 베끼기(통을 건너) · 목록 · 지우기", async () => {
    await makeBucket(buckets.pub);
    await makeBucket(buckets.priv);
    const body = new TextEncoder().encode("hello 그림");
    await store.put("priv", "f/abc/orig.png", body, { type: "image/png", disposition: `attachment; filename*=UTF-8''${encodeURIComponent("여행.png")}` });
    const got = await store.get("priv", "f/abc/orig.png", 1000);
    expect(new TextDecoder().decode(got!.bytes)).toBe("hello 그림");
    expect(got!.type).toBe("image/png");
    expect(await store.get("priv", "f/abc/orig.png", 3)).toBeNull(); // 끝보다 크면 받다가 멈춤
    expect(await store.get("priv", "f/nothing", 1000)).toBeNull();
    await store.copy({ bucket: "priv", key: "f/abc/orig.png" }, { bucket: "pub", key: "d/abc/orig.png" });
    expect(new TextDecoder().decode((await store.get("pub", "d/abc/orig.png", 1000))!.bytes)).toBe("hello 그림");
    expect(await store.list("priv", "f/abc/", 10)).toEqual(["f/abc/orig.png"]);
    await store.remove("priv", ["f/abc/orig.png", "f/never-was"]);
    expect(await store.list("priv", "f/", 10)).toEqual([]);
  });

  it("잠깐 쓰는 주소: 올리기(종류 · 크기를 묶음) → 받기", async () => {
    const body = new Uint8Array([1, 2, 3, 4, 5]);
    const put = store.presignPut("priv", "tmp/up1", { type: "image/png", bytes: body.length, ttlSec: 600, date: new Date() });
    const ok = await fetch(put, { method: "PUT", headers: { "content-type": "image/png" }, body });
    expect(ok.status, await ok.text()).toBe(200);
    const get = store.presignGet("priv", "tmp/up1", { ttlSec: 600, date: new Date() });
    const res = await fetch(get);
    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(body);
  });

  it.runIf(STRICT)("(엄격한 저장소) 다른 종류 · 다른 크기 · 끝난 주소 · 바꾼 서명 = 거절", async () => {
    const body = new Uint8Array([1, 2, 3, 4, 5]);
    const put = store.presignPut("priv", "tmp/up2", { type: "image/png", bytes: body.length, ttlSec: 600, date: new Date() });
    expect((await fetch(put, { method: "PUT", headers: { "content-type": "text/html" }, body })).status).toBe(403);
    expect((await fetch(put, { method: "PUT", headers: { "content-type": "image/png" }, body: new Uint8Array(9) })).status).toBeGreaterThanOrEqual(400);
    const old = store.presignGet("priv", "tmp/up1", { ttlSec: 1, date: new Date(Date.now() - 60_000) });
    expect((await fetch(old)).status).toBe(403);
    const fresh = store.presignGet("priv", "tmp/up1", { ttlSec: 600, date: new Date() });
    const forged = fresh.replace(/X-Amz-Signature=([0-9a-f])/, (_, c: string) => `X-Amz-Signature=${c === "0" ? "1" : "0"}`);
    expect((await fetch(forged)).status).toBe(403);
    // 서명 없이 바로 받기(공개 통 설정이 없는 통)
    expect((await fetch(`${ENDPOINT}/${buckets.priv}/tmp/up1`)).status).toBe(403);
  });
});
