import "server-only";
import { can, isOk } from "@/lib/auth/can";
import { FORBIDDEN, defineDoor } from "@/lib/server/door";
import { worldCan } from "../../can";
import type { WakeLook } from "../../types";
import { WORLD_OFF, done, iso, isFail, peekWorld, readWorldHome, type Raw } from "../common";
import { ringDue } from "../letters";
import { tickWorld } from "../lively";

/**
 * 끝난 제작 · 수확 · 도착한 편지의 알림(`w_done` · `w_hand` · W7-① · W7-③) — **누구든 그 세계를 열 때** 화면이 한 번 불러요.
 * 1분 예약(lib/world/server/wake.ts)이 도는 홈에서는 대개 그쪽이 먼저 알려서 할 일이 없어요. 예약을 못 켠 홈에서는 이것이 알리는 길이에요.
 *
 * - 셈은 1분 예약과 같은 함수(noteDue) — 둘이 동시에 불려도 알림은 한 번(R37).
 * - 답에는 아무것도 안 실어요(남의 것이 끝났는지 알 수 없게). 부른 사람 자신 · 지금 그 세계를 보고 있는 사람에게는 안 가요 — 시스템 탭의 딱지로 보여요.
 */
export const w_due = defineDoor<{ world: unknown }, { done: true }>({
  name: "w_due",
  mode: "write",
  open: "signed_in",
  input: (args) => ({ ok: true, value: { world: args[0] } }),
  run: async (ctx, { world }) => {
    const w = await peekWorld(ctx, world);
    if (isFail(w)) return w;
    if (worldCan(ctx.viewer, "world.enter", w.t).result !== "ok") return FORBIDDEN;
    // 완결한 세계는 받을 길이 없어서 안 알려요(다시 열면 그때 — noteDue가 봐요)
    await tickWorld(ctx.tx, w.id, ctx.now); // 밀린 생존 게이지 · 펫의 배고픔(W7-④)
    await ringDue(ctx, w.id);
    return done({ done: true as const });
  },
});

/** (제어판) 제때 오는 알림의 점검 줄 — 주인 · "세계형 홈 설정"을 맡은 공동 작성자. 주소 · 비밀 값 · 세계와 사람은 안 실어요 */
export const w_wake_look = defineDoor<null, WakeLook>({
  name: "w_wake_look",
  mode: "read",
  open: "signed_in",
  reads: "server", // 예약의 상태 한 줄(w_wake)은 아무도 직접 못 읽는 표예요
  input: () => ({ ok: true, value: null }),
  run: async (ctx) => {
    if (!isOk(can(ctx.viewer, "home.world_config"))) return FORBIDDEN;
    if (!(await readWorldHome(ctx.tx)).on) return WORLD_OFF;
    const [w] = (await ctx.tx`select st, hit_at from app.w_wake where id = 1`) as unknown as Raw[];
    const [st, code] = String(w?.st ?? "off").split(":") as [string, string | undefined];
    return done({ st: st === "ok" || st === "nourl" || st === "absent" || st === "denied" ? st : "off", code: code ?? "", hit: w?.hit_at ? iso(w.hit_at) : null });
  },
});
