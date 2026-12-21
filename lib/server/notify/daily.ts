import "server-only";
import { can, isOk } from "@/lib/auth/can";
import { todayKey } from "@/lib/widgets/ddayMath";
import type { Db } from "../db";
import { sendPushes } from "../push/send";
import { addNotes } from "./make";
import { viewersOf } from "./viewers";

/**
 * 날마다 도는 일의 알림 몫 ① 오늘의 일정 알림(D8 4-2 · 6-1의 6번 · F22 · 백엔드 B13) — 가짜 문 runDaily의 일정 몫과 같은 규칙.
 *
 * - "나만"(me) = 그 일정을 만든 사람(made_by — 어느 문도 내려 주지 않는 칸 · H12) / "멤버에게도"(all) = 멤버 · 공동 작성자 · 주인
 *   (세계 전용 멤버 · 손님 쪽 0 — D7 H6) · 받는 사람이 일정을 볼 수 있을 때만(calendar.view).
 * - 여러 날 일정은 **시작하는 날 한 번** · 같은 날 두 번 안 가요(group_key event:<일정>:<날짜>가 그 사람에게 이미 있으면 건너뜀).
 * - 날짜는 홈 시간대의 오늘(todayKey — 화면 · 디데이와 같은 기준).
 * - 이 함수를 하루 한 번 부르는 길(예약 실행 + 누가 홈을 열었을 때의 예비 길)은 **B14**예요. 백업할 때 · 저장 공간 · NOTI_KEEP 정리 ·
 *   로그인이 끝난 기기 줄 정리도 B14 · B15에서 여기에 이어요.
 * 돌려주는 값 = 알림을 받은 사람들(기기 알림을 보낸 뒤).
 */
export async function dailyCalendarNotes(db: Db, opts: { now?: Date; origin: string; push?: boolean }): Promise<string[]> {
  const now = opts.now ?? new Date();
  const today = todayKey(now);
  const got = await db.begin(async (tx) => {
    const events = (await tx`
      select id, alarm, made_by from app.calendar_events where alarm in ('me', 'all') and start_day = ${today} order by id for share`) as unknown as Record<string, unknown>[];
    if (!events.length) return [] as string[];
    const [h] = (await tx`select guest_calendar from app.home_public limit 1`) as unknown as Record<string, unknown>[];
    const memberish = ((await tx`select id from app.members where role in ('member', 'co', 'owner') order by id`) as unknown as Record<string, unknown>[]).map((r) => r.id as string);
    const people = new Set<string>(memberish);
    for (const e of events) if (e.made_by) people.add(e.made_by as string);
    const vs = await viewersOf(tx, [...people]);
    const out = new Set<string>();
    for (const e of events) {
      const key = `event:${e.id as string}:${today}`;
      const to = e.alarm === "me" ? (e.made_by ? [e.made_by as string] : []) : memberish;
      const had = new Set(((await tx`select to_id from app.notifications where group_key = ${key}`) as unknown as Record<string, unknown>[]).map((r) => r.to_id as string));
      const ok = to.filter((id) => {
        const v = vs.get(id);
        return !had.has(id) && !!v && isOk(can(v, "calendar.view", { guest_calendar: h?.guest_calendar === true }));
      });
      for (const id of await addNotes(tx, ok, { kind: "calendar", ref_kind: "event", ref_id: e.id as string, group_key: key, actor_id: null, day: today }, now, vs)) out.add(id);
    }
    return [...out];
  });
  if (got.length && opts.push !== false) await sendPushes(db, got, { origin: opts.origin, now });
  return got;
}
