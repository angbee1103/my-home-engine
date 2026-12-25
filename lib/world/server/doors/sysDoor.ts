import "server-only";
import type { Fail } from "@/lib/data/types";
import { NOT_FOUND, type DoorCtx } from "@/lib/server/door";
import { isIdLike } from "@/lib/server/ids";
import { memberish } from "@/lib/auth/can";
import { gmSide, worldCan, type WorldReason } from "../../can";
import { tidyTimer } from "../../engine/flow";
import { settle } from "../../engine/run";
import type { Sheet } from "../../engine/types";
import type { CharBody } from "../../keys";
import type { MakeDone } from "../../types";
import { loadBoard, lockRun, saveBoard, type Loaded2 } from "../board";
import { done, isFail, onceDoor, peekWorld, stop, type Raw } from "../common";
import { fightingNow } from "../battle";
import { peekRoom, type RoomLock } from "../rooms";
import { loadSheets, type WorldKit } from "../sheet";
import { myChar } from "./bag";

/**
 * 시스템 탭의 창들(제작 · 키우기 · 거점 · 공동 창고 · 편지 · 성장 · 펫)과 무전 창의 문이 같이 쓰는 겉(W7-①에서 갈라 냄 · W7-②).
 * 읽기 = 그 캐릭터의 주인 · GM 쪽만(가방과 같은 자격) / 쓰기 = 번호표 → 방 잠금 → 내 캐릭터인가 → 캐릭터 잠금 · 판 싣기 → 볼 때 계산 → 묶임 → 일 → 적기
 */
export type SysDoorKey = "craft" | "farm" | "base" | "storage" | "letter" | "comm" | "growth" | "pet" | "bond" | "gacha" | "heal";
const OFF: Record<SysDoorKey, WorldReason> = { craft: "craft_off", farm: "farm_off", base: "base_off", storage: "store_off", letter: "letter_off", comm: "comm_off", growth: "edu_off", pet: "pet_off", bond: "bond_off", gacha: "gacha_off", heal: "heal_off" };
const ACT = { craft: "craft.act", farm: "farm.act", base: "base.act", storage: "store.act", letter: "letter.act", comm: "comm.act", growth: "edu.take", pet: "pet.act", bond: "bond.act", gacha: "gacha.act", heal: "heal.act" } as const;

export type At = { id: string; name: string; can: boolean; s: Sheet; w: WorldKit; /** 그 캐릭터가 든, 지금 보는 방(다른 방을 보고 있으면 null) */ room: RoomLock | null; /** 그 방의 장소 */ place: string | null };
/** 읽기 문의 겉 — 그 캐릭터를 볼 수 있는 사람인가 · 켠 시스템인가 · 지금 이 방에서 할 수 있나 */
export async function seat(ctx: DoorCtx, char: unknown, room: unknown, sys: SysDoorKey, extra: (world: string) => Promise<readonly string[]> = async () => []): Promise<At | Fail> {
  const { tx, viewer: v, now } = ctx;
  const [c] = isIdLike(char) ? ((await tx`select id, name, world_id, owner_id from app.w_characters where id = ${char} and state = 'ok'`) as unknown as Raw[]) : [];
  const w = await peekWorld(ctx, c?.world_id ?? null);
  if (isFail(w)) return w;
  if (!c) return NOT_FOUND;
  const id = c.id as string;
  const own = v.id !== null && c.owner_id === v.id;
  if (worldCan(v, "bag.see", { ...w.t, own }).result !== "ok") return NOT_FOUND;
  const r = isIdLike(room) ? await peekRoom(ctx, room, w) : null;
  const at = r && !isFail(r) && r.w.id === w.id ? r : null;
  const here = at?.chars.find((x) => x.id === id);
  const l = await loadSheets(tx, w.id, [id], now, await extra(w.id), here ? { room: at!.id } : {});
  if (!l.w.sys[sys]) return stop(OFF[sys]);
  const s = l.now.get(id);
  if (!s) return NOT_FOUND;
  const can = !!at && !!here && own && worldCan(v, ACT[sys], { ...w.t, done: at.done, own, in_room: true, body: here.body as CharBody }).result === "ok";
  return { id, name: c.name as string, can, s, w: l.w, room: here ? at : null, place: here ? at!.place : null };
}
/** 목록 줄의 이름(물건) */
export async function namesIn(ctx: DoorCtx, world: string, ids: readonly string[]): Promise<Map<string, string>> {
  const list = [...new Set(ids)].filter((x) => x);
  if (!list.length) return new Map();
  return new Map(((await ctx.tx`select id, name from app.w_list_items where world_id = ${world} and id = any(${list})`) as unknown as Raw[]).map((r) => [r.id as string, r.name as string]));
}

export type In = { room: unknown; char: unknown; what: unknown; key: unknown };
/** gm = 누른 사람이 그 세계의 GM 쪽인가(자기 캐릭터로 누르는 중이어도 — 스스로에게 승인을 부탁하지 않게) */
export type Work = { x: Loaded2; r: RoomLock; me: string; s: Sheet; gm: boolean };
/** 일의 답 — after = 판을 적은 뒤에 할 일(새 줄의 번호를 가리키는 표) */
export type Out = { res?: { win: boolean; text: string }; asked?: true; after?: () => Promise<void> };
export function sysDoor(ctx: DoorCtx, name: string, sys: SysDoorKey, input: In, items: readonly string[] | ((world: string) => Promise<readonly string[]>), work: (w: Work) => Promise<Fail | Out> | Fail | Out, /** 더 실을 횟수 열쇠(스킬의 횟수 — W7-⑤) */ counts?: (l: Loaded2["l"]) => readonly string[]) {
  return onceDoor<MakeDone>(ctx, name, input.key, async () => {
    if (!isIdLike(input.room)) return NOT_FOUND;
    const r = await lockRun(ctx, input.room, false);
    if (isFail(r)) return r;
    const me = await myChar(ctx, r, input.char, ACT[sys]);
    if (isFail(me)) return me;
    const x = await loadBoard(ctx, r, true, { items: typeof items === "function" ? await items(r.w.id) : items, ...(counts ? { counts } : {}) });
    const kit = x.l.w.kit;
    if (settle(x.b, kit)) {
      tidyTimer(x.b, kit);
      return (await saveBoard(ctx, x)) ?? done({ settled: true });
    }
    if (!x.b.sys[sys]) return stop(OFF[sys]);
    const c = x.b.chars.find((y) => y.id === me.id);
    const s = x.b.sheets.get(me.id);
    if (!c?.alive || !s) return stop("char_dead");
    if (c.busy) return stop("char_busy");
    // 싸우는 중이면 스킬 · 회복 · 펫은 행동 줄로만(Y11 · Y155)
    if ((sys === "bond" || sys === "heal" || sys === "pet") && fightingNow(x.b, [me.id])) return stop("in_battle");
    const got = await work({ x, r, me: me.id, s, gm: gmSide(r.w.t.seat) && memberish(ctx.viewer) });
    if (isFail(got)) return got;
    tidyTimer(x.b, kit);
    const bad = await saveBoard(ctx, x);
    if (bad) return bad;
    await got.after?.();
    return done({ settled: false, ...(got.res?.text ? { res: got.res } : {}), ...(got.asked ? { asked: true as const } : {}) });
  });
}
