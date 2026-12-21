import "server-only";
import { randomBytes } from "node:crypto";
import { can, isOk } from "@/lib/auth/can";
import { ENGINE_VERSION, FILE_MAGIC } from "@/lib/config/keys";
import { BACKUP_LINK, FILE_SPEC } from "@/lib/config/limits";
import type { BackupLogRow, BackupMadeLinks, BackupManifest, BackupStatus } from "@/lib/data/types";
import { VIDEO_MIMES } from "@/lib/media/sniff";
import { snapshotOnce } from "../backup/auto";
import { sealOf } from "../backup/seal";
import { FORBIDDEN, defineDoor, invalid } from "../door";
import { fileKey, type FileState } from "../files/keys";
import { noteCoBackup } from "../notify/make";
import { ensureSecret } from "../secrets";

/**
 * 서버 문 — 제어판 › 휴지통 · 백업 › [백업] 탭의 만들기 쪽(백엔드 B15 ① · D5 8장 · D8 5장 · X1-03 · D7 K1 · K3 · S11).
 * 가져오기 · 되돌리기(backup_preview · backup_import · backup_restore_preview · backup_restore)는 B15 ②예요.
 *
 * 누가: "백업 · 휴지통 비우기"(backup.create · 기록은 backup.log — 같은 스위치). 그 밖은 거절(I3-backup-a · K1-a).
 *
 * - backup_status: 마지막 백업 · 알림 스위치 · 크기 짐작 · 백업 기록 · 자동 백업 목록(언제 · 왜 · 크기만 — 내용 · 주소는 안 실어요 · S11).
 * - backup_remind_set: 한 달마다 백업 알려 주기(홈 안쪽 설정).
 * - backup_make: 자료 묶음을 **한 순간의 모습**으로 읽어(db/snapshot.mjs — 자동 백업과 같은 함수) 비공개 통 `bk/<번호>.json`에 두고
 *   잠깐 쓰는 주소를 줘요. 사진 원본을 고르면 그 파일들의 잠깐 쓰는 주소도(BACKUP_LINK). 브라우저가 받아 zip으로 묶어요
 *   (lib/data/server/backup.ts → lib/pack/backupFile.ts). `bk/`의 파일은 날마다 도는 일이 DAILY_RUN.orphanHours 뒤에 지워요.
 *   겉봉의 도장(X1-03)은 서버가 찍어요(lib/server/backup/seal.ts). 공동 작성자가 만들면 주인에게 알림 한 줄(G18-a).
 */

type Raw = Record<string, unknown>;
const done = <T>(data: T) => ({ ok: true as const, data });
const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v));
const isVideo = (t: string) => (VIDEO_MIMES as readonly string[]).includes(t);

/* 크기 짐작(만들지 않고) — 자료 = 표 줄의 글자 크기 합(휴지통에 있는 것 빼고 · db/snapshot.mjs의 표와 같은 목록) · 사진 · 영상 = 파일 표의 원본 크기 */

export const backup_status = defineDoor<null, BackupStatus>({
  name: "backup_status",
  mode: "read",
  open: "anyone",
  // 크기 짐작은 모든 글의 크기 합이라(공동 작성자에게 안 보이는 비공개 글 포함 — 숫자 하나뿐) 서버 그대로 읽어요. 줄은 하나도 안 내보내요
  reads: "server",
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => {
    if (!isOk(can(ctx.viewer, "backup.create"))) return FORBIDDEN;
    const tx = ctx.tx;
    const [last] = (await tx`select at from app.backup_log where what = 'make' order by at desc limit 1`) as unknown as Raw[];
    const [hp] = (await tx`select backup_remind from app.home_private limit 1`) as unknown as Raw[];
    // 표마다 줄 글자 크기의 합(물음 하나 — 숫자 하나만 받아요)
    const [sz] = (await tx`
      select (
        (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.boards x where x.deleted_at is null)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.posts x where x.deleted_at is null)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.post_secrets x)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.comments x where x.deleted_at is null)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.memo_entries x where x.deleted_at is null)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.log_heads x)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.log_chunks x)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.log_speakers x)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.post_links x)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.themes x)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.widgets x where x.deleted_at is null)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.placed_stickers x)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.calendar_events x)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.calendar_colors x)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.calendar_stickers x)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.calendar_memos x)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.ddays x)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.link_banners x)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.stickers x)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.color_sets x)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.w_worlds x where x.deleted_at is null)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.w_world_private x)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.w_world_people x)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.w_characters x)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.w_rooms x)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.w_messages x)
      + (select coalesce(sum(octet_length(to_jsonb(x)::text)), 0) from app.w_gm_log x)
      )::bigint as n`) as unknown as Raw[];
    const base = Number(sz?.n ?? 0);
    const files = (await tx`
      select type, count(*)::int as n, coalesce(sum(bytes), 0)::bigint as b from app.files
      where state in ('post', 'decor', 'face', 'dday', 'w_world', 'w_design', 'w_char', 'w_msg', 'w_mat') and draft_id is null and w_ref is distinct from 'draft' group by type`) as unknown as Raw[];
    const size = { base, photos: 0, videos: 0, photo_n: 0, video_n: 0 };
    for (const f of files) {
      if (isVideo(f.type as string)) {
        size.videos += Number(f.b);
        size.video_n += Number(f.n);
      } else {
        size.photos += Number(f.b);
        size.photo_n += Number(f.n);
      }
    }
    const canLog = isOk(can(ctx.viewer, "backup.log"));
    const log = canLog
      ? ((await tx`select b.id, b.at, b.what, m.nickname from app.backup_log b left join app.members m on m.id = b.by_id order by b.at desc, b.id limit 200`) as unknown as Raw[]).map((r) => ({
          id: r.id as string,
          at: iso(r.at),
          by_name: (r.nickname as string | null) ?? null,
          what: r.what as BackupLogRow["what"],
        }))
      : [];
    const auto = ((await tx`select id, kind, at, bytes from app.auto_backups order by at desc, id`) as unknown as Raw[]).map((r) => ({ id: r.id as string, kind: r.kind as BackupStatus["auto"][number]["kind"], at: iso(r.at), bytes: Number(r.bytes) }));
    return done<BackupStatus>({ last_at: last ? iso(last.at) : null, remind: hp?.backup_remind !== false, size, log, auto });
  },
});

export const backup_remind_set = defineDoor<{ on: unknown }, { remind: boolean }>({
  name: "backup_remind_set",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { on: args[0] } }),
  run: async (ctx, { on }) => {
    if (!isOk(can(ctx.viewer, "backup.create"))) return FORBIDDEN;
    if (typeof on !== "boolean") return invalid("remind");
    await ctx.tx`update app.home_private set backup_remind = ${on}, updated_at = ${ctx.now}::timestamptz`;
    return done({ remind: on });
  },
});

type MakeIn = { photos: boolean; videos: boolean };

export const backup_make = defineDoor<MakeIn, BackupMadeLinks>({
  name: "backup_make",
  mode: "write",
  open: "anyone",
  input: (args) => {
    const o = args[0] && typeof args[0] === "object" && !Array.isArray(args[0]) ? (args[0] as Raw) : {};
    const photos = o.photos === true;
    return { ok: true, value: { photos, videos: photos && o.videos !== false } };
  },
  /**
   * 무거운 일(모든 표 읽기 · 저장소에 두기)은 여기서 — 거래 밖에서 · 한 순간의 모습으로(R22).
   * 권한이 없으면 아무것도 안 읽고 거절해요(손님이 두드려도 DB · 저장소 일 0). 문의 일이 거래 안에서 권한을 **다시** 봐요.
   */
  guard: async (pre, input) => {
    const v = await pre.viewer();
    if (!isOk(can(v, "backup.create"))) return FORBIDDEN;
    const snap = await snapshotOnce(pre.db);
    const key = await ensureSecret(pre.db, "backup_key");
    const madeAt = pre.now.toISOString();
    const store = pre.store();
    const id = randomBytes(15).toString("base64url");
    const dataKey = `bk/${id}.json`;
    await store.put("priv", dataKey, new Uint8Array(Buffer.from(JSON.stringify(snap.data), "utf8")), { type: "application/json" });
    const ttlSec = BACKUP_LINK.minutes * 60;
    const files: BackupMadeLinks["files"] = [];
    if (input.photos) {
      for (const f of snap.data.files as Raw[]) {
        const type = String(f.type);
        if (!input.videos && isVideo(type)) continue;
        if (!Array.isArray(f.variants) || !(f.variants as string[]).includes("orig")) continue;
        const at = fileKey({ id: String(f.id), state: f.state as FileState, type }, "orig");
        const ext = at?.key.split(".").pop();
        if (!at || !ext) continue;
        files.push({ id: String(f.id), path: `files/${String(f.id).replace(/[^A-Za-z0-9_-]/g, "_")}.${ext}`, type, bytes: Number(f.bytes), url: store.presignGet(at.bucket, at.key, { ttlSec, date: pre.now }) });
      }
    }
    const [h] = (await pre.db`select name from app.home_public limit 1`) as unknown as Raw[];
    const manifest: BackupManifest = {
      magic: FILE_MAGIC,
      kind: "backup",
      spec: FILE_SPEC,
      engine_min: ENGINE_VERSION,
      made_with: ENGINE_VERSION,
      made_at: madeAt,
      title: (h?.name as string) ?? "",
      home_id: snap.home_id,
      counts: snap.counts,
      files: [],
      seal: sealOf(key, snap.home_id, madeAt, snap.data),
    };
    pre.note.made = { manifest, data_url: store.presignGet("priv", dataKey, { ttlSec, date: pre.now }), files } satisfies BackupMadeLinks;
    return null;
  },
  run: async (ctx) => {
    const v = ctx.viewer;
    if (!isOk(can(v, "backup.create")) || v.id === null) return FORBIDDEN;
    const made = ctx.pre.made as BackupMadeLinks | undefined;
    if (!made) return FORBIDDEN;
    await ctx.tx`insert into app.backup_log (id, at, by_id, what) values (${randomBytes(15).toString("base64url")}, ${made.manifest.made_at}::timestamptz, ${v.id}, 'make')`;
    await noteCoBackup(ctx, v, "make"); // 공동 작성자면 주인에게 알림(D8 4-2 · G18-a)
    return done(made);
  },
});
