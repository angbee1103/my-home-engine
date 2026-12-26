import "server-only";
import { can, isOk } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import { NOTI_PAGE, PUSH_DEVICES, PUSH_TEST } from "@/lib/config/limits";
import { checkPrefsPatch, prefsKindsFor, readPrefs, type Prefs } from "@/lib/data/notifyRules";
import { endpointShapeOk, pushEndpointOk } from "@/lib/data/pushEndpoint";
import type { NotifyCount, NotifyPage, NotifyPrefsView, PushTestView } from "@/lib/data/types";
import type { Db, Tx } from "../db";
import { FORBIDDEN, defineDoor, invalid } from "../door";
import { isIdLike } from "../ids";
import { fillItems, toNotification } from "../notify/items";
import { readCommentsOf } from "../notify/recount";
import { pushKeysOk } from "../push/keys";
import { originOf, sendTestPush } from "../push/send";
import { lockHit } from "../rate";
import { readSecret } from "../secrets";
import { readToken, tokenHash } from "../session";

/**
 * 알림 · 알림 설정 · 기기 알림 기기(백엔드 B13 · D8 4장 · F22) — 가짜 문(lib/data/fake/notify.ts)과 같은 이름 · 같은 답.
 *
 * 누가 볼 수 있나 / 못 보나
 * - 알림 줄 · 알림 설정 · 기기 줄은 **본인만**(주인도 남의 것은 못 봐요 — D7 G11). 손님 · 승인 대기 · 거절됨 · 나간 사람은
 *   모든 문이 거절(notify.own — 종 모양이 없어요).
 * - 알림 창 · 종 숫자는 "그 사람으로 내려가서" 읽어요(읽기 규칙 read_notifications — 본인 줄만). 줄을 채우는 제목 · 게시판 이름 ·
 *   갈 곳은 지금 그 사람의 권한으로(못 보게 된 글이면 〈볼 수 없는 글이에요〉만 — G12 · 가입 신청 알림에는 이름 0 — G15).
 * - 알림 설정 창은 서버 그대로 읽어요(reads: "server") — "백업할 때" 스위치(홈 안쪽 설정)와 기기 알림의 공개 열쇠(서버만 읽는 자리)를
 *   같이 봐야 해서요. 그래서 모든 물음에 "본인 번호"를 문이 직접 걸어요(tests/access/serverReads.ts · 정답지 Z37 · G11).
 * - 기기 등록 = "이 기기에서 로그인 유지"로 들어온 사람만(X1-14 · push.enable) · 기기 줄은 그 로그인 줄에 매어 둬요(로그아웃 ·
 *   비밀번호 바꿈 · 내보내짐 · 로그인이 끝나면 DB가 같이 지워요 — S9). 정해진 기기 알림 서비스 주소만 받아요(S22).
 * - 실제로 보내는 일은 lib/server/push/send.ts(알림을 만든 문이 저장을 마친 뒤 · 답을 보낸 뒤에).
 * - 날마다 도는 일의 알림(일정 · 백업할 때 · 저장 공간 · NOTI_KEEP 정리)은 이 문들이 하지 않아요 — 가짜 문은 종 모양을 열 때 흉내를 내지만
 *   서버는 날마다 도는 길(B14)이 해요. 일정 알림을 만드는 함수는 lib/server/notify/daily.ts(B13).
 */

type Raw = Record<string, unknown>;
const done = <T>(data: T) => ({ ok: true as const, data });

/** 알림을 받을 수 있는 사람인가(손님 쪽 · 나간 사람 = 거절) */
const mine = (v: Viewer): string | null => (v.id && isOk(can(v, "notify.own")) ? v.id : null);

/** 알림 창 — 새 것이 위 · 쪽마다 NOTI_PAGE(PC 6 · 모바일 5) */
export const notify_list = defineDoor<{ page: number; per: number }, NotifyPage>({
  name: "notify_list",
  mode: "read",
  open: "signed_in",
  input: (args) => {
    const o = args[0] && typeof args[0] === "object" ? (args[0] as Record<string, unknown>) : {};
    const per = o.per === NOTI_PAGE.mobile ? NOTI_PAGE.mobile : NOTI_PAGE.pc;
    const page = typeof o.page === "number" && Number.isInteger(o.page) && o.page >= 1 ? Math.min(o.page, 100_000) : 1;
    return { ok: true, value: { page, per } };
  },
  run: async (ctx, { page: want, per }) => {
    const id = mine(ctx.viewer);
    if (!id) return FORBIDDEN;
    const [c] = (await ctx.tx`
      select count(*)::int as total, (count(*) filter (where read_at is null))::int as unread
        from app.notifications where to_id = ${id}`) as unknown as Raw[];
    const total = Number(c?.total ?? 0);
    const pages = Math.max(1, Math.ceil(total / per));
    const page = Math.min(want, pages);
    const rows = (await ctx.tx`
      select * from app.notifications where to_id = ${id}
       order by created_at desc, id desc
       limit ${per} offset ${(page - 1) * per}`) as unknown as Raw[];
    const items = await fillItems(ctx.tx, ctx.viewer, rows.map(toNotification));
    return done({ items, total, page, pages, unread: Number(c?.unread ?? 0) });
  },
});

/** 메뉴줄 종 모양의 숫자(안 읽은 수) · "사이트 안"이 꺼져 있으면 화면이 숫자를 안 보여요 */
export const notify_count = defineDoor<null, NotifyCount>({
  name: "notify_count",
  mode: "read",
  open: "signed_in",
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => {
    const id = mine(ctx.viewer);
    if (!id) return FORBIDDEN;
    const [r] = (await ctx.tx`
      select (select count(*)::int from app.notifications where to_id = ${id} and read_at is null) as unread,
             (select site from app.notify_prefs where member_id = ${id}) as site`) as unknown as Raw[];
    return done({ unread: Number(r?.unread ?? 0), site: r?.site !== false });
  },
});

/** [읽음](누르면 그곳으로 가며) · [모두 읽음](ids = "all") · 그 글의 댓글을 펼쳐 봄({ post } — 내 댓글 알림만 · 없는 글이어도 0줄) — 내 것만(남의 번호가 하나라도 섞이면 값이 틀림 · 아무것도 안 바뀜) */
export const notify_read = defineDoor<{ ids: unknown }, { count: number }>({
  name: "notify_read",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { ids: args[0] } }),
  run: async (ctx, { ids: raw }) => {
    const id = mine(ctx.viewer);
    if (!id) return FORBIDDEN;
    const post = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as { post?: unknown }).post : undefined;
    if (post !== undefined) return isIdLike(post) ? done({ count: await readCommentsOf(ctx.tx, id, post, ctx.now) }) : invalid("ids");
    // 가짜 문과 같은 차례: 누구 → 값(번호 목록이 모두 내 알림인가)
    const ids = raw === "all" ? "all" : Array.isArray(raw) && raw.length > 0 && raw.length <= 1000 && raw.every((x) => typeof x === "string" && x.length <= 120) ? [...new Set(raw as string[])] : null;
    if (!ids) return invalid("ids");
    if (ids !== "all") {
      const [c] = (await ctx.tx`select count(*)::int as n from app.notifications where to_id = ${id} and id = any(${ids})`) as unknown as Raw[];
      if (Number(c?.n ?? 0) !== ids.length) return invalid("ids");
    }
    const rows = (await ctx.tx`
      update app.notifications set read_at = ${ctx.now}::timestamptz
       where to_id = ${id} and read_at is null ${ids === "all" ? ctx.tx`` : ctx.tx`and id = any(${ids})`}
      returning id`) as unknown as Raw[];
    // 종 모양을 봤으니 방해 금지 동안 세어 둔 수도 비워요(다음 기기 알림에 옛 "그동안 N개"가 붙지 않게)
    await ctx.tx`update app.notify_prefs set held = 0 where member_id = ${id} and held > 0`;
    return done({ count: rows.length });
  },
});

/** 알림 설정 창이 받는 것 — 이 사람에게 오는 종류만 · 이 기기의 기기 알림이 켜져 있나 · 공개 열쇠(서버 그대로 · 본인 번호를 직접 걸어요) */
async function prefsView(tx: Tx | Db, v: Viewer, id: string, endpoint: string | null, session: string | null, now: Date, saved?: Prefs): Promise<NotifyPrefsView> {
  const [p] = saved ? [null] : ((await tx`select kinds, site, dnd from app.notify_prefs where member_id = ${id}`) as unknown as Raw[]);
  const prefs = saved ?? readPrefs(p);
  const k = prefsKindsFor(v);
  // 켠 기기 = 로그인이 살아 있는 기기만(보내는 길과 같은 셈) · "이 기기" = 이 주소 + **지금 이 로그인**에 매인 줄
  // (로그인이 끝나 다시 들어왔으면 옛 줄은 안 받으니 [켬]을 다시 눌러 지금 로그인에 매어요)
  const [d] = (await tx`
    select count(*)::int as n, coalesce(bool_or(d.endpoint = ${endpoint ?? ""} and d.session_hash = ${session ?? ""}), false) as here
      from app.push_devices d join app.sessions s on s.token_hash = d.session_hash and s.expires_at > ${now}::timestamptz
     where d.member_id = ${id}`) as unknown as Raw[];
  const [h] = (k.backupDue ? await tx`select backup_remind from app.home_private limit 1` : []) as unknown as Raw[];
  return {
    kinds: k.kinds.map((key) => ({ key, on: prefs.kinds[key] !== false })),
    always: k.always,
    backup_due: k.backupDue ? { on: h?.backup_remind !== false, can_switch: true } : null,
    site: prefs.site,
    push_here: !!endpoint && d?.here === true,
    push_devices: Number(d?.n ?? 0),
    dnd: prefs.dnd,
    push_key: await readSecret(tx, "vapid_public"),
  };
}

/** 켠 기기 수 — 로그인이 살아 있는 기기만(보내는 길과 같은 셈) */
async function liveDevices(tx: Tx, id: string, now: Date): Promise<number> {
  const [c] = (await tx`
    select count(*)::int as n from app.push_devices d join app.sessions s on s.token_hash = d.session_hash and s.expires_at > ${now}::timestamptz
     where d.member_id = ${id}`) as unknown as Raw[];
  return Number(c?.n ?? 0);
}

const epArg = (x: unknown): string | null => (typeof x === "string" && x.length <= 1000 ? x : null);

/** 알림 설정 창 — 이 사람에게 오는 종류만 · 이 기기(endpoint)의 기기 알림이 켜져 있나 */
export const notify_prefs_get = defineDoor<{ endpoint: string | null }, NotifyPrefsView>({
  name: "notify_prefs_get",
  mode: "read",
  open: "signed_in",
  // 서버 그대로 — "백업할 때" 스위치(홈 안쪽 설정 · 주인만 읽는 표)와 기기 알림의 공개 열쇠(서버만 읽는 자리)를 같이 봐서요.
  // 모든 물음에 본인 번호를 문이 걸어요(정답지 Z37 · G11).
  reads: "server",
  input: (args) => ({ ok: true, value: { endpoint: epArg(args[0]) } }),
  run: async (ctx, { endpoint }) => {
    const id = mine(ctx.viewer);
    if (!id) return FORBIDDEN;
    return done(await prefsView(ctx.tx, ctx.viewer, id, endpoint, ctx.session.current()?.hash ?? null, ctx.now));
  },
});

/** 알림 설정 고치기 — 보낸 칸만(종류 켬 / 끔 · 사이트 안 · 방해 금지) · 누르면 바로 저장 · 틀린 칸이 있으면 아무것도 안 바꿈(G19) */
export const notify_prefs_set = defineDoor<{ patch: unknown }, NotifyPrefsView>({
  name: "notify_prefs_set",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { patch: args[0] } }),
  run: async (ctx, { patch }) => {
    const id = mine(ctx.viewer);
    if (!id) return FORBIDDEN;
    const [p] = (await ctx.tx`select kinds, site, dnd from app.notify_prefs where member_id = ${id} for update`) as unknown as Raw[];
    const got = checkPrefsPatch(readPrefs(p), patch);
    if (!got.ok) return invalid(...got.fields);
    const n = got.next;
    await ctx.tx`
      insert into app.notify_prefs (member_id, kinds, site, dnd, updated_at)
      values (${id}, ${ctx.tx.json(n.kinds as never)}, ${n.site}, ${ctx.tx.json(n.dnd as never)}, ${ctx.now}::timestamptz)
      on conflict (member_id) do update set kinds = excluded.kinds, site = excluded.site, dnd = excluded.dnd, updated_at = excluded.updated_at`;
    const o = patch as Record<string, unknown>;
    return done(await prefsView(ctx.tx, ctx.viewer, id, epArg(o.endpoint), ctx.session.current()?.hash ?? null, ctx.now, n));
  },
});

type DeviceIn = { endpoint: unknown; old: unknown; ua: string; keys: unknown };

/**
 * 이 기기에서 기기 알림 받기(브라우저가 "허용"하고 구독한 뒤에 불러요) — 로그인 유지로 들어온 사람만(X1-14 · push.enable · S22).
 * 기기 줄은 **이 기기의 로그인 줄에 매어** 둬요. 같은 기기(주소)에 다른 사람 줄이 있었으면 빠져요(한 기기에 한 줄).
 * 한 사람의 기기는 PUSH_DEVICES까지(넘으면 가장 오래된 것부터 빼요).
 * old = (있을 때만) 이 기기가 전에 쓰던 주소 — 앱을 열 때 주소가 바뀐 것을 알고 다시 등록하면 옛 줄을 같이 빼요(내 줄만 · 정답지 S22-old).
 */
export const push_device_add = defineDoor<DeviceIn, { devices: number }>({
  name: "push_device_add",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const o = args[0] && typeof args[0] === "object" ? (args[0] as Record<string, unknown>) : {};
    return { ok: true, value: { endpoint: o.endpoint, old: o.old, ua: typeof o.ua === "string" ? [...o.ua].slice(0, 60).join("") : "", keys: o.keys } };
  },
  run: async (ctx, { endpoint, old, ua, keys }) => {
    const a = can(ctx.viewer, "push.enable");
    if (!isOk(a)) return a.result === "blocked" ? { ok: false, error: "blocked", reason: a.reason } : FORBIDDEN;
    // 가짜 문과 같은 차례: 주소 모양 → (서버만) 정해진 서비스 주소 · 열쇠 둘
    if (!endpointShapeOk(endpoint) || !pushEndpointOk(endpoint)) return invalid("endpoint");
    if (!pushKeysOk(keys)) return invalid("keys");
    const s = ctx.session.current();
    if (!s || !s.keep) return { ok: false, error: "blocked", reason: "need_keep_login" };
    const id = ctx.viewer.id!;
    await ctx.tx`delete from app.push_devices where endpoint = ${endpoint}`;
    if (endpointShapeOk(old)) await ctx.tx`delete from app.push_devices where endpoint = ${old} and member_id = ${id}`;
    await ctx.tx`
      insert into app.push_devices (endpoint, member_id, session_hash, p256dh, auth, ua, added_at)
      values (${endpoint}, ${id}, ${s.hash}, ${keys.p256dh}, ${keys.auth}, ${ua}, ${ctx.now}::timestamptz)`;
    await ctx.tx`
      delete from app.push_devices where member_id = ${id} and endpoint in (
        select endpoint from app.push_devices where member_id = ${id} order by added_at desc, endpoint offset ${PUSH_DEVICES})`;
    return done({ devices: await liveDevices(ctx.tx, id, ctx.now) });
  },
});

/** 이 기기에서 기기 알림 끄기(내 줄만 — 남의 기기 주소를 보내도 아무것도 안 지워져요 · Z38) */
export const push_device_remove = defineDoor<{ endpoint: unknown }, { devices: number }>({
  name: "push_device_remove",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { endpoint: args[0] } }),
  run: async (ctx, { endpoint }) => {
    const id = mine(ctx.viewer);
    if (!id) return FORBIDDEN;
    if (!endpointShapeOk(endpoint)) return invalid("endpoint");
    await ctx.tx`delete from app.push_devices where member_id = ${id} and endpoint = ${endpoint}`;
    return done({ devices: await liveDevices(ctx.tx, id, ctx.now) });
  },
});

/**
 * 시험 알림 보내기(제어판 › 버전 · 공지 › 연결 점검 · 29 문서 4장 5번 · 정답지 Z38-owner · Z38-test) — **홈 주인만**(push.test) ·
 * 지금 이 로그인에 매인 이 기기 하나로만 · PUSH_TEST 횟수까지. 서비스(구글 · 애플 …)의 답을 그 자리에서 돌려줘요.
 * 바깥 서비스를 기다리는 일이라 거래를 쥔 채로 하지 않고 앞 걸음(guard)에서 보내요(올린 사진 확인과 같은 까닭 — D10-B5).
 */
export const push_test = defineDoor<{ endpoint: string | null }, PushTestView>({
  name: "push_test",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { endpoint: epArg(args[0]) } }),
  guard: async (pre, { endpoint }) => {
    const v = await pre.viewer();
    const token = readToken(pre.headers);
    if (!v.id || !token || !isOk(can(v, "push.test"))) return null; // 거절은 문의 일이(여기서는 세지도 보내지도 않아요)
    const hit = await lockHit(pre.db, "push_test", v.id, PUSH_TEST, pre.now);
    if (hit.over) return { ok: false, error: "blocked", reason: "flood" };
    pre.note.test = await sendTestPush(pre.db, { memberId: v.id, sessionHash: tokenHash(token), endpoint }, { origin: originOf(pre.headers), now: pre.now });
    return null;
  },
  run: async (ctx) => {
    if (!isOk(can(ctx.viewer, "push.test"))) return FORBIDDEN;
    return done((ctx.pre.test as PushTestView | undefined) ?? { state: "off" });
  },
});
