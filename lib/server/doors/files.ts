import "server-only";
import { mayWorldUpload } from "@/lib/world/server/charPics";
import { can, isOk } from "@/lib/auth/can";
import { ALBUM_PICK_PER, BACKUP_UPLOAD, FILE_READ_LIMITS, FILE_URL_BATCH, SIGNED_URL_TTL, UPLOAD_IP_LOCK, UPLOAD_QUOTA } from "@/lib/config/limits";
import type { BoardView, Visibility } from "@/lib/config/keys";
import type { AlbumPhoto, AlbumPhotoPage, Fail, ImageUrl, UploadDone, UploadTicket } from "@/lib/data/types";
import { reachOf } from "@/lib/media/reach";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid } from "../door";
import { dispositionOf, fileKey, fileUrl, tmpKey, type FileState, type Purpose } from "../files/keys";
import { kindOfType, maxBytesOf, processUpload, type UploadKind } from "../files/process";
import { readableFiles, type FileLite } from "../files/rows";
import { isIdLike, newId } from "../ids";
import { clientKey, lockHit } from "../rate";

/**
 * 사진 · 파일의 문(25 문서 6장 B5 · D8 3장 · 가짜 문 lib/data/fake/files.ts와 같은 이름 · 같은 답).
 *
 * 올리기 차례(D8 3-2):
 *   ① upload_begin — 멤버부터 · 형식 · 크기 · 한 사람의 한도를 보고, 비공개 통 **임시 자리**(tmp/<번호>)의 올리기 주소를 줘요.
 *      주소에는 파일 종류 · 크기를 묶어요(X1-74). 브라우저가 보낼 종류는 주소 끝의 #t=…에 적어 줘요(서버로는 안 가는 칸).
 *   ② put_file — 브라우저가 저장소에 바로 올려요(서버를 거치지 않음 — 브라우저 쪽 문 lib/data/server/files.ts).
 *   ③ upload_finish — 서버가 임시 자리에서 꺼내 **진짜 내용**을 보고 위치 정보를 떼고 사본을 만들어 제자리(f/<번호>/…)에 둬요.
 *      오래 걸리는 확인 · 사본 만들기는 **앞 걸음(거래 밖)**에서 하고, 문의 일(거래)은 줄을 "안 붙은 사진"으로 바꾸기만 해요
 *      (DB 연결을 쥔 채 몇 초씩 기다리지 않으려고 — D10-B5). 확인하지 못한 파일은 줄 · 임시 파일을 지우고 거절해요.
 * 보기(D8 3-3):
 *   file_url · file_original · file_urls · list_album_photos — "그 사람으로 내려가서" 파일 표를 읽어요(읽기 규칙이 못 볼 줄을 빼요).
 *   주소는 그 뒤에만 만들어요. 같은 시간 창에는 같은 주소(R9). 공개 통은 고정 주소가 있으면 그것.
 *
 * 가짜 문과 다른 것: 위치 정보 떼기 · 사본 · 가로세로 끝 · 영상 길이 · 한 사람의 한도 · 묶어 받기(file_urls)는 서버에만 있어요.
 */

const done = <T>(data: T) => ({ ok: true as const, data });
type Raw = Record<string, unknown>;

/* ── ① 올릴 자리 받기 ───────────────────────────────────── */

/** purpose = "backup" — 백업 가져오기의 사진(B15 ②): 'backup.import'를 할 수 있는 사람만 · 한도는 BACKUP_UPLOAD(D10-B15 ② 247) */
type BeginIn = { name: unknown; type: unknown; bytes: unknown; kind: UploadKind; backup: boolean };

export const upload_begin = defineDoor<BeginIn, UploadTicket>({
  name: "upload_begin",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const o = args[0] && typeof args[0] === "object" ? (args[0] as Record<string, unknown>) : {};
    const kind = o.kind === "font" || o.kind === "video" || o.kind === "sfx" ? o.kind : "image";
    return { ok: true, value: { name: o.name, type: o.type, bytes: o.bytes, kind, backup: o.purpose === "backup" } };
  },
  // 접속한 곳 하나에서 한 시간에 UPLOAD_IP_LOCK번까지(내용이 틀린 파일을 되풀이해 올리는 길 — 거절된 올리기는 줄이 안 남아서).
  // 백업 가져오기의 사진은 그 일을 할 수 있는 사람만 따로 센 BACKUP_UPLOAD.ipTries까지(사진이 많은 홈을 한 번에 옮기려고)
  guard: async (pre, input) => {
    if (input.backup) {
      if (!isOk(can(await pre.viewer(), "backup.import"))) return FORBIDDEN;
      const hit = await lockHit(pre.db, "upload_ip_backup", clientKey(pre.headers), { tries: BACKUP_UPLOAD.ipTries, minutes: UPLOAD_IP_LOCK.minutes }, pre.now);
      return hit.over ? { ok: false, error: "blocked", reason: "quota" } : null;
    }
    const hit = await lockHit(pre.db, "upload_ip", clientKey(pre.headers), UPLOAD_IP_LOCK, pre.now);
    return hit.over ? { ok: false, error: "blocked", reason: "quota" } : null;
  },
  run: async (ctx, input) => {
    const v = ctx.viewer;
    // 세계형: 이어진 세계가 있는 세계 전용 멤버는 그림(캐릭터 사진 — Y33) · 참여 중이면 영상도(대화 — Y45)
    if (!isOk(can(v, "file.upload")) && !((input.kind === "image" || input.kind === "video") && !input.backup && (await mayWorldUpload(ctx.tx, v, input.kind)))) return FORBIDDEN;
    if (input.backup && !isOk(can(v, "backup.import"))) return FORBIDDEN;
    if (typeof input.type !== "string" || kindOfType(input.type) !== input.kind) return invalid("type");
    if (typeof input.bytes !== "number" || !Number.isInteger(input.bytes) || input.bytes <= 0) return invalid("bytes");
    if (input.bytes > maxBytesOf(input.kind)) return { ok: false, error: "blocked", reason: "too_big" };
    // 한 사람의 한도(X1-74) — 마치지 않은 올리기 · 지난 24시간의 수 · 양
    const openSince = new Date(ctx.now.getTime() - SIGNED_URL_TTL.uploadMinutes * 60_000);
    const daySince = new Date(ctx.now.getTime() - 24 * 3600_000);
    const [q] = (await ctx.tx`
      select count(*) filter (where state = 'uploading' and created_at > ${openSince}::timestamptz)::int as open,
             count(*) filter (where created_at > ${daySince}::timestamptz)::int as day,
             coalesce(sum(bytes) filter (where created_at > ${daySince}::timestamptz), 0)::bigint as day_bytes
      from app.files where owner_id = ${v.id}`) as unknown as Raw[];
    const day = input.backup ? BACKUP_UPLOAD : UPLOAD_QUOTA;
    if (Number(q!.open) >= UPLOAD_QUOTA.open || Number(q!.day) >= day.dayFiles || Number(q!.day_bytes) + input.bytes > day.dayBytes) {
      return { ok: false, error: "blocked", reason: "quota" };
    }
    const name = typeof input.name === "string" ? input.name.slice(0, FILE_READ_LIMITS.photoName) : "사진";
    const id = newId();
    await ctx.tx`
      insert into app.files (id, owner_id, state, type, bytes, name, created_at)
      values (${id}, ${v.id}, 'uploading', ${input.type}, ${input.bytes}, ${name}, ${ctx.now}::timestamptz)`;
    const at = tmpKey(id)!;
    const url = ctx.store().presignPut(at.bucket, at.key, { type: input.type, bytes: input.bytes, ttlSec: SIGNED_URL_TTL.uploadMinutes * 60, date: ctx.now });
    return done({ upload_id: id, put_url: `${url}#t=${encodeURIComponent(input.type)}` });
  },
});

/* ── ③ 마치기 ───────────────────────────────────────────── */

type Finished = { type: string; w: number; h: number; bytes: number; variants: string[] };

export const upload_finish = defineDoor<{ id: string }, UploadDone>({
  name: "upload_finish",
  mode: "write",
  // 손님에게도 "없음"(가짜 문과 같은 답 — 내 올리기가 아니면 다 없음)
  open: "anyone",
  input: (args) => (isIdLike(args[0]) ? { ok: true, value: { id: args[0] } } : { ok: true, value: { id: "" } }),
  /**
   * 오래 걸리는 일(받기 · 확인 · 위치 정보 떼기 · 사본 · 제자리에 두기)은 여기서 — 거래 밖이에요.
   * 남의 올리기 · 마친 올리기 · 없는 번호는 아무 일도 안 하고 지나가요(문의 일이 "없음"으로 답해요 · D7 S8).
   */
  guard: async (pre, input) => {
    if (!input.id) return null;
    const v = await pre.viewer();
    if (v.id === null) return null;
    const [row] = (await pre.db`select id, type, bytes, name from app.files where id = ${input.id} and owner_id = ${v.id} and state = 'uploading'`) as unknown as Raw[];
    if (!row) return null;
    const store = pre.store();
    const tmp = tmpKey(row.id as string)!;
    const declared = Number(row.bytes);
    const type = row.type as string;
    const kind = kindOfType(type);
    const reject = async (field: string): Promise<Fail> => {
      await pre.db`delete from app.files where id = ${row.id as string} and state = 'uploading'`;
      await store.remove(tmp.bucket, [tmp.key]).catch(() => undefined);
      return invalid(field);
    };
    if (!kind) return reject("type");
    // 알린 크기보다 크면 받다가 멈춰요(서버 메모리를 지키려고)
    const got = await store.get(tmp.bucket, tmp.key, Math.min(declared, maxBytesOf(kind)));
    if (!got || got.bytes.byteLength !== declared) return reject("bytes");
    const r = await processUpload(got.bytes, type);
    if (!r.ok) return reject(r.fail.field);
    const p = r.value;
    const target = { id: row.id as string, state: "temp" as FileState, type: p.type };
    const orig = fileKey(target, "orig")!;
    await store.put(orig.bucket, orig.key, p.orig, { type: p.type, disposition: dispositionOf((row.name as string) || "file", p.type) });
    const variants = ["orig"];
    if (p.view) {
      const k = fileKey(target, "view")!;
      await store.put(k.bucket, k.key, p.view, { type: "image/webp" });
      variants.push("view");
    }
    if (p.thumb) {
      const k = fileKey(target, "thumb")!;
      await store.put(k.bucket, k.key, p.thumb, { type: "image/webp" });
      variants.push("thumb");
    }
    const finished: Finished = { type: p.type, w: p.w, h: p.h, bytes: p.orig.byteLength, variants };
    pre.note.finished = finished;
    pre.note.declared = declared;
    return null;
  },
  run: async (ctx, input) => {
    const v = ctx.viewer;
    if (!input.id || v.id === null) return NOT_FOUND;
    const [row] = (await ctx.tx`select id, name from app.files where id = ${input.id} and owner_id = ${v.id} and state = 'uploading' for update`) as unknown as Raw[];
    const f = ctx.pre.finished as Finished | undefined;
    if (!row || !f) return NOT_FOUND;
    await ctx.tx`
      update app.files set state = 'temp', type = ${f.type}, w = ${f.w}, h = ${f.h}, bytes = ${f.bytes}, variants = ${f.variants}
      where id = ${input.id}`;
    const tmp = tmpKey(input.id)!;
    const store = ctx.store();
    ctx.afterCommit(async () => {
      await store.remove(tmp.bucket, [tmp.key]);
    });
    return done({ ref: { file: input.id }, w: f.w, h: f.h, type: f.type, bytes: Number(ctx.pre.declared) });
  },
});

/* ── 그만두기 ───────────────────────────────────────────── */

export const upload_cancel = defineDoor<{ id: string }, { done: true }>({
  name: "upload_cancel",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { id: isIdLike(args[0]) ? args[0] : "" } }),
  run: async (ctx, input) => {
    if (!input.id || ctx.viewer.id === null) return NOT_FOUND;
    const gone = await ctx.tx`delete from app.files where id = ${input.id} and owner_id = ${ctx.viewer.id} and state = 'uploading' returning id`;
    if (!gone.length) return NOT_FOUND;
    const tmp = tmpKey(input.id)!;
    const store = ctx.store();
    ctx.afterCommit(async () => {
      await store.remove(tmp.bucket, [tmp.key]);
    });
    return done({ done: true as const });
  },
});

/* ── 보기 ───────────────────────────────────────────────── */

function urlOf(ctxStore: () => import("../storage").Store, f: FileLite, purpose: Purpose, now: Date): ImageUrl | null {
  const url = fileUrl(ctxStore(), f, purpose, now);
  return url ? { url, w: f.w, h: f.h, name: f.name, ...(kindOfType(f.type) === "video" ? { video: true as const } : {}) } : null;
}

/** 그림 한 장의 보기 주소 — 못 읽으면 없는 것처럼(그 칸은 빈칸 — D4 3-11) */
export const file_url = defineDoor<{ ref: unknown }, ImageUrl>({
  name: "file_url",
  mode: "read",
  open: "anyone",
  input: (args) => ({ ok: true, value: { ref: args[0] } }),
  run: async (ctx, input) => {
    const [f] = await readableFiles(ctx.tx, [input.ref]);
    const u = f ? urlOf(ctx.store, f, "view", ctx.now) : null;
    return u ? done(u) : NOT_FOUND;
  },
});

/** 원본 받기(D4 4-2 [원본 내려받기] · 페어 [원본 한 번에 받기]) — SIGNED_URL_TTL의 내려받기 값만큼 사는 주소 */
export const file_original = defineDoor<{ ref: unknown }, ImageUrl>({
  name: "file_original",
  mode: "read",
  open: "anyone",
  input: (args) => ({ ok: true, value: { ref: args[0] } }),
  run: async (ctx, input) => {
    const [f] = await readableFiles(ctx.tx, [input.ref]);
    const u = f ? urlOf(ctx.store, f, "download", ctx.now) : null;
    return u ? done(u) : NOT_FOUND;
  },
});

/**
 * 그림 주소를 묶어 받기(서버에만 있는 문 — 화면은 file_url을 부르고 브라우저 쪽 문이 모아 보내요 · 24 문서 5-1 "화면 하나 5번").
 * 칸마다 file_url 하나와 같은 답(못 읽으면 null). 한 번에 FILE_URL_BATCH.max개까지.
 */
export const file_urls = defineDoor<{ refs: unknown[] }, (ImageUrl | null)[]>({
  name: "file_urls",
  mode: "read",
  open: "anyone",
  input: (args) => {
    const refs = args[0];
    if (!Array.isArray(refs) || refs.length < 1 || refs.length > FILE_URL_BATCH.max) return { ok: false, fail: invalid("refs") };
    return { ok: true, value: { refs } };
  },
  run: async (ctx, input) => {
    const files = await readableFiles(ctx.tx, input.refs);
    return done(files.map((f) => (f ? urlOf(ctx.store, f, "view", ctx.now) : null)));
  },
});

/** 앨범에서 고르기 — 내가 읽을 수 있는 앨범 사진만(잠긴 글 · 남의 비공개 · 못 보는 게시판은 읽기 규칙이 빼요) · 새것부터 */
export const list_album_photos = defineDoor<{ page: unknown; device: unknown }, AlbumPhotoPage>({
  name: "list_album_photos",
  mode: "read",
  open: "anyone",
  input: (args) => {
    const o = args[0] && typeof args[0] === "object" ? (args[0] as Record<string, unknown>) : {};
    return { ok: true, value: { page: o.page, device: o.device } };
  },
  run: async (ctx, input) => {
    const per = input.device === "mobile" ? ALBUM_PICK_PER.mobile : ALBUM_PICK_PER.pc;
    // 목록을 짜는 데는 가벼운 칸만(24 문서 R2) — 주소는 이 쪽의 줄에만
    const rows = (await ctx.tx`
      select p.id as post_id, p.title, p.vis, p.created_at, b.view,
             f.id, f.state, f.type, f.variants, f.w, f.h, f.name
      from app.posts p
      join app.boards b on b.id = p.board_id and b.t = 'board' and b.kind = 'album'
      join app.files f on f.id = p.data -> 'img' ->> 'file' and f.state = 'post' and f.post_id = p.id
      where p.deleted_at is null
      order by p.created_at desc, p.id`) as unknown as Raw[];
    const total = rows.length;
    const pages = Math.max(1, Math.ceil(total / per));
    const page = Math.min(Math.max(1, Math.floor(Number(input.page) || 1)), pages);
    const out: AlbumPhoto[] = [];
    for (const r of rows.slice((page - 1) * per, page * per)) {
      const f: FileLite = { id: r.id as string, state: r.state as FileState, type: r.type as string, variants: (r.variants as string[]) ?? [], w: Number(r.w), h: Number(r.h), name: (r.name as string) ?? "" };
      const url = fileUrl(ctx.store(), f, "thumb", ctx.now);
      if (!url) continue;
      out.push({
        post_id: r.post_id as string,
        title: r.title as string,
        reach: reachOf(r.view as BoardView, r.vis as Visibility),
        w: f.w,
        h: f.h,
        url,
        created_at: (r.created_at as Date).toISOString(),
      });
    }
    return done({ rows: out, page, pages, total });
  },
});
