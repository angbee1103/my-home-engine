import type { Sql } from "postgres";
import { worldNameKey } from "@/lib/world/input";
import { PERSON_ID } from "./people";

/**
 * 세계 시험의 자료(W1-①) — 세계 시험 파일만 넣고 끝나면 지워요(홈의 시험은 세계형을 끈 홈에서 돌아요).
 * 이름은 모두 지어낸 것 · 표식 낱말은 CANARY-W번호(정답지 M의 머리말).
 *
 * 자리: 멤버 1 = 모든 세계의 GM · 멤버 2 = live · prep의 공동 GM · 세계 전용 멤버 = in(초대한 사람만)에 참여 · 둘째 공동 작성자 = closed에 초대만 받음
 */
export const W = {
  board: "b-world",
  /** "멤버부터" 게시판 */
  boardMember: "b-world-m",
  prep: "w-prep",
  closed: "w-closed",
  memberOnly: "w-member",
  guest: "w-guest",
  guestOnMemberBoard: "w-guest-m",
  invite: "w-invite",
  trashed: "w-trashed",
  trashedPrep: "w-trashed-prep",
  orphan: "w-orphan",
  prepPic: "f-w-prep",
} as const;

type Over = Partial<{ board_id: string; status: string; spec: string; join_mode: string; gm_id: string | null; deleted_at: Date | null; deleted_by: string | null; pic: unknown; max_people: number; per_char: number }>;

export async function seedWorlds(sql: Sql, opt: { on?: boolean } = {}): Promise<void> {
  const gm = PERSON_ID.member1!;
  await clearWorlds(sql);
  await sql`update app.w_home set use_world = ${opt.on !== false}, makers = 'member', font = 'noto'`;
  for (const [id, name, view, ord] of [
    [W.board, "세계", "all", 900],
    [W.boardMember, "멤버 세계", "member", 901],
  ] as const)
    await sql`insert into app.boards (id, t, kind, name, in_menu, on_desk, ord, view, write, comments, show_pw, show_member, per_pc, per_mob, new_tab) values (${id}, 'board', 'world', ${name}, true, true, ${ord}, ${view}, 'co', 'off', 'lock', 'lock', 10, 10, false)`;
  let n = 0;
  const add = async (id: string, name: string, canary: string, o: Over = {}) => {
    const at = new Date(Date.UTC(2026, 10, 1, 0, n++));
    const row = {
      id, board_id: W.board, name, name_key: worldNameKey(name), one: `${canary}-ONE 한 줄`, intro: `${canary}-INTRO 소개 글`, notice_on: true, notice: `${canary}-NOTICE 주의`,
      status: "live", spec: "no", join_mode: "all", gm_id: gm as string | null, sys_name: "시스템", created_at: at, updated_at: at, ...o,
    };
    const cols = Object.keys(row).filter((k) => k !== "pic");
    await sql`insert into app.w_worlds ${sql(row as Record<string, unknown>, ...cols)}`;
    if (o.pic) await sql`update app.w_worlds set pic = ${sql.json(o.pic as never)} where id = ${id}`;
    await sql`insert into app.w_world_private (world_id, rules) values (${id}, ${sql.json({ v: 1, memo: `${canary}-RULES` })})`;
  };
  await add(W.prep, "만드는 세계 CANARY-W1", "CANARY-W1", { status: "prep", spec: "guest", pic: { file: W.prepPic } });
  await add(W.closed, "닫힌 세계 CANARY-W2", "CANARY-W2");
  await add(W.memberOnly, "멤버 구경 CANARY-W3", "CANARY-W3", { spec: "member" });
  await add(W.guest, "열린 세계 CANARY-W4", "CANARY-W4", { spec: "guest" });
  await add(W.guestOnMemberBoard, "안쪽 세계 CANARY-W5", "CANARY-W5", { spec: "guest", board_id: W.boardMember });
  await add(W.invite, "초대 세계 CANARY-W6", "CANARY-W6", { join_mode: "invite" });
  await add(W.trashed, "지운 세계 CANARY-W7", "CANARY-W7", { spec: "guest", deleted_at: new Date(), deleted_by: gm });
  await add(W.trashedPrep, "몰래 지운 세계 CANARY-W8", "CANARY-W8", { status: "prep", deleted_at: new Date(), deleted_by: gm });
  await add(W.orphan, "주인 없는 세계 CANARY-W9", "CANARY-W9", { status: "rest", spec: "guest", gm_id: null });
  const at = new Date(Date.UTC(2026, 10, 2));
  const person = (world: string, who: string, o: Record<string, unknown>) => sql`insert into app.w_world_people ${sql({ world_id: world, member_id: who, created_at: at, ...o })}`;
  for (const w of [W.prep, W.closed, W.guest]) await person(w, PERSON_ID.member2!, { co_gm: true, co_at: at });
  await person(W.invite, PERSON_ID.world_only!, { part: "in", joined_at: at });
  await person(W.closed, PERSON_ID.co2!, { part: "invited", invited_by: gm, invited_via: "pick" });
  await sql`
    insert into app.files (id, owner_id, state, world_id, w_ref, type, bytes, w, h, name, variants)
    values (${W.prepPic}, ${gm}, 'w_world', ${W.prep}, 'pic', 'image/png', 100, 10, 10, '그림', ${["orig", "view", "thumb"]})`;
}

export async function clearWorlds(sql: Sql): Promise<void> {
  await sql`delete from app.files where world_id is not null`;
  await sql`delete from app.w_worlds`;
  await sql`delete from app.boards where kind = 'world'`;
  await sql`delete from app.w_requests`;
  await sql`update app.w_home set use_world = false, makers = 'member', font = 'noto'`;
}
