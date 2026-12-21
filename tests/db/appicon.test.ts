import sharp from "sharp";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { APP_NAME_MAX } from "@/lib/config/limits";
import { APP_ICON_CACHE, appIconResponse, manifestApp } from "@/lib/server/appIcon";
import { connect } from "./helpers";
import { memoryStore } from "./memStore";

/**
 * 정답지 Z40 — 홈 화면 아이콘 길(/api/app-icon/<192.png · 512.png · maskable-512.png>) · 웹 앱 설명서의 이름(B13 · lib/server/appIcon.tsx).
 *
 * - 누구나 · 쿠키 없음 · 사람마다 다른 것 없음(CDN이 잠깐 들고 있어요)
 * - 그리는 것: 홈 공개 설정이 가리키는 **꾸밈 그림 하나**(올린 그림 · 로고 그림) 또는 첫 글자 — 다른 파일을 고를 길이 없어요
 * - 홈이 준비 전이거나 무엇이든 틀리면 엔진 아이콘으로 넘겨 줘요(307)
 */
const sql = connect(3);
const store = memoryStore();
let home: Record<string, unknown>;

beforeAll(async () => {
  home = ((await sql`select app_icon, app_name, logo from app.home_public`) as unknown as Record<string, unknown>[])[0]!;
});
afterEach(async () => {
  await sql`update app.home_public set app_icon = ${home.app_icon ? sql.json(home.app_icon as never) : null}, app_name = ${(home.app_name as string | null) ?? null}, logo = ${home.logo ? sql.json(home.logo as never) : null}`;
  await sql`delete from app.files where id like 't-icon-%'`;
});
afterAll(async () => {
  await sql.end();
});

async function pngOf(r: Response) {
  expect(r.status).toBe(200);
  expect(r.headers.get("content-type")).toBe("image/png");
  expect(r.headers.get("cache-control")).toBe(`public, max-age=${APP_ICON_CACHE.browserSec}, s-maxage=${APP_ICON_CACHE.cdnSec}`);
  expect(r.headers.get("set-cookie")).toBeNull();
  const buf = Buffer.from(await r.arrayBuffer());
  const meta = await sharp(buf).metadata();
  return { buf, w: meta.width, h: meta.height };
}
const call = (file: string) => appIconResponse(file, { db: () => sql, store: () => store });

/** 시험용 꾸밈 그림(공개 통) — 빨간 네모 */
async function decor(id: string, state = "decor") {
  const bytes = await sharp({ create: { width: 300, height: 200, channels: 3, background: "#ff0000" } }).png().toBuffer();
  await sql`insert into app.files (id, owner_id, state, post_id, type, bytes, w, h, name, variants) values (${id}, 'u-owner', ${state}, ${state === "post" ? "p-일기-all" : null}, 'image/png', ${bytes.length}, 300, 200, 'i.png', '{orig}')`;
  await store.put(state === "decor" ? "pub" : "priv", `${state === "decor" ? "d" : "f"}/${id}/orig.png`, new Uint8Array(bytes), { type: "image/png" });
}

describe("Z40 — 홈 화면 아이콘 길 · 웹 앱 설명서의 이름", () => {
  it("첫 글자 아이콘 — 크기마다 그 크기의 PNG · 누구나 · 쿠키 없음", async () => {
    await sql`update app.home_public set app_icon = '{"mode":"letter","img":null}'::jsonb, app_name = '시험'`;
    for (const [file, size] of [["192.png", 192], ["512.png", 512], ["maskable-512.png", 512]] as const) {
      const p = await pngOf(await call(file));
      expect([p.w, p.h], file).toEqual([size, size]);
      // 글자가 정말 그려졌나(바탕 한 색뿐이 아님 — 한글 글꼴이 묶여 있어서 바깥에서 글꼴을 받지 않아요)
      const st = await sharp(p.buf).stats();
      expect(st.channels.some((c) => c.max - c.min > 100), `${file} 글자`).toBe(true);
    }
  });

  it("올린 그림 — 크기마다 칸에 꽉 찬 PNG(가려도 되는 아이콘도 둘레를 비우지 않아요 — 둥글게 잘려도 빈 곳 · 검은 둘레 없이)", async () => {
    await decor("t-icon-own");
    await sql`update app.home_public set app_icon = '{"mode":"own","img":{"file":"t-icon-own"}}'::jsonb`;
    for (const [file, size] of [["192.png", 192], ["512.png", 512], ["maskable-512.png", 512], ["apple-180.png", 180]] as const) {
      const p = await pngOf(await call(file));
      expect([p.w, p.h], file).toEqual([size, size]);
      const { data, info } = await sharp(p.buf).raw().toBuffer({ resolveWithObject: true });
      expect([data[0], data[1], data[2]], `${file} 모서리도 그림(빨강)`).toEqual([255, 0, 0]);
      expect(info.channels, `${file} 투명한 곳 없음`).toBe(3);
    }
  });

  it("투명한 그림 — 투명한 곳은 흰색으로 채워요(기기가 검게 칠하지 않게 · 아이폰 · 안드로이드 모두)", async () => {
    const id = "t-icon-clear";
    const bytes = await sharp({ create: { width: 200, height: 200, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: await sharp({ create: { width: 100, height: 100, channels: 4, background: "#0000ff" } }).png().toBuffer(), top: 50, left: 50 }])
      .png()
      .toBuffer();
    await sql`insert into app.files (id, owner_id, state, type, bytes, w, h, name, variants) values (${id}, 'u-owner', 'decor', 'image/png', ${bytes.length}, 200, 200, 'c.png', '{orig}')`;
    await store.put("pub", `d/${id}/orig.png`, new Uint8Array(bytes), { type: "image/png" });
    await sql`update app.home_public set app_icon = ${sql.json({ mode: "own", img: { file: id } })}`;
    for (const [file, size] of [["apple-180.png", 180], ["512.png", 512], ["maskable-512.png", 512]] as const) {
      const a = await pngOf(await call(file));
      const ar = await sharp(a.buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      expect([...ar.data.subarray(0, 4)], `${file} 모서리는 흰색 · 안 투명`).toEqual([255, 255, 255, 255]);
      const mid = ((size / 2) * size + size / 2) * 4;
      expect([...ar.data.subarray(mid, mid + 3)], `${file} 가운데는 그림(파랑)`).toEqual([0, 0, 255]);
    }
  });

  it("꾸밈 그림이 아닌 파일(글 사진 · 없는 번호)을 가리키면 그 파일은 안 그려요 — 첫 글자로", async () => {
    await sql`update app.home_public set app_icon = '{"mode":"letter","img":null}'::jsonb, app_name = '시험'`;
    const letter = (await pngOf(await call("192.png"))).buf;
    await decor("t-icon-post", "post");
    for (const file of ["t-icon-post", "t-icon-none"]) {
      await sql`update app.home_public set app_icon = ${sql.json({ mode: "own", img: { file } })}`;
      const p = await pngOf(await call("192.png"));
      expect(p.buf.equals(letter), file).toBe(true);
    }
  });

  it("모르는 크기는 404 · DB에 못 닿으면 엔진 아이콘(307 · 까닭 0)", async () => {
    expect((await call("1024.png")).status).toBe(404);
    expect((await call("../x")).status).toBe(404);
    let logged = 0;
    const broken = await appIconResponse("192.png", { db: () => { throw new Error("down"); }, store: () => store, log: () => logged++ });
    expect([broken.status, broken.headers.get("location"), logged]).toEqual([307, "/app-icon/192.png", 1]);
  });

  it("설명서의 이름 = 홈 정보의 앱 이름(없으면 홈 이름)", async () => {
    await sql`update app.home_public set app_name = '시험 앱'`;
    expect((await manifestApp(sql))?.name).toBe("시험 앱");
    await sql`update app.home_public set app_name = null`;
    const [h] = await sql`select name from app.home_public`;
    expect((await manifestApp(sql))?.name).toBe([...(h!.name as string)].slice(0, APP_NAME_MAX).join("").trim());
  });

  it("아이콘의 판(?v=) — 홈 화면 아이콘에 보이는 것이 바뀔 때만 달라져요(옛 그림을 들고 있던 CDN · 브라우저가 새로 받게)", async () => {
    const v = async () => (await manifestApp(sql))!.iconV;
    await sql`update app.home_public set app_icon = '{"mode":"letter","img":null}'::jsonb, app_name = '가나'`;
    const a = await v();
    expect(a).toMatch(/^[0-9a-f]{8}$/);
    await sql`update app.home_public set app_name = '가다'`; // 첫 글자가 같음 → 그림이 같음
    expect(await v()).toBe(a);
    await sql`update app.home_public set app_name = '나'`;
    const b = await v();
    expect(b).not.toBe(a);
    await sql`update app.home_public set app_icon = '{"mode":"own","img":{"file":"t-icon-a"}}'::jsonb`;
    const c = await v();
    await sql`update app.home_public set app_icon = '{"mode":"own","img":{"file":"t-icon-b"}}'::jsonb`;
    expect(new Set([a, b, c, await v()]).size).toBe(4);
  });

  it("DB에 못 닿으면 오류를 그대로 — 설명서가 엔진 이름으로 덮이지 않고 앞에 만든 것을 그대로 쓰게(app/manifest.ts)", async () => {
    const down = (() => Promise.reject(new Error("down"))) as unknown as typeof sql;
    await expect(manifestApp(down)).rejects.toThrow();
  });
});
