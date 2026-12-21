import "server-only";
import type { HomeInfo, ViewerInfo } from "@/lib/data/types";
import { readHomeLook } from "@/lib/shell/homeLook";
import type { Tx } from "../db";
import { queueDailyFallback } from "../daily/fallback";
import { NOT_FOUND, defineDoor } from "../door";

/**
 * 사람 · 홈을 읽는 문 둘(25 문서 6장 B2) — 둘 다 "그 사람으로 내려가서" 읽어요(D10 B1 ⑫).
 * 홈이 준비되지 않았으면 문 틀이 먼저 "없음"으로 답해요(D7 S3 · S15).
 */

/**
 * 지금 보는 사람 — 로그인 표시로만 정해져요(인자를 받지 않아요 · Z13).
 * 공동 작성자에게는 자기가 맡은 것만 알려 줘요(맡기기 값 전체를 담은 홈 안쪽 설정은 주인만 읽어요 — D7 B8).
 */
export const get_viewer = defineDoor<null, ViewerInfo>({
  name: "get_viewer",
  mode: "read",
  open: "anyone",
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => {
    const v = ctx.viewer;
    const [m] = v.id ? await ctx.tx`select nickname, role from app.members where id = ${v.id}` : [];
    return {
      ok: true,
      data: { id: v.id, role: v.role, nickname: (m?.nickname as string | undefined) ?? null, delegate: { ...v.delegate }, keepLogin: v.keepLogin === true, rejected: m?.role === "rejected" },
    };
  },
});

/** 홈 공개 설정 한 줄(get_home · home_update가 같이 써요) */
export async function homeRow(tx: Tx): Promise<Record<string, unknown> | undefined> {
  const [h] = await tx`
    select name, name_en, intro, join_mode, guest_calendar, guest_dday, motion_off, main_theme, join_q, age_on, age_text,
           logo, tab_icon, app_name, app_icon, search_open
    from app.home_public limit 1`;
  return h;
}

export function homeInfoOf(h: Record<string, unknown>): HomeInfo {
  const name = h.name as string;
  const look = readHomeLook({ name, logo: h.logo, tab_icon: h.tab_icon, app_name: h.app_name, app_icon: h.app_icon });
  return {
    name,
    name_en: h.name_en as string,
    intro: h.intro as string,
    join_mode: h.join_mode as HomeInfo["join_mode"],
    guest_calendar: h.guest_calendar === true,
    guest_dday: h.guest_dday === true,
    motion_off: h.motion_off === true,
    // 대표 테마는 설치할 때 만들어요(B10 — 그 전에 설치한 홈은 0009가 기본 테마를 넣어요)
    main_theme: (h.main_theme as string | null) ?? "",
    join_q: h.join_q as string,
    age_on: h.age_on === true,
    age_text: h.age_text as string,
    ...look,
    search_open: h.search_open === true,
  };
}

/** 홈 공개 설정(누구나 — 로그인 · 가입 화면이 써요). 로고 · 아이콘 칸이 없으면 처음 값으로(readHomeLook) */
export const get_home = defineDoor<null, HomeInfo>({
  name: "get_home",
  mode: "read",
  open: "anyone",
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => {
    const h = await homeRow(ctx.tx);
    if (!h) return NOT_FOUND;
    // 날마다 도는 일의 예비 길(D8 6-2 · B14) — 누가 홈을 열면 답을 보낸 뒤에 "밀렸나"를 살펴요(서버 하나가 자주 묻지 않게)
    queueDailyFallback(ctx);
    return { ok: true, data: homeInfoOf(h) };
  },
});
