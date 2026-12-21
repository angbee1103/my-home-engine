import sharp from "sharp";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ALBUM_PICK_PER, FILE_URL_BATCH, SIGNED_URL_TTL, TEMP_KEEP, UPLOAD_MAX, UPLOAD_QUOTA } from "@/lib/config/limits";
import { BOARD_LOOK_0 } from "@/lib/data/boardLook";
import { buildSeed } from "@/lib/data/fake/seed";
import { _resetAllForTests, getDb, mutate } from "@/lib/data/fake/store";
import * as fakeDoors from "@/lib/data/fake";
import { sweepLooseFiles } from "@/lib/server/files/sweep";
import { fileKey } from "@/lib/server/files/keys";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setStorageForTests } from "@/lib/server/storage";
import { SHEET } from "../access/sheet";
import type { Person } from "../access/types";
import { BUDGET, doorMeter, overBudget } from "../budget/meter";
import { SEED_HASH_LOGN, SEEDERS } from "../seed/seedDb";
import { LOGIN, browserKit, fake, fakeAs, restoreDb, snapshotDb, type Browser, type R, type Snap } from "./browser";
import { connect } from "./helpers";
import { memoryStore, type MemStore } from "./memStore";

/**
 * 정답지 — B5(사진 · 파일 R2)의 줄을 **서버 문**(api)과 **가짜 문**(fake)에 해 봐요(25 문서 6장 B5 · D10-B5).
 *
 * - 서버 문의 저장소는 메모리 저장소(tests/db/memStore.ts)예요. 잠깐 쓰는 주소는 진짜와 같은 서명 길로 만들고,
 *   "브라우저 흉내"가 받을 때 서명 · 끝나는 때 · 묶은 머리말(종류 · 크기)을 확인해요(진짜 R2의 확인은 시험용 홈에서 — 실험 17 · 19).
 * - 두 문의 답을 견줄 때 주소 글자는 빼요(가짜 문은 그림 무늬 · 브라우저 안 주소, 서버는 저장소 주소라서 글자가 달라요).
 * - 시험 그림은 시험 안에서 만들어요(실제 사진 · 실제 위치 없음).
 */
const sql = connect(10);
_setHashCostForTests(SEED_HASH_LOGN);

let store: MemStore;
let metering: ReturnType<typeof doorMeter> | null = null;
const { Browser } = browserKit(sql, () => metering);
const NOTFOUND = { ok: false, error: "notfound" };
const DENY = { ok: false, error: "forbidden" };
const line = (id: string) => SHEET.find((l) => l.id === id)!;
/** 게시판 꾸밈 — 뒷배경 사진 / 홈 테마 바탕 */
const photoLook = (id: string) => ({ ...BOARD_LOOK_0, back: { ...BOARD_LOOK_0.back, mode: "photo", img: { file: id } } });
const themeLook = () => ({ ...BOARD_LOOK_0 });
const peopleOf = (id: string): Person[] => {
  const w = line(id).who;
  return (Array.isArray(w) ? w : [w]) as Person[];
};

/** 주소를 뺀 모양(두 문 견주기) · 비어 있는 칸은 덜어 내요 */
function shape(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(shape);
  if (x && typeof x === "object") return Object.fromEntries(Object.entries(x).filter(([k, v]) => v !== null && v !== undefined && k !== "url" && k !== "put_url" && k !== "upload_id").map(([k, v]) => [k, shape(v)]));
  return x;
}

async function as(who: Person): Promise<Browser> {
  const b = new Browser();
  if (who !== "guest" && who !== "left") await b.signIn(who as keyof typeof LOGIN);
  if (who !== "co2") fakeAs(who);
  return b;
}
async function both(b: Browser, name: string, ...args: unknown[]): Promise<[R, R]> {
  const s = (await b.call(name, ...args)).body;
  const f = await fake(name, ...args);
  return [s, f];
}
async function sameAnswer(b: Browser, name: string, args: unknown[], want?: unknown): Promise<R> {
  const [s, f] = await both(b, name, ...args);
  expect(shape(s), `서버 ${name}(${JSON.stringify(args)})`).toEqual(shape(f));
  if (want !== undefined) expect(shape(s), name).toEqual(shape(want));
  return s;
}

/* ── 시험 그림 ─────────────────────────────────────────── */

const png = (w = 40, h = 30) => sharp({ create: { width: w, height: h, channels: 3, background: "#3a6" } }).png().toBuffer();
const gpsJpeg = () =>
  sharp({ create: { width: 2600, height: 1800, channels: 3, background: "#a63" } })
    .jpeg({ quality: 90 })
    .withMetadata({ orientation: 6 })
    .withExifMerge({ IFD0: { ImageDescription: "CANARY-B5-GPS" }, IFD3: { GPSLatitudeRef: "N", GPSLongitudeRef: "E" } })
    .withXmp('<x:xmpmeta xmlns:x="adobe:ns:meta/">CANARY-B5-XMP</x:xmpmeta>')
    .toBuffer();

type Up = { begin: R; put?: number; fin?: R; id?: string };
/** 서버: 올릴 자리 → 저장소에 바로(브라우저 흉내) → 마치기 */
async function upload(b: Browser, bytes: Uint8Array, type: string, opt: { kind?: string; name?: string; declare?: number; putType?: string } = {}): Promise<Up> {
  const begin = (await b.call("upload_begin", { name: opt.name ?? "사진.png", type, bytes: opt.declare ?? bytes.byteLength, kind: opt.kind })).body;
  if (!begin.ok) return { begin };
  const t = begin.data as { upload_id: string; put_url: string };
  const put = store.browserPut(t.put_url, bytes, { type: opt.putType ?? type });
  const fin = (await b.call("upload_finish", t.upload_id)).body;
  return { begin, put, fin, id: t.upload_id };
}
/** 가짜 문: 같은 차례(가짜 저장소 = 메모리) */
async function fakeUpload(bytes: Uint8Array, type: string, opt: { kind?: string; declare?: number } = {}): Promise<Up> {
  const begin = (await fake("upload_begin", { name: "사진.png", type, bytes: opt.declare ?? bytes.byteLength, kind: opt.kind })) as R;
  if (!begin.ok) return { begin };
  const t = begin.data as { upload_id: string; put_url: string };
  const put = (await fakeDoors.put_file(t.put_url, new Blob([bytes as BlobPart]))) as R;
  const fin = (await fake("upload_finish", t.upload_id)) as R;
  return { begin, put: put.ok ? 200 : 400, fin, id: t.upload_id };
}

/* ── 처음 모습 ──────────────────────────────────────────── */

let snap: Snap;
let seedFiles: Record<string, unknown>[];
let diaryLook: unknown;
beforeAll(async () => {
  snap = await snapshotDb(sql);
  seedFiles = (await SEEDERS.find((s) => s.table === "app.files")!.rows(buildSeed())) as Record<string, unknown>[];
  diaryLook = (await sql`select look from app.boards where id = 'b-diary'`)[0]!.look;
});
async function resetFiles() {
  await sql`delete from app.files`;
  await sql`insert into app.files ${sql(seedFiles, ...Object.keys(seedFiles[0]!))}`;
  await sql`update app.boards set look = ${diaryLook === null ? null : sql.json(diaryLook as never)} where id = 'b-diary'`;
  await sql`update app.posts p set vis = s.vis from (values ('p-카드-all', 'all'), ('p-사진-all', 'all')) as s(id, vis) where p.id = s.id`;
}
beforeEach(async () => {
  store = memoryStore();
  _setStorageForTests(store);
  _resetAllForTests();
  fakeAs("guest");
  await resetFiles();
});
afterEach(async () => {
  metering = null;
  await resetFiles();
  await restoreDb(sql, snap);
});
afterAll(async () => {
  await resetFiles();
  await restoreDb(sql, snap);
  await sql.end();
});

/* ── 줄마다 해 보는 일 ──────────────────────────────────── */

const UNREADABLE = [
  { file: "f-card-2" }, // 멤버 공개 글
  { file: "f-card-3" }, // 비밀번호 글(안 품)
  { file: "f-card-4" }, // 멤버 1의 비공개 글
  { album_post: "p-사진-all" }, // 멤버부터 게시판의 앨범 글
];

const PROBES: Record<string, () => Promise<void>> = {
  G1: async () => {
    for (const who of peopleOf("G1")) {
      const b = await as(who);
      for (const ref of UNREADABLE) {
        await sameAnswer(b, "file_url", [ref], NOTFOUND);
        await sameAnswer(b, "file_original", [ref], NOTFOUND);
      }
      // 없는 번호와 같은 답(있는 사진인지도 모름)
      await sameAnswer(b, "file_url", [{ file: "f-없는-사진" }], NOTFOUND);
      // 전체 공개 글의 사진은 됨(되는 것도)
      const ok = await sameAnswer(b, "file_url", [{ file: "f-card-1" }]);
      expect(ok.ok).toBe(true);
    }
  },
  "G1-o": async () => {
    for (const who of peopleOf("G1-o")) {
      const b = await as(who);
      for (const ref of [{ file: "f-card-4" }, { file: "f-card-3" }]) await sameAnswer(b, "file_original", [ref], NOTFOUND);
    }
    // 쓴 사람 · 주인은 받아요(원본 · 내려받기 주소)
    const m = await as("member1");
    const o = await sameAnswer(m, "file_original", [{ file: "f-card-4" }]);
    expect(o.ok).toBe(true);
    expect((o.data as { url: string }).url).toContain(`X-Amz-Expires=${SIGNED_URL_TTL.downloadMinutes * 60}`);
  },
  G2: async () => {
    // 손님이 전체 공개 글의 사진 주소를 받음 → 글을 멤버 공개로 좁힘 → 새 주소 0 · 옛 주소는 끝나는 때가 지나면 안 열림
    const g = await as("guest");
    const real = new Uint8Array(await png());
    await store.put("priv", "f/f-card-1/orig.png", real, { type: "image/png" });
    const first = (await g.call("file_url", { file: "f-card-1" })).body;
    expect(first.ok).toBe(true);
    const old = (first.data as { url: string }).url;
    expect(store.browserGet(old).status).toBe(200);
    await sql`update app.posts set vis = 'member' where id = 'p-카드-all'`;
    mutate((db) => {
      db.posts.find((p) => p.id === "p-카드-all")!.vis = "member";
    });
    await sameAnswer(g, "file_url", [{ file: "f-card-1" }], NOTFOUND);
    // 이미 나간 주소: 서명한 때(시간 창의 처음)부터 SIGNED_URL_TTL이 지나면 저장소가 안 열어 줘요
    const signedAt = /X-Amz-Date=(\d{8}T\d{6}Z)/.exec(old)![1]!;
    const at = new Date(`${signedAt.slice(0, 4)}-${signedAt.slice(4, 6)}-${signedAt.slice(6, 8)}T${signedAt.slice(9, 11)}:${signedAt.slice(11, 13)}:${signedAt.slice(13, 15)}Z`);
    expect(store.browserGet(old, new Date(at.getTime() + SIGNED_URL_TTL.viewMinutes * 60_000 - 1000)).status).toBe(200);
    expect(store.browserGet(old, new Date(at.getTime() + SIGNED_URL_TTL.viewMinutes * 60_000 + 1000)).status).toBe(403);
  },
  G5: async () => {
    for (const who of peopleOf("G5")) {
      const b = await as(who);
      for (const input of [{ page: 1 }, { page: 2 }, { page: 1, device: "mobile" }, { page: 99 }]) {
        const s = await sameAnswer(b, "list_album_photos", [input]);
        expect(s.ok).toBe(true);
      }
    }
    // 손님은 0장(앨범 게시판이 멤버부터) · 멤버 2는 남의 비공개 · 안 푼 비밀번호 사진 0 · 주인은 남의 비공개도
    const ids = async (who: Person) => ((((await (await as(who)).call("list_album_photos", { page: 1 })).body.data as { rows: { post_id: string }[]; total: number }) ?? { rows: [], total: 0 }));
    expect((await ids("guest")).total).toBe(0);
    const m2 = await ids("member2");
    expect(m2.rows.map((r) => r.post_id)).not.toContain("p-사진-private");
    expect(m2.rows.map((r) => r.post_id)).not.toContain("p-사진-pw");
    const own = await ids("owner");
    expect(own.total).toBeGreaterThan(m2.total);
    expect(own.rows.length).toBeLessThanOrEqual(ALBUM_PICK_PER.pc);
  },
  S4: async () => {
    // 올리기 → (주인이) 게시판 꾸밈으로 붙이기 → 공개 통을 훑어요: 꾸밈 그림(d/<번호>/…)뿐 · 글 사진 · 안 붙은 사진 · 임시 자리 0
    const m = await as("member1");
    const loose = await upload(m, new Uint8Array(await png()), "image/png");
    expect(loose.fin!.ok).toBe(true);
    const o = await as("owner");
    const deco = await upload(o, new Uint8Array(await png(3000, 400)), "image/png");
    expect((await o.call("board_look", "b-diary", photoLook(deco.id!))).body.ok).toBe(true);
    const pub = store.keys("pub");
    expect(pub.length).toBeGreaterThan(0);
    expect(pub.every((k) => k.startsWith(`d/${deco.id}/`)), JSON.stringify(pub)).toBe(true);
    const priv = store.keys("priv");
    expect(priv.every((k) => k.startsWith("f/") && !k.startsWith(`f/${deco.id}/`)), JSON.stringify(priv)).toBe(true);
    expect(priv.some((k) => k.startsWith("tmp/"))).toBe(false); // 마치면 임시 자리는 지워요
    const decor = (await sql`select id from app.files where state = 'decor' and board_id = 'b-diary'`).map((r) => r.id);
    expect(decor).toEqual([deco.id]);
  },
  S5: async () => {
    for (const who of peopleOf("S5")) {
      const b = await as(who);
      await sameAnswer(b, "file_original", [{ file: "f-card-4" }], NOTFOUND);
      await sameAnswer(b, "file_url", [{ file: "f-card-4" }], NOTFOUND);
      const batch = (await b.call("file_urls", [{ file: "f-card-4" }, { file: "f-card-1" }, { album_post: "p-사진-pw" }])).body;
      expect(batch.ok).toBe(true);
      const arr = batch.data as (unknown | null)[];
      expect(arr[0]).toBeNull();
      expect(arr[1]).not.toBeNull();
      expect(arr[2]).toBeNull();
    }
  },
  S6: async () => {
    const g = await as("guest");
    expect((await g.call("file_url", { file: "f-card-1" })).body.ok).toBe(true);
    await sql`update app.posts set vis = 'private' where id = 'p-카드-all'`;
    expect((await g.call("file_url", { file: "f-card-1" })).body).toEqual(NOTFOUND);
    expect((await g.call("file_original", { file: "f-card-1" })).body).toEqual(NOTFOUND);
    // 같은 시간 창 안에서는 같은 주소(R9) — 주인이 두 번 받아도 글자가 같아요
    const o = await as("owner");
    const a = (await o.call("file_url", { file: "f-card-1" })).body.data as { url: string };
    const c = (await o.call("file_url", { file: "f-card-1" })).body.data as { url: string };
    expect(a.url).toBe(c.url);
  },
  S7: async () => {
    const m = await as("member1");
    const p = new Uint8Array(await png());
    // 이름표만 바꾼 파일(PNG를 JPEG라고) · 글자 파일을 그림이라고 — 둘 다 거절 · 줄 · 임시 파일 0
    for (const [bytes, type] of [
      [p, "image/jpeg"],
      [new TextEncoder().encode("<html><script>alert(1)</script></html>"), "image/png"],
    ] as const) {
      const s = await upload(m, bytes, type);
      fakeAs("member1");
      const f = await fakeUpload(bytes, type);
      expect(shape(s.fin), `서버 ${type}`).toEqual(shape(f.fin));
      expect(s.fin).toEqual({ ok: false, error: "invalid", fields: ["type"] });
    }
    // 너무 큰 파일: 올릴 자리부터 막힘(두 문 같음)
    await sameAnswer(m, "upload_begin", [{ name: "큰.png", type: "image/png", bytes: UPLOAD_MAX.imageBytes + 1 }], { ok: false, error: "blocked", reason: "too_big" });
    // 알린 크기와 다른 크기로 올리기: 주소가 크기에 묶여 있어 저장소가 거절 → 마치기도 거절(X1-74)
    const t = (await m.call("upload_begin", { name: "a.png", type: "image/png", bytes: p.byteLength + 10 })).body.data as { upload_id: string; put_url: string };
    expect(store.browserPut(t.put_url, p, { type: "image/png" })).toBe(403);
    expect(store.browserPut(t.put_url, p, { type: "image/png", length: p.byteLength + 10 })).toBe(400);
    expect((await m.call("upload_finish", t.upload_id)).body).toEqual({ ok: false, error: "invalid", fields: ["bytes"] });
    // 다른 종류로 보내기도 거절(종류가 서명에 묶임)
    const t2 = (await m.call("upload_begin", { name: "a.png", type: "image/png", bytes: p.byteLength })).body.data as { put_url: string };
    expect(store.browserPut(t2.put_url, p, { type: "text/html" })).toBe(403);
    // 가로세로가 너무 큰 그림(머리만 크게 적힌 PNG — 풀면 커지는 그림 흉내)
    const huge = Buffer.from(p);
    huge.writeUInt32BE(30000, 16);
    huge.writeUInt32BE(30000, 20);
    expect((await upload(m, huge, "image/png")).fin).toEqual({ ok: false, error: "invalid", fields: ["pixels"] });
    // 위치 정보가 든 사진: 원본 · 보기용 · 작은 그림 어디에도 위치 · 사진 정보 0
    const g = await upload(m, new Uint8Array(await gpsJpeg()), "image/jpeg", { name: "여행.jpg" });
    expect(g.fin!.ok).toBe(true);
    const keys = store.keys("priv").filter((k) => k.startsWith(`f/${g.id}/`));
    expect(keys.sort()).toEqual([`f/${g.id}/orig.jpg`, `f/${g.id}/thumb.webp`, `f/${g.id}/view.webp`]);
    for (const k of keys) {
      const o = store.objects.get(`priv/${k}`)!;
      const txt = Buffer.from(o.bytes);
      expect(txt.includes("CANARY-B5-GPS") || txt.includes("CANARY-B5-XMP"), k).toBe(false);
      const meta = await sharp(o.bytes).metadata();
      expect(meta.xmp, k).toBeUndefined();
      if (k.endsWith("orig.jpg")) expect(meta.exif!.length, k).toBeLessThan(40); // 돌림 방향 칸 하나만
      else expect(meta.exif, k).toBeUndefined();
    }
    // 원본의 받을 때 이름 · 파일 종류는 서버가 정한 값
    const orig = store.objects.get(`priv/f/${g.id}/orig.jpg`)!;
    expect(orig.type).toBe("image/jpeg");
    expect(orig.disposition).toContain("attachment");
    expect((g.fin!.data as { w: number; h: number }).w).toBe(1800); // 돌림 방향(6)을 반영한 가로
  },
  S8: async () => {
    const m1 = await as("member1");
    const t = (await m1.call("upload_begin", { name: "a.png", type: "image/png", bytes: 100 })).body.data as { upload_id: string; put_url: string };
    fakeAs("member1");
    const tf = (await fake("upload_begin", { name: "a.png", type: "image/png", bytes: 100 })).data as { upload_id: string };
    const m2 = await as("member2");
    // 남의 올리기 번호로 마치기 · 그만두기 = 없음(두 문 같음)
    expect((await m2.call("upload_finish", t.upload_id)).body).toEqual(NOTFOUND);
    expect(await fake("upload_finish", tf.upload_id)).toEqual(NOTFOUND);
    expect((await m2.call("upload_cancel", t.upload_id)).body).toEqual(NOTFOUND);
    expect(await fake("upload_cancel", tf.upload_id)).toEqual(NOTFOUND);
    expect((await sql`select state, owner_id from app.files where id = ${t.upload_id}`)[0]).toEqual({ state: "uploading", owner_id: "u-mem1" });
    // 내 올리기 주소로 남의 자리에 쓰기 — 서명이 그 자리에만 묶여 있어 안 됨
    const mine = (await m2.call("upload_begin", { name: "b.png", type: "image/png", bytes: 100 })).body.data as { upload_id: string; put_url: string };
    const forged = mine.put_url.replace(`/tmp/${mine.upload_id}`, `/tmp/${t.upload_id}`);
    expect(store.browserPut(forged, new Uint8Array(100), { type: "image/png" })).toBe(403);
    // 임시 자리는 어느 길로도 읽는 주소가 안 나가요(올린 본인도 — 올리는 중인 줄은 읽기 규칙이 아무에게도 안 줘요)
    expect((await m1.call("file_url", { file: t.upload_id })).body).toEqual(NOTFOUND);
    expect((await m1.call("file_original", { file: t.upload_id })).body).toEqual(NOTFOUND);
    expect(fileKey({ id: t.upload_id, state: "uploading", type: "image/png" }, "orig")).toBeNull();
  },
  S17: async () => {
    const m1 = await as("member1");
    const up = await upload(m1, new Uint8Array(await png()), "image/png");
    expect(up.fin!.ok).toBe(true);
    expect((await m1.call("file_url", { file: up.id })).body.ok).toBe(true); // 올린 본인은 읽음
    fakeAs("member1");
    const fu = await fakeUpload(new Uint8Array(await png()), "image/png");
    for (const who of peopleOf("S17")) {
      const b = await as(who);
      expect((await b.call("file_url", { file: up.id })).body, who).toEqual(NOTFOUND);
      expect(await fake("file_url", { file: fu.id }), who).toEqual(NOTFOUND);
    }
    // 주인이 남의 떠도는 그림을 자기 게시판 꾸밈에 붙이기 — 거절(두 문 같음)
    const o = await as("owner");
    expect((await o.call("board_look", "b-diary", photoLook(up.id!))).body).toEqual({ ok: false, error: "invalid", fields: ["img"] });
    expect(await fake("board_look", "b-diary", photoLook(fu.id!))).toEqual({ ok: false, error: "invalid", fields: ["img"] });
  },
  S18: async () => {
    const old = new Date(Date.now() - (TEMP_KEEP.hours + 1) * 3600_000);
    const fresh = new Date();
    const rows = [
      { id: "f-sw-temp", state: "temp", at: old },
      { id: "f-sw-up", state: "uploading", at: old },
      { id: "f-sw-draft", state: "draft", at: old },
      { id: "f-sw-temp-new", state: "temp", at: fresh },
    ];
    for (const r of rows) {
      await sql`insert into app.files (id, owner_id, state, type, bytes, name, variants, created_at) values (${r.id}, 'u-mem1', ${r.state}, 'image/png', 10, 'x.png', ${r.state === "uploading" ? [] : ["orig", "thumb"]}, ${r.at})`;
      if (r.state !== "uploading") {
        await store.put("priv", `f/${r.id}/orig.png`, new Uint8Array(10), { type: "image/png" });
        await store.put("priv", `f/${r.id}/thumb.webp`, new Uint8Array(10), { type: "image/webp" });
      } else await store.put("priv", `tmp/${r.id}`, new Uint8Array(10), { type: "image/png" });
    }
    const before = (await sql`select count(*)::int as n from app.files where state not in ('temp', 'uploading')`)[0]!.n as number;
    const r = await sweepLooseFiles(sql, store, new Date());
    expect(r.rows).toBe(2);
    const left = (await sql`select id from app.files where id like 'f-sw-%' order by id`).map((x) => x.id);
    expect(left).toEqual(["f-sw-draft", "f-sw-temp-new"]);
    expect(store.keys("priv").filter((k) => k.includes("f-sw-")).sort()).toEqual(["f/f-sw-draft/orig.png", "f/f-sw-draft/thumb.webp", "f/f-sw-temp-new/orig.png", "f/f-sw-temp-new/thumb.webp"]);
    // 글 · 꾸밈 · 디데이 사진은 그대로
    expect((await sql`select count(*)::int as n from app.files where state not in ('temp', 'uploading')`)[0]!.n).toBe(before);
  },
  S24: async () => {
    const m = await as("member1");
    fakeAs("member1");
    const p = new Uint8Array(await png());
    for (const [type, kind] of [
      ["font/woff2", "font"],
      ["font/ttf", "font"],
      ["audio/mpeg", "sfx"],
      ["audio/ogg", "sfx"],
      ["video/mp4", "video"],
      ["video/webm", "video"],
    ] as const) {
      const s = await upload(m, p, type, { kind });
      const f = await fakeUpload(p, type, { kind });
      expect(shape(s.fin), `서버 ${type}`).toEqual(shape(f.fin));
      expect(s.fin, type).toEqual({ ok: false, error: "invalid", fields: ["type"] });
    }
    // 진짜 글꼴(겉모양이 맞는 작은 TTF)은 됨
    const ttf = Buffer.alloc(32);
    ttf.writeUInt32BE(0x00010000, 0);
    ttf.writeUInt16BE(1, 4);
    ttf.write("head", 12, "latin1");
    ttf.writeUInt32BE(28, 20);
    ttf.writeUInt32BE(4, 24);
    const ok = await upload(m, ttf, "font/ttf", { kind: "font", name: "내글꼴.ttf" });
    expect(ok.fin!.ok).toBe(true);
  },
  Z17: async () => {
    for (const who of ["guest", "pending", "rejected", "world_only"] as const) {
      const b = await as(who);
      await sameAnswer(b, "upload_begin", [{ name: "a.png", type: "image/png", bytes: 10 }], DENY);
    }
    const m = await as("member1");
    const [s, f] = await both(m, "upload_begin", { name: "a.png", type: "image/png", bytes: 10 });
    expect(shape(s)).toEqual(shape(f));
    expect(s.ok).toBe(true);
    // 종류가 갈래와 다름 · 크기가 틀림
    await sameAnswer(m, "upload_begin", [{ name: "a.svg", type: "image/svg+xml", bytes: 10 }], { ok: false, error: "invalid", fields: ["type"] });
    await sameAnswer(m, "upload_begin", [{ name: "a.png", type: "image/png", bytes: 10, kind: "font" }], { ok: false, error: "invalid", fields: ["type"] });
    await sameAnswer(m, "upload_begin", [{ name: "a.png", type: "image/png", bytes: 0 }], { ok: false, error: "invalid", fields: ["bytes"] });
    // 한 사람의 한도(X1-74) — 마치지 않은 올리기가 UPLOAD_QUOTA.open개면 막힘 · 하루 양을 넘어도 막힘(서버만)
    await sql`delete from app.files where owner_id = 'u-mem1' and state = 'uploading'`;
    for (let i = 0; i < UPLOAD_QUOTA.open; i++) expect((await m.call("upload_begin", { name: "a.png", type: "image/png", bytes: 10 })).body.ok).toBe(true);
    expect((await m.call("upload_begin", { name: "a.png", type: "image/png", bytes: 10 })).body).toEqual({ ok: false, error: "blocked", reason: "quota" });
    await sql`delete from app.files where owner_id = 'u-mem1' and state = 'uploading'`;
    await sql`insert into app.files (id, owner_id, state, type, bytes, name, variants) values ('f-q-big', 'u-mem1', 'temp', 'image/png', ${UPLOAD_QUOTA.dayBytes - 5}, 'q.png', '{orig}')`;
    expect((await m.call("upload_begin", { name: "a.png", type: "image/png", bytes: 10 })).body).toEqual({ ok: false, error: "blocked", reason: "quota" });
    expect((await m.call("upload_begin", { name: "a.png", type: "image/png", bytes: 5 })).body.ok).toBe(true);
    // 그만두기: 내 올리기는 됨 · 줄 · 임시 파일이 지워져요
    await sql`delete from app.files where owner_id = 'u-mem1' and (state = 'uploading' or id = 'f-q-big')`;
    const t = (await m.call("upload_begin", { name: "c.png", type: "image/png", bytes: 3 })).body.data as { upload_id: string; put_url: string };
    store.browserPut(t.put_url, new Uint8Array(3), { type: "image/png" });
    expect((await m.call("upload_cancel", t.upload_id)).body).toEqual({ ok: true, data: { done: true } });
    expect((await sql`select 1 from app.files where id = ${t.upload_id}`).length).toBe(0);
    expect(store.keys("priv")).not.toContain(`tmp/${t.upload_id}`);
  },
  "Z17-cancel": async () => {
    const m1 = await as("member1");
    const t = (await m1.call("upload_begin", { name: "a.png", type: "image/png", bytes: 10 })).body.data as { upload_id: string };
    fakeAs("member1");
    const tf = (await fake("upload_begin", { name: "a.png", type: "image/png", bytes: 10 })).data as { upload_id: string };
    for (const who of peopleOf("Z17-cancel")) {
      const b = await as(who);
      expect((await b.call("upload_cancel", t.upload_id)).body, who).toEqual(NOTFOUND);
      expect(await fake("upload_cancel", tf.upload_id), who).toEqual(NOTFOUND);
      expect((await b.call("upload_finish", t.upload_id)).body, who).toEqual(NOTFOUND);
    }
    expect((await sql`select count(*)::int as n from app.files where id = ${t.upload_id}`)[0]!.n).toBe(1);
  },
  Z18: async () => {
    const d = buildSeed();
    const refs: unknown[] = [...d.files.map((f) => ({ file: f.id })), ...d.posts.filter((p) => p.kind === "album").map((p) => ({ album_post: p.id })), { file: "f-없음" }, "이상한 값"];
    for (const who of peopleOf("Z18")) {
      const b = await as(who);
      for (let i = 0; i < refs.length; i += FILE_URL_BATCH.max) {
        const chunk = refs.slice(i, i + FILE_URL_BATCH.max);
        const batch = (await b.call("file_urls", chunk)).body;
        expect(batch.ok).toBe(true);
        const arr = batch.data as ({ url: string } | null)[];
        expect(arr.length).toBe(chunk.length);
        for (let k = 0; k < chunk.length; k++) {
          const one = (await b.call("file_url", chunk[k])).body;
          const f = await fake("file_url", chunk[k]);
          expect(arr[k] === null ? NOTFOUND : { ok: true, data: arr[k] }, `${who} ${JSON.stringify(chunk[k])}`).toEqual(one);
          expect(shape(one), `${who} ${JSON.stringify(chunk[k])} — 가짜 문`).toEqual(shape(f));
        }
      }
    }
    const g = await as("guest");
    expect((await g.call("file_urls", refs.slice(0, FILE_URL_BATCH.max + 1))).body).toEqual({ ok: false, error: "invalid", fields: ["refs"] });
    expect((await g.call("file_urls", [])).body).toEqual({ ok: false, error: "invalid", fields: ["refs"] });
  },
  Z19: async () => {
    const m = await as("member1");
    const t = (await m.call("upload_begin", { name: "a.png", type: "image/png", bytes: 10 })).body.data as { upload_id: string };
    for (const who of ["guest", "member1", "owner"] as const) {
      const b = await as(who);
      for (const ref of [{ file: "../tmp/x" }, { file: t.upload_id }, { file: "tmp/x" }, { album_post: "../../x" }, { file: "" }]) {
        expect((await b.call("file_url", ref)).body, `${who} ${JSON.stringify(ref)}`).toEqual(NOTFOUND);
        expect((await b.call("file_original", ref)).body).toEqual(NOTFOUND);
      }
    }
    // 서버가 내주는 주소는 모두 사진 자리(f/ · d/) — 임시 자리 · 그 밖의 자리 0
    const o = await as("owner");
    const all = (await o.call("file_urls", buildSeed().files.slice(0, FILE_URL_BATCH.max).map((f) => ({ file: f.id })))).body.data as ({ url: string } | null)[];
    for (const u of all.filter((x): x is { url: string } => !!x)) expect(new URL(u.url).pathname).toMatch(/^\/mem-(priv\/f|pub\/d)\/[^/]+\/(orig|view|thumb)\.[a-z0-9]+$/);
  },
  Z20: async () => {
    const o = await as("owner");
    fakeAs("owner");
    const up = await upload(o, new Uint8Array(await png(3000, 500)), "image/png");
    const fu = await fakeUpload(new Uint8Array(await png(3000, 500)), "image/png");
    const look = photoLook;
    // 내가 올린 떠도는 그림 → 이 게시판의 꾸밈 그림(두 문 같음)
    expect((await o.call("board_look", "b-diary", look(up.id!))).body).toEqual({ ok: true, data: { done: true } });
    expect(await fake("board_look", "b-diary", look(fu.id!))).toEqual({ ok: true, data: { done: true } });
    expect((await sql`select state, board_id from app.files where id = ${up.id!}`)[0]).toEqual({ state: "decor", board_id: "b-diary" });
    // 공개 통으로 옮기고 비공개 통의 것은 지웠어요 · 손님도 주소를 받아요(공개 통)
    expect(store.keys("pub").filter((k) => k.startsWith(`d/${up.id}/`)).length).toBeGreaterThan(0);
    expect(store.keys("priv").filter((k) => k.startsWith(`f/${up.id}/`))).toEqual([]);
    const g = await as("guest");
    const u = (await g.call("file_url", { file: up.id })).body;
    expect(u.ok).toBe(true);
    expect(store.browserGet((u.data as { url: string }).url).status).toBe(200);
    // 같은 그림 그대로 저장 = 됨 · 다른 사람이 올린 것 · 글 사진 · 다른 꾸밈 그림 = 거절(두 문 같음)
    fakeAs("owner");
    expect((await o.call("board_look", "b-diary", look(up.id!))).body).toEqual({ ok: true, data: { done: true } });
    expect(await fake("board_look", "b-diary", look(fu.id!))).toEqual({ ok: true, data: { done: true } });
    expect((await sql`select state from app.files where id = ${up.id!}`)[0]).toEqual({ state: "decor" });
    for (const other of ["f-card-1", "f-seed-1", "f-w-banner-1"]) await sameAnswer(o, "board_look", ["b-diary", look(other)], { ok: false, error: "invalid", fields: ["img"] });
    // 테마로 바꾸면 꾸밈 그림은 지워요(줄 · 공개 통 둘 다)
    await sameAnswer(o, "board_look", ["b-diary", themeLook()], { ok: true, data: { done: true } });
    expect((await sql`select 1 from app.files where id = ${up.id!}`).length).toBe(0);
    expect(store.keys("pub").filter((k) => k.startsWith(`d/${up.id}/`))).toEqual([]);
    // 멤버는 게시판 꾸밈을 못 바꿔요(B4 그대로)
    const m = await as("member1");
    await sameAnswer(m, "board_look", ["b-diary", look("f-card-1")], DENY);
  },
};

describe("정답지 — B5 줄(서버 문 · 가짜 문)", () => {
  const lines = SHEET.filter((l) => l.since === "B5" && !l.via.includes("inner"));
  it("B5에서 켠 줄마다 해 보는 일이 있고, 해 보는 일마다 정답지 줄이 있어요", () => {
    expect(Object.keys(PROBES).sort()).toEqual(lines.map((l) => l.id).sort());
  });
  for (const l of lines) it(`${l.id}: ${l.say}`, async () => PROBES[l.id]!(), 60_000);
});

describe("되는 쪽(B5) — 올리기 차례 · 서버 문과 가짜 문이 같은 답", () => {
  it("멤버: 올리기 → 마치기 → 내 그림 주소 · 원본 주소 · 그만두기의 답 모양이 같아요", async () => {
    const m = await as("member1");
    fakeAs("member1");
    const p = new Uint8Array(await png(120, 80));
    const s = await upload(m, p, "image/png");
    const f = await fakeUpload(p, "image/png");
    expect(shape({ ...s.fin, data: { ...(s.fin!.data as object), ref: null } })).toEqual(shape({ ...f.fin, data: { ...(f.fin!.data as object), ref: null } }));
    expect(s.put).toBe(200);
    const su = (await m.call("file_url", { file: s.id })).body;
    const fuu = await fake("file_url", { file: f.id });
    expect(shape(su)).toEqual({ ...(shape(fuu) as object), data: { ...((shape(fuu) as { data: object }).data), name: "사진.png" } });
    // 받은 주소로 정말 받아져요(작은 그림이라 보기용 사본 없이 원본)
    expect(store.browserGet((su.data as { url: string }).url).bytes?.byteLength).toBeGreaterThan(0);
    // 이미 마친 올리기를 다시 마치기 · 그만두기 = 없음(두 문 같음)
    expect((await m.call("upload_finish", s.id)).body).toEqual(NOTFOUND);
    expect(await fake("upload_finish", f.id)).toEqual(NOTFOUND);
    expect((await m.call("upload_cancel", s.id)).body).toEqual(NOTFOUND);
    expect(await fake("upload_cancel", f.id)).toEqual(NOTFOUND);
  });

  it("사람마다 시험 자료의 그림 전부: file_url · file_original의 열림 / 없음이 두 문에서 같아요", async () => {
    const d = buildSeed();
    const refs = [...d.files.map((f) => ({ file: f.id })), ...d.posts.filter((p) => p.kind === "album").map((p) => ({ album_post: p.id }))];
    for (const who of ["guest", "pending", "world_only", "member1", "member2", "co", "owner"] as const) {
      const b = await as(who);
      for (const ref of refs) {
        await sameAnswer(b, "file_url", [ref]);
        await sameAnswer(b, "file_original", [ref]);
      }
    }
  }, 120_000);

  it("예산(24 문서 5-1): 그림 열여덟 장의 주소 = 서버 호출 1번 · 올리기 한 장 = 2번(자리 · 마치기)", async () => {
    const o = await as("owner");
    metering = doorMeter();
    const refs = buildSeed().files.slice(0, 18).map((f) => ({ file: f.id }));
    expect((await o.call("file_urls", refs)).body.ok).toBe(true);
    const m = metering.used;
    expect(m.calls).toBe(1);
    expect(overBudget(m, BUDGET.action, "그림 18장 주소"), JSON.stringify(m)).toEqual([]);
    console.log(`[예산] 그림 18장 주소: 호출 ${m.calls}번 · DB 물음 ${m.queries}번 · DB에서 ${(m.dbBytes / 1024).toFixed(1)}KB · 브라우저로 ${(m.outBytes / 1024).toFixed(1)}KB`);
    metering = doorMeter();
    const up = await upload(o, new Uint8Array(await png()), "image/png");
    expect(up.fin!.ok).toBe(true);
    const m2 = metering.used;
    expect(m2.calls).toBe(2); // 올릴 자리 · 마치기(저장소에 올리기는 서버를 안 거쳐요)
    expect(overBudget(m2, { calls: 2, dbBytes: BUDGET.action.dbBytes }, "사진 한 장 올리기"), JSON.stringify(m2)).toEqual([]);
    console.log(`[예산] 사진 한 장 올리기: 호출 ${m2.calls}번 · DB 물음 ${m2.queries}번 · DB에서 ${(m2.dbBytes / 1024).toFixed(1)}KB`);
  });
});

beforeAll(() => {
  // 가짜 자료의 그림 수가 시험의 가정과 맞는지(바뀌면 이 시험을 같이 봐요)
  expect(getDb().files.length).toBeGreaterThan(40);
});
