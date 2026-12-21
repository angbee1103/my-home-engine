import "server-only";
import { generateKeyPairSync } from "node:crypto";
import { DELEGATE_KEYS } from "@/lib/config/keys";
import { AGE_NOTICE, HOME_0, HOME_TZ, SETUP_LOCK, SETUP_SECRET_MIN } from "@/lib/config/limits";
import type { InstallState, SetupCheck } from "@/lib/data/types";
import { checkAccountPassword, checkHomeName, checkLoginId, checkNickname } from "@/lib/data/validate";
import { nameKey } from "@/lib/text/names";
import { refreshAppManifest } from "../appManifest";
import { sameSecret } from "../codes";
import type { Db, Tx } from "../db";
import { NOT_FOUND, defineDoor, invalid, type GuardCtx } from "../door";
import { checkStorage } from "../files/check";
import type { Store } from "../storage";
import { homeTimeZone, setupSecret } from "../env";
import { newId } from "../ids";
import { hashPassword } from "../password";
import { clientKey, lockHit, rateClear } from "../rate";
import { ensureSecret } from "../secrets";
import { CAL_COLORS_0 } from "@/lib/data/calendarInput";
import { THEME_0 } from "@/lib/data/themeInput";
import { writeTheme } from "../themeRows";

/**
 * 설치의 문 셋(D8 7-1 · X1-08 · 25 문서 6장 B2) — 가짜 문(lib/data/fake/install.ts)과 같은 이름 · 같은 답.
 *
 * - `install_state`: 누구나 · 답은 ready / setup / broken 한 칸뿐(홈 내용 0).
 * - 설치 세 걸음(비밀 값 → 연결 점검 → 주인 계정)은 **주인이 0명이고 설치를 마친 적도 없을 때만** 열려요. 아니면 없는 길과 같은 답.
 *   한 번 마치면 영영 닫혀요(그 뒤 주인 줄이 없어져도 broken — 다시 안 열림).
 * - 설치 비밀 값은 서버 설정(SETUP_SECRET)에만 있어요. 없거나 SETUP_SECRET_MIN보다 짧으면 맞게 넣어도 못 가요(S16).
 *   틀리면 SETUP_LOCK — 접속한 곳마다 **먼저 세고 나서** 견줘요(X1-18 · R20). 비밀 값은 어떤 답에도 실리지 않아요.
 * - 주인 계정을 만들면 한 거래로: 주인 한 명 · 설치한 날 · 새 홈 번호 · 홈의 처음 값 · 처음 테마(B10 · THEME_0) · 일정 색 넷(B11 · CAL_COLORS_0) · 맡기기 처음 값 · 시간대 · 백업 도장 열쇠 ·
 *   푸시 열쇠 · 관리 기록 한 줄 · 주인으로 로그인. 둘이 동시에 눌러도 한 명만(R1 — 설치한 날을 "비어 있을 때만" 적어요).
 */

type State = InstallState["state"];

async function stateOf(q: Db | Tx): Promise<State> {
  const [r] = await q`
    select exists (select 1 from app.members where role = 'owner') as owner,
           (select installed_at from app.home_private limit 1) as installed`;
  if (r!.owner === true) return "ready";
  return r!.installed ? "broken" : "setup";
}

const LOCKED = { ok: false as const, error: "blocked" as const, reason: "locked", left: 0 };
const wrong = (left: number) => ({ ok: false as const, error: "blocked" as const, reason: left <= 0 ? "locked" : "wrong", left });

/** 설치 화면이 열려 있나 → 서버 설정에 비밀 값이 있나 → 접속한 곳마다 먼저 세기(문의 일보다 앞 · 거래 밖) */
async function setupGuard(pre: GuardCtx) {
  if ((await stateOf(pre.db)) !== "setup") return NOT_FOUND;
  const secret = setupSecret();
  if (!secret) return { ok: false as const, error: "blocked" as const, reason: "no_secret" };
  if (secret.length < SETUP_SECRET_MIN) return { ok: false as const, error: "blocked" as const, reason: "short_secret" };
  const hit = await lockHit(pre.db, "setup", clientKey(pre.headers), SETUP_LOCK, pre.now);
  if (hit.over) return LOCKED;
  pre.note.left = hit.left;
  return null;
}

const leftOf = (pre: Readonly<Record<string, unknown>>) => (typeof pre.left === "number" ? pre.left : 0);
const objectArg = (args: readonly unknown[]): Record<string, unknown> => (args[0] && typeof args[0] === "object" ? (args[0] as Record<string, unknown>) : {});

export const install_state = defineDoor<null, InstallState>({
  name: "install_state",
  mode: "read",
  open: "anyone",
  reads: "server", // 주인이 없을 때도 답해야 해서(그때는 읽기 규칙이 모든 표를 0줄로 돌려줘요)
  beforeReady: true,
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => ({ ok: true, data: { state: await stateOf(ctx.tx) } }),
});

/** 연결 점검 줄(D8 7-2 가운데 설치 때 보는 것) — 비밀 값을 맞힌 사람에게만 */
async function setupChecks(tx: Tx, store: () => Store): Promise<SetupCheck[]> {
  const [r] = await tx`
    select count(*)::int as n from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'app' and c.relkind in ('r', 'p') and not c.relrowsecurity`;
  const off = r!.n as number;
  return [
    { key: "db", ok: true, note: "DB에 닿았어요" },
    { key: "rls", ok: off === 0, note: off === 0 ? "모든 표에 보안 규칙이 켜져 있어요" : `보안 규칙이 꺼진 표가 ${off}개 있어요` },
    // 사진 저장소: 통 둘에 쓰고 읽고 지워 봐요(B5 · lib/server/files/check.ts) · 사용량은 B14에서 진짜 점검으로
    await (async () => {
      const c = await checkStorage(store);
      return { key: "storage" as const, ok: c.ok, note: c.note };
    })(),
    { key: "usage", ok: true, note: "사용량은 아직 재지 않아요(다음 단계에서 점검해요)" },
  ];
}

export const setup_unlock = defineDoor<{ secret: unknown }, { checks: SetupCheck[] }>({
  name: "setup_unlock",
  mode: "write", // 맞히면 센 횟수를 지워요
  open: "anyone",
  beforeReady: true,
  input: (args) => ({ ok: true, value: { secret: objectArg(args).secret } }),
  guard: (pre) => setupGuard(pre),
  run: async (ctx, input) => {
    if (!sameSecret(input.secret, setupSecret() ?? "")) return wrong(leftOf(ctx.pre));
    await rateClear(ctx.tx, "setup", clientKey(ctx.headers));
    return { ok: true, data: { checks: await setupChecks(ctx.tx, ctx.store) } };
  },
});

type SetupIn = { secret: unknown; nickname: string; login_id: string; password: string; home_name: string };

/** 푸시 열쇠 한 벌(웹 푸시의 VAPID — P-256) · 공개 쪽은 압축 안 한 점(65바이트) · 비밀 쪽은 32바이트 */
function vapidPair(): { pub: string; priv: string } {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const pub = publicKey.export({ format: "jwk" });
  const priv = privateKey.export({ format: "jwk" });
  const point = Buffer.concat([Buffer.from([4]), Buffer.from(pub.x!, "base64url"), Buffer.from(pub.y!, "base64url")]);
  return { pub: point.toString("base64url"), priv: priv.d! };
}

export const setup_create = defineDoor<SetupIn, { done: true }>({
  name: "setup_create",
  mode: "write",
  open: "anyone",
  beforeReady: true,
  input: (args) => {
    const raw = objectArg(args);
    const fields: string[] = [];
    const nick = checkNickname(raw.nickname);
    const id = checkLoginId(raw.login_id);
    const pw = checkAccountPassword(raw.password);
    const home = checkHomeName(raw.home_name);
    if (!nick.ok) fields.push("nickname");
    if (!id.ok) fields.push("login_id");
    if (!pw.ok) fields.push("password");
    if (raw.password2 !== undefined && raw.password2 !== raw.password) fields.push("password2");
    if (!home.ok) fields.push("home_name");
    if (fields.length || !nick.ok || !id.ok || !pw.ok || !home.ok) return { ok: false, fail: invalid(...fields) };
    return { ok: true, value: { secret: raw.secret, nickname: nick.value, login_id: id.value, password: pw.value, home_name: home.value } };
  },
  guard: (pre) => setupGuard(pre),
  run: async (ctx, input) => {
    const { tx, now } = ctx;
    if (!sameSecret(input.secret, setupSecret() ?? "")) return wrong(leftOf(ctx.pre));
    const pwHash = await hashPassword(input.password); // 줄을 붙잡기 전에(계산이 0.1 ~ 0.4초라서)
    const delegates = Object.fromEntries(DELEGATE_KEYS.map((k) => [k, true]));
    // 설치한 날을 "비어 있고 주인이 없을 때만" 적어요 — 둘이 동시에 와도 먼저 닿은 쪽만 줄을 받아요(R1)
    const [home] = await tx`
      update app.home_private
         set installed_at = ${now}::timestamptz, home_id = gen_random_uuid()::text, delegates = ${tx.json(delegates)},
             tz = ${homeTimeZone(HOME_TZ.default)}, backup_remind = true, updated_at = ${now}::timestamptz
       where installed_at is null and not exists (select 1 from app.members where role = 'owner')
       returning home_id`;
    if (!home) return NOT_FOUND;
    const ownerId = newId();
    const key = nameKey(input.nickname);
    // 설치 전에 남아 있던 같은 아이디 · 닮은 이름의 줄(승인 대기 · 거절됨)은 비켜 줘요(가짜 문과 같음)
    await tx`delete from app.members where role <> 'owner' and (login_id = ${input.login_id} or name_key = ${key})`;
    await tx`
      insert into app.members (id, login_id, nickname, name_key, role, applied_at, approved_at, last_seen_at)
      values (${ownerId}, ${input.login_id}, ${input.nickname}, ${key}, 'owner', ${now}::timestamptz, ${now}::timestamptz, ${now}::timestamptz)`;
    await tx`insert into app.member_secrets (member_id, pw_hash, changed_at) values (${ownerId}, ${pwHash}, ${now}::timestamptz)`;
    await tx`
      update app.home_public
         set name = ${input.home_name}, join_mode = ${HOME_0.join_mode}, join_q = ${HOME_0.join_q},
             age_on = ${AGE_NOTICE.defaultOn}, age_text = ${AGE_NOTICE.defaultText},
             guest_calendar = ${HOME_0.guest_calendar}, guest_dday = ${HOME_0.guest_dday}, motion_off = ${HOME_0.motion_off},
             updated_at = ${now}::timestamptz`;
    // 처음 테마 한 벌(B10 — 대표 테마). 이미 테마가 있으면(설치 전에 시험 자료를 넣은 DB) 그대로 둬요
    if (!(await tx`select 1 from app.themes limit 1`).length) {
      const themeId = newId();
      await writeTheme(tx, { ...structuredClone(THEME_0), id: themeId, ord: 1 }, now);
      await tx`update app.home_public set main_theme = ${themeId}`;
    }
    // 일정 색 넷과 이름의 처음 값(B11 · CAL_COLORS_0 — 0010과 같은 값). 이미 있으면 그대로 둬요
    for (const c of CAL_COLORS_0) await tx`insert into app.calendar_colors (i, color, name) values (${c.i}, ${c.color}, ${c.name}) on conflict (i) do nothing`;
    // 서버만 읽는 열쇠들을 설치할 때 저절로(설치하는 사람이 넣을 값을 늘리지 않으려고 — 실험 25 · X1-03)
    await ensureSecret(tx, "backup_key");
    const [hasVapid] = await tx`select 1 from app.home_secrets where name = 'vapid_private'`;
    if (!hasVapid) {
      const v = vapidPair();
      await tx`insert into app.home_secrets (name, value) values ('vapid_public', ${v.pub}), ('vapid_private', ${v.priv}) on conflict (name) do nothing`;
    }
    await tx`
      insert into app.audit_log (at, actor_id, actor_name, action, target_kind, target_label, meta)
      values (${now}::timestamptz, ${ownerId}, ${input.nickname}, 'owner.setup', 'home', ${input.home_name}, '{}'::jsonb)`;
    await rateClear(tx, "setup", clientKey(ctx.headers));
    await ctx.session.start(ownerId, false);
    refreshAppManifest(ctx); // 배포할 때(설치 전) 만들어 둔 엔진 이름의 설명서를 바로 홈 이름으로
    return { ok: true, data: { done: true as const } };
  },
});
