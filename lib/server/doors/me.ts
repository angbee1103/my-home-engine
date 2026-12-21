import "server-only";
import { can, isOk } from "@/lib/auth/can";
import { LOGIN_LOCK, PW_MAX } from "@/lib/config/limits";
import type { MyAccount } from "@/lib/data/types";
import { checkAccountPassword, checkNickname } from "@/lib/data/validate";
import { nameKey } from "@/lib/text/names";
import { leaveWorlds } from "@/lib/world/server/leave";
import { writeAudit } from "../audit";
import { FORBIDDEN, defineDoor, invalid, type GuardCtx } from "../door";
import { dropOpenUploads } from "../files/openUploads";
import { hashPassword, verifyPassword } from "../password";
import { lockHit, rateClear } from "../rate";
import { readToken, tokenHash } from "../session";

/**
 * 제어판 › 내 정보의 문 넷(25 문서 6장 B3 · D2 2-6 · 4-7 · D9 5-3 F21 ①) — 가짜 문(lib/data/fake/account.ts)과 같은 이름 · 같은 답.
 *
 * - 누구나 자기 것만: 인자로 남의 번호를 받지 않아요(로그인 표시로만 정해져요). 승인 대기 · 거절됨 · 손님은 거절(D7 A11).
 * - 닉네임: NICK_LEN · 다른 사람과 같은(닮은 글자 포함) 이름은 거절 · 거절된 신청의 이름은 견주지 않아요(A20 · X1-79 · X1-12).
 *   둘이 동시에 같은 이름으로 바꿔도 DB의 "닮은 이름 하나" 규칙(members_name_live)이 한쪽만 받아요.
 * - 비밀번호: 지금 비밀번호를 한 번 더 물어요 — 그 사람마다 LOGIN_LOCK과 같은 횟수로 **먼저 세고 나서** 견줘요(A21 · X1-18).
 *   바꾸면 그 사람의 **다른 기기는 모두** 다음 요청부터 손님이고, 이 기기는 새 로그인 표시로 그대로예요(A12 · X1-72).
 * - 탈퇴: 멤버 · 세계 전용 멤버 · 공동 작성자(주인은 없음). "탈퇴"를 그대로 보내야 돼요. 계정 · 비밀번호 지문 · 모든 기기의 로그인 ·
 *   다시 정하기 코드가 지워지고, 관리 기록에 한 줄 남아요. 글 · 댓글은 남고 이름은 "나간 멤버"(그 표가 생기는 B4 · B6부터).
 */

const done = <T>(data: T) => ({ ok: true as const, data });
const LOCKED = { ok: false as const, error: "blocked" as const, reason: "locked", left: 0 };
const wrong = (left: number) => ({ ok: false as const, error: "blocked" as const, reason: left <= 0 ? "locked" : "wrong", left });
const objectArg = (raw: unknown): Record<string, unknown> => (raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {});

/** 내 정보 — 본인만(멤버 · 세계 전용 멤버 · 공동 작성자 · 주인). 그 사람으로 내려가서 자기 줄만 읽어요 */
export const my_account = defineDoor<null, MyAccount>({
  name: "my_account",
  mode: "read",
  open: "signed_in",
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => {
    const v = ctx.viewer;
    if (!isOk(can(v, "account.self"))) return FORBIDDEN;
    const [m] = await ctx.tx`select nickname, login_id from app.members where id = ${v.id}`;
    if (!m) return FORBIDDEN;
    return done({ nickname: m.nickname as string, login_id: m.login_id as string, role: v.role });
  },
});

/** 닉네임 바꾸기 — 답은 바뀐 내 정보 */
export const account_nickname = defineDoor<{ raw: unknown }, MyAccount>({
  name: "account_nickname",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { raw: args[0] } }),
  run: async (ctx, input) => {
    const { tx, viewer: v } = ctx;
    if (!isOk(can(v, "account.self"))) return FORBIDDEN;
    const nick = checkNickname(input.raw);
    if (!nick.ok) return invalid("nickname");
    const key = nameKey(nick.value);
    if ((await tx`select 1 from app.members where name_key = ${key} and role <> 'rejected' and id <> ${v.id}`).length) return invalid("nickname_taken");
    try {
      // 같은 순간에 남이 같은 이름을 먼저 가져가면 DB가 거절해요 — 그 물음만 되돌리고 "이미 쓰는 이름"으로(거래 전체는 살아 있어요)
      await tx.savepoint((sp) => sp`update app.members set nickname = ${nick.value}, name_key = ${key} where id = ${v.id}`);
    } catch (err) {
      if ((err as { code?: unknown }).code === "23505") return invalid("nickname_taken");
      throw err;
    }
    const [m] = await tx`select nickname, login_id from app.members where id = ${v.id}`;
    return done({ nickname: m!.nickname as string, login_id: m!.login_id as string, role: v.role });
  },
});

type PwIn = { current: unknown; next: unknown };

/** 값이 모양을 갖췄나(가짜 문과 같은 차례 — 빈 칸 · 새 비밀번호 규칙). 갖추지 않았으면 세지 않아요 */
function pwFields(input: PwIn): { fields: string[]; cur: string; next: string } {
  const cur = typeof input.current === "string" ? input.current : "";
  const next = checkAccountPassword(input.next, "next");
  const nextOk = next.ok && next.value.length <= PW_MAX;
  return { fields: [!cur && "current", !nextOk && "next"].filter((x): x is string => !!x), cur, next: next.ok ? next.value : "" };
}

/**
 * 앞 걸음(거래 밖 · 문보다 먼저): 이 기기의 로그인 표시로 그 사람을 찾아 "pwchange"를 먼저 올려요.
 * 내 정보를 쓸 수 없는 사람(손님 · 승인 대기 · 거절됨)과 모양을 갖추지 않은 값은 세지 않아요(가짜 문과 같은 답 — 거절 · 값이 틀림이 먼저).
 */
async function pwGuard(pre: GuardCtx, input: PwIn) {
  const token = readToken(pre.headers);
  if (!token || pwFields(input).fields.length) return null;
  const [s] = await pre.db`
    select s.member_id from app.sessions s join app.members m on m.id = s.member_id
    where s.token_hash = ${tokenHash(token)} and s.expires_at > ${pre.now}::timestamptz and m.role in ('owner', 'co', 'member', 'world_only')`;
  if (!s) return null;
  const hit = await lockHit(pre.db, "pwchange", s.member_id as string, LOGIN_LOCK, pre.now);
  if (hit.over) return LOCKED;
  pre.note.left = hit.left;
  return null;
}

export const account_password = defineDoor<PwIn, { done: true }>({
  name: "account_password",
  mode: "write",
  open: "signed_in",
  input: (args) => {
    const raw = objectArg(args[0]);
    return { ok: true, value: { current: raw.current, next: raw.next } };
  },
  guard: pwGuard,
  run: async (ctx, input) => {
    const { tx, now, viewer: v } = ctx;
    if (!isOk(can(v, "account.self")) || !v.id) return FORBIDDEN;
    const f = pwFields(input);
    if (f.fields.length) return invalid(...f.fields);
    const left = typeof ctx.pre.left === "number" ? ctx.pre.left : 0;
    const [s] = await tx`select pw_hash from app.member_secrets where member_id = ${v.id}`;
    const verdict = f.cur.length > PW_MAX ? { ok: false } : await verifyPassword((s?.pw_hash as string | undefined) ?? null, f.cur);
    if (!verdict.ok) return wrong(left);
    if (f.cur === f.next) return invalid("same");
    await tx`
      insert into app.member_secrets (member_id, pw_hash, changed_at) values (${v.id}, ${await hashPassword(f.next)}, ${now}::timestamptz)
      on conflict (member_id) do update set pw_hash = excluded.pw_hash, changed_at = excluded.changed_at`;
    await tx`delete from app.reset_codes where member_id = ${v.id}`;
    // 다른 기기는 모두 끝 · 이 기기는 새 로그인 표시로 그대로(로그인 유지 여부도 그대로)
    await ctx.session.endAll(v.id);
    await ctx.session.start(v.id, v.keepLogin === true);
    await rateClear(tx, "pwchange", v.id);
    return done({ done: true as const });
  },
});

/** 탈퇴 — 화면에서 "탈퇴"를 그대로 써야 눌려요(D4 3-1 다). 되돌릴 수 없어요 */
export const account_leave = defineDoor<{ confirm: unknown }, { done: true }>({
  name: "account_leave",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { confirm: args[0] } }),
  run: async (ctx, input) => {
    const { tx, now, viewer: v } = ctx;
    if (!isOk(can(v, "account.leave")) || !v.id) return FORBIDDEN;
    if (input.confirm !== "탈퇴") return invalid("confirm");
    const [m] = await tx`select nickname from app.members where id = ${v.id}`;
    await writeAudit(tx, now, v.id, "member.leave", { kind: "member", label: (m?.nickname as string | undefined) ?? null }); // 이름이 지워지기 전에
    await ctx.session.endAll(v.id);
    await leaveWorlds(ctx, v.id, "self"); // 세계형: GM이던 세계는 가장 먼저 된 공동 GM이 이어받아요(D6a 10-7)
    await dropOpenUploads(ctx, v.id); // 올리다 만 사진이 있어도 나갈 수 있게
    const gone = await tx`delete from app.members where id = ${v.id} and role in ('co', 'member', 'world_only') returning id`;
    if (!gone.length) return FORBIDDEN;
    return done({ done: true as const });
  },
});
