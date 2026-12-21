import "server-only";
import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import { BACKUP_PART, SIGNED_URL_TTL } from "@/lib/config/limits";
import { readManifest } from "@/lib/data/fake/backupFile";
import type { AutoBackupRow, BackupManifest, BackupPreview, Fail } from "@/lib/data/types";
import { applyBackup, filePlan, linkPeople, replaceLoss, type Mode } from "../backup/apply";
import { makeAutoBackup } from "../backup/auto";
import { pickBackup, remapFiles, tableCols, type Col, type Picked } from "../backup/read";
import { sealOf } from "../backup/seal";
import { STAGE_TYPE, newStageId, readAutoBackup, readStageToken, readStaged, stageKey, stageToken, unpackJson } from "../backup/stage";
import { refreshAppManifest } from "../appManifest";
import { writeAudit } from "../audit";
import type { Db } from "../db";
import { FORBIDDEN, NOT_FOUND, defineDoor, invalid, type GuardCtx } from "../door";
import { isIdLike, newId } from "../ids";
import { noteCoBackup } from "../notify/make";
import { ensureSecret } from "../secrets";

/**
 * 서버 문 — 제어판 › 휴지통 · 백업 › [백업] 탭의 가져오기 · 되돌리기(백엔드 B15 ② · D5 8-6 · 9장 · D8 5장 · X1-03 · X1-77 ·
 * D7 K1 · K4 ~ K10 · K13 · K14 · R22 · G18). 이름과 답의 모양은 가짜 문(lib/data/fake/backup.ts)과 같아요.
 * 브라우저 쪽 문(lib/data/server/backup.ts)이 화면의 부름(파일 자료를 통째로 넘김)을 아래 차례로 바꿔 불러요.
 *
 * 누가: 'backup.import'(주인 · "백업 가져오기"를 맡은 공동 작성자) — 그 밖은 아무것도 안 읽고 거절(K1-b · I3-backup).
 *
 * - backup_stage({ bytes }) — 서버에만 있는 문(Z45): 눌러 담은 자료 묶음을 올릴 비공개 통의 임시 자리(`bk/in-…`)와 올리기 주소.
 * - backup_preview({ stage, file_ids }) — 그 파일을 꺼내 읽고 다듬어(read.ts) 요약 + 통과표(stage) + 올려야 할 사진 번호(need).
 *   도장이 맞고 홈 번호가 같을 때만 "같은 홈"(X1-03 · K13).
 * - backup_import({ stage, mode, confirm, photos }) — 통과표 · 홈 이름 확인 → 파일을 **다시** 꺼내 지문이 같은지(X1-77) →
 *   올린 사진을 확인 → **지금 홈을 자동 백업(가져오기 직전)** → 거래 하나로 들여놓기(apply.ts). 실패하면 홈은 그대로 · 직전 백업은 남아요(K9).
 * - backup_restore_preview(id) · backup_restore({ id, confirm }) — 자동 백업 파일을 서버 안에서 꺼내(주소 없음 — S11) "바꾸기"와 같은 길로.
 * 무거운 일(저장소에서 꺼내기 · 풀기 · 다듬기 · 자동 백업 만들기)은 문 앞 걸음(거래 밖)에서 해요. 문의 일은 거래 안에서 권한을 **다시** 봐요.
 * 알림: 가져온 글은 알림을 안 만들어요. 공동 작성자가 가져오거나 되돌리면 주인에게 한 줄(G18 · noteCoBackup). 관리 기록 한 줄.
 */

type Raw = Record<string, unknown>;
const done = <T>(data: T) => ({ ok: true as const, data });
const isObj = (x: unknown): x is Raw => !!x && typeof x === "object" && !Array.isArray(x);
type ImportOut = { mode: Mode; narrowed: number; missing_photos: number; skipped: number };

/** 문 앞 걸음의 공통: 그 사람이 가져오기를 할 수 있나(아니면 아무것도 안 읽어요) */
async function gate(pre: GuardCtx): Promise<Viewer | null> {
  const v = await pre.viewer();
  return isOk(can(v, "backup.import")) && v.id !== null ? v : null;
}

/** 임시 자리의 자료 묶음 → 겉봉 · 다듬은 자료 · 같은 홈인가 */
type Opened = { manifest: BackupManifest; picked: Picked; same: boolean; cols: Map<string, Col[]> };

async function openStaged(db: Db, gz: Uint8Array): Promise<Opened | Fail> {
  const o = unpackJson(gz);
  if (!isObj(o)) return invalid("data");
  const manifest = readManifest(o.manifest);
  if (!manifest) return invalid("manifest");
  const cols = await tableCols(db);
  const [h] = (await db`select home_id from app.home_private limit 1`) as unknown as Raw[];
  const key = await ensureSecret(db, "backup_key");
  // 도장이 맞고 홈 번호가 같을 때만 "같은 홈"(X1-03) — 도장이 없거나 틀리면 다른 홈의 파일처럼 다뤄요(K13)
  const same = isObj(o.data) && manifest.home_id === (h?.home_id as string) && sealOf(key, manifest.home_id, manifest.made_at, o.data) === manifest.seal;
  const picked = pickBackup(o.data, cols, same);
  if (!picked) return invalid("data");
  return { manifest, picked, same, cols };
}

/* ── ① 임시 자리 받기 ─────────────────────────────────── */

export const backup_stage = defineDoor<{ bytes: unknown }, { id: string; put_url: string }>({
  name: "backup_stage",
  mode: "write",
  open: "anyone",
  input: (args) => ({ ok: true, value: { bytes: isObj(args[0]) ? args[0].bytes : undefined } }),
  run: async (ctx, { bytes }) => {
    if (!isOk(can(ctx.viewer, "backup.import")) || ctx.viewer.id === null) return FORBIDDEN;
    if (typeof bytes !== "number" || !Number.isInteger(bytes) || bytes <= 0) return invalid("bytes");
    if (bytes > BACKUP_PART.gzBytes) return { ok: false, error: "blocked", reason: "too_big" };
    const id = newStageId();
    const url = ctx.store().presignPut("priv", stageKey(id)!, { type: STAGE_TYPE, bytes, ttlSec: SIGNED_URL_TTL.uploadMinutes * 60, date: ctx.now });
    return done({ id, put_url: `${url}#t=${encodeURIComponent(STAGE_TYPE)}` });
  },
});

/* ── ② 가져오기 전 요약 ─────────────────────────────────── */

type PreviewOut = BackupPreview & { stage: string; need: string[] };

export const backup_preview = defineDoor<{ stage: unknown; file_ids: string[] }, PreviewOut>({
  name: "backup_preview",
  mode: "read",
  open: "anyone",
  // 백업 속 번호가 이 홈의 파일 · 빠진 파일의 자리(files_gone — 아무도 못 읽는 자리)에 있는지 봐야 해서 서버 그대로 읽어요(줄은 안 내보내요)
  reads: "server",
  input: (args) => {
    const o = isObj(args[0]) ? args[0] : {};
    const ids = Array.isArray(o.file_ids) ? o.file_ids.filter((x): x is string => typeof x === "string" && isIdLike(x)).slice(0, 50_000) : [];
    return { ok: true, value: { stage: o.stage, file_ids: ids } };
  },
  guard: async (pre, input) => {
    const v = await gate(pre);
    if (!v) return FORBIDDEN;
    if (typeof input.stage !== "string" || !stageKey(input.stage)) return invalid("file");
    const got = await readStaged(pre.store(), input.stage);
    if (!got) return invalid("file");
    const opened = await openStaged(pre.db, got.gz);
    if ("ok" in opened) return opened;
    const key = await ensureSecret(pre.db, "backup_key");
    pre.note.opened = opened;
    pre.note.token = stageToken(key, input.stage, got.sha, v.id!, pre.now);
    return null;
  },
  run: async (ctx, input) => {
    const v = ctx.viewer;
    if (!isOk(can(v, "backup.import"))) return FORBIDDEN;
    const c = ctx.pre.opened as Opened | undefined;
    if (!c) return FORBIDDEN;
    const byOwner = v.role === "owner";
    const plan = await filePlan(ctx.tx, c.picked, c.same, new Set(input.file_ids));
    return done<PreviewOut>({
      title: c.manifest.title,
      made_at: c.manifest.made_at,
      made_with: c.manifest.made_with,
      counts: c.manifest.counts,
      same_home: c.same,
      link_people: c.same ? [] : await linkPeople(ctx.tx, c.picked, byOwner),
      authors_kept: c.same || byOwner,
      ...(await replaceLoss(ctx.tx, v, c.picked)),
      skipped: c.picked.skipped,
      missing_photos: plan.missing,
      stage: ctx.pre.token as string,
      need: plan.need,
    });
  },
});

/* ── ③ 가져오기 ───────────────────────────────────────────── */

type ImportIn = { stage: unknown; mode: unknown; confirm: unknown; photos: Map<string, string> };

/** 가져오기 · 되돌리기의 문의 일(거래 안) — 권한 · 홈 이름을 다시 보고 들여놓기 · 기록 */
async function runImport(ctx: Parameters<Parameters<typeof defineDoor>[0]["run"]>[0], c: { picked: Picked; same: boolean; cols: Map<string, Col[]> }, mode: Mode, confirm: unknown, uploads: Map<string, string>, what: "import" | "restore", kind?: AutoBackupRow["kind"]) {
  const v = ctx.viewer;
  if (!isOk(can(v, "backup.import")) || v.id === null) return FORBIDDEN;
  const [h] = (await ctx.tx`select name from app.home_public limit 1`) as unknown as Raw[];
  if (confirm !== h?.name) return invalid("confirm");
  let out;
  try {
    out = await applyBackup(ctx, c.picked, { mode, same: c.same, viewer: v, uploads, now: ctx.now, cols: c.cols });
  } catch (e) {
    // 값이 DB의 규칙(길이 · 모양 · 겹침)에 안 맞으면 통째로 없던 일 · "자료가 틀림"(DB가 낸 글은 안 실어요 — S12)
    const code = (e as { code?: unknown })?.code;
    if (typeof code === "string" && (code.startsWith("22") || code.startsWith("23"))) {
      // 어느 표 · 어느 규칙에 걸렸는지만 서버 기록에(값은 안 남겨요 — 표 · 규칙 · 칸 이름뿐) · 고침 2026-12-19(시험용 홈에서 이유를 못 찾음)
      const x = e as { table_name?: unknown; constraint_name?: unknown; column_name?: unknown };
      const name = (v: unknown) => (typeof v === "string" && /^[a-z0-9_]{1,63}$/.test(v) ? v : "-");
      console.error(`[backup] ${what} refused code=${code} table=${name(x.table_name)} constraint=${name(x.constraint_name)} column=${name(x.column_name)}`);
      return invalid("data");
    }
    throw e;
  }
  await ctx.tx`insert into app.backup_log (id, at, by_id, what) values (${newId()}, ${ctx.now}::timestamptz, ${v.id}, ${what === "restore" ? "restore" : mode === "replace" ? "import_replace" : "import_merge"})`;
  await writeAudit(ctx.tx, ctx.now, v.id, what === "restore" ? "backup.restore" : "backup.import", null, what === "restore" ? { kind } : { mode });
  refreshAppManifest(ctx); // 홈 이름 · 앱 이름 · 아이콘 · 대표 테마가 백업의 것으로 바뀌었을 수 있어요
  await noteCoBackup(ctx, v, what); // 가져온 글은 알림을 안 만들고, 공동 작성자가 했다는 것만 주인에게(D8 4-2 · G18)
  return { ok: true as const, out };
}

export const backup_import = defineDoor<ImportIn, ImportOut>({
  name: "backup_import",
  mode: "write",
  open: "anyone",
  input: (args) => {
    const o = isObj(args[0]) ? args[0] : {};
    const photos = new Map<string, string>();
    if (isObj(o.photos)) for (const [k, x] of Object.entries(o.photos).slice(0, 50_000)) if (isIdLike(k) && isIdLike(x)) photos.set(k, x as string);
    return { ok: true, value: { stage: o.stage, mode: o.mode, confirm: o.confirm, photos } };
  },
  guard: async (pre, input) => {
    const v = await gate(pre);
    if (!v) return FORBIDDEN;
    if (input.mode !== "merge" && input.mode !== "replace") return invalid("mode");
    const [h] = (await pre.db`select name from app.home_public limit 1`) as unknown as Raw[];
    if (input.confirm !== h?.name) return invalid("confirm");
    const key = await ensureSecret(pre.db, "backup_key");
    const t = readStageToken(key, input.stage, v.id!, pre.now);
    if (!t) return invalid("file");
    const store = pre.store();
    const got = await readStaged(store, t.id);
    // 요약을 본 뒤에 파일이 바뀌었으면 거절(X1-77) — 파일을 다시 골라요
    if (!got || got.sha !== t.sha) return invalid("file");
    const opened = await openStaged(pre.db, got.gz);
    if ("ok" in opened) return opened;
    // 올린 사진: 내가 막 올려 확인까지 마친 파일(아직 안 붙음)만 · 백업 속 파일 줄이 있는 번호만
    const want = new Set(opened.picked.rows.files.map((f) => f.id as string));
    const pairs = [...input.photos].filter(([x]) => want.has(x));
    const mine = pairs.length ? new Set(((await pre.db`select id from app.files where id = any(${pairs.map(([, l]) => l)}) and owner_id = ${v.id} and state = 'temp'`) as unknown as Raw[]).map((r) => r.id as string)) : new Set<string>();
    const uploads = new Map(pairs.filter(([, l]) => mine.has(l)));
    remapFiles(opened.picked, opened.cols, uploads);
    // 지금 홈을 남겨 둬요 — 실패하면 문은 서버 오류로 끝나고 아무것도 안 바뀌어요(K9)
    await makeAutoBackup(pre.db, store, "before_import", pre.now);
    pre.note.opened = opened;
    pre.note.uploads = uploads;
    pre.note.stageId = t.id;
    return null;
  },
  run: async (ctx, input) => {
    const c = ctx.pre.opened as Opened | undefined;
    if (!c) return FORBIDDEN;
    const r = await runImport(ctx, c, input.mode as Mode, input.confirm, ctx.pre.uploads as Map<string, string>, "import");
    if (!("out" in r)) return r;
    const store = ctx.store();
    const key = stageKey(ctx.pre.stageId as string)!;
    ctx.afterCommit(async () => {
      await store.remove("priv", [key]).catch(() => undefined);
    });
    return done<ImportOut>({ mode: input.mode as Mode, narrowed: r.out.narrowed, missing_photos: r.out.missing, skipped: c.picked.skipped });
  },
});

/* ── ④ 자동 백업으로 되돌리기(D8 5장) ──────────────────────── */

type AutoOpened = { row: { id: string; kind: AutoBackupRow["kind"]; at: string }; picked: Picked; cols: Map<string, Col[]> };

async function openAuto(pre: GuardCtx, id: unknown): Promise<AutoOpened | null> {
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{8,80}$/.test(id)) return null;
  const [row] = (await pre.db`select id, kind, at from app.auto_backups where id = ${id}`) as unknown as Raw[];
  if (!row) return null;
  const got = await readAutoBackup(pre.store(), id);
  const [h] = (await pre.db`select home_id from app.home_private limit 1`) as unknown as Raw[];
  if (!got || got.home_id !== h?.home_id) return null;
  const cols = await tableCols(pre.db);
  const picked = pickBackup(got.data, cols, true);
  if (!picked) return null;
  const at = row.at instanceof Date ? row.at.toISOString() : String(row.at);
  return { row: { id, kind: row.kind as AutoBackupRow["kind"], at }, picked, cols };
}

export const backup_restore_preview = defineDoor<{ id: unknown }, { at: string; kind: AutoBackupRow["kind"]; widen_back: number; trash_gone: number }>({
  name: "backup_restore_preview",
  mode: "read",
  open: "anyone",
  // 자동 백업의 내용은 서버 안에서만 읽어요(주소 0 — S11) · 휴지통 수는 서버 그대로 읽는 목록(trash_list와 같은 거르기)
  reads: "server",
  input: (args) => ({ ok: true, value: { id: args[0] } }),
  guard: async (pre, input) => {
    if (!(await gate(pre))) return FORBIDDEN;
    const a = await openAuto(pre, input.id);
    if (!a) return NOT_FOUND;
    pre.note.auto = a;
    return null;
  },
  run: async (ctx) => {
    if (!isOk(can(ctx.viewer, "backup.import"))) return FORBIDDEN;
    const a = ctx.pre.auto as AutoOpened | undefined;
    if (!a) return NOT_FOUND;
    return done({ at: a.row.at, kind: a.row.kind, ...(await replaceLoss(ctx.tx, ctx.viewer, a.picked)) });
  },
});

export const backup_restore = defineDoor<{ id: unknown; confirm: unknown }, { at: string }>({
  name: "backup_restore",
  mode: "write",
  open: "anyone",
  input: (args) => {
    const o = isObj(args[0]) ? args[0] : {};
    return { ok: true, value: { id: o.id, confirm: o.confirm } };
  },
  guard: async (pre, input) => {
    if (!(await gate(pre))) return FORBIDDEN;
    const [h] = (await pre.db`select name from app.home_public limit 1`) as unknown as Raw[];
    if (input.confirm !== h?.name) return invalid("confirm");
    const a = await openAuto(pre, input.id);
    if (!a) return NOT_FOUND;
    // 되돌리기도 지금 홈을 먼저 남겨요(되돌린 것을 다시 되돌릴 수 있게 — 가짜 문과 같음). 읽은 다음에 만들어서, 개수를 넘어 지워지는 것이 이 백업이어도 괜찮아요
    await makeAutoBackup(pre.db, pre.store(), "before_import", pre.now);
    pre.note.auto = a;
    return null;
  },
  run: async (ctx, input) => {
    const a = ctx.pre.auto as AutoOpened | undefined;
    if (!a) return NOT_FOUND;
    const r = await runImport(ctx, { picked: a.picked, same: true, cols: a.cols }, "replace", input.confirm, new Map(), "restore", a.row.kind);
    if (!("out" in r)) return r;
    return done({ at: a.row.at });
  },
});
