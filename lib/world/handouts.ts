/**
 * 핸드아웃(목록 "핸드아웃" — W10-①-가 · 기획서 11장 · 시안 11-3 `KD.ho` · D11-W10-1 4장)과 도감 설정. 서버(엔진 · 문) · 시험 플레이 · 연습실이 같은 모양을 써요.
 *
 * - ★ 열쇠(배포 뒤 못 바꿔요): body(내용) · pic · pic_fit · open(all 비밀 아님 · flag 비밀 — 플래그가 켜지면 모두에게 · never 비밀 — 끝까지) · flag · self(받은 사람이 스스로 공개할 수 있나).
 *   시안의 "받는 캐릭터"(to)는 안 만들어요 — 목록 관리의 [캐릭터에게 주기]가 대신해요(확정 2027-01-02 · D11-W10-1 1장 ③).
 * - 도감 설정(rules.dex) = 못 얻은 것을 어떻게 보이나: info · enemy · item · end 저마다 q(물음표) · hide(숨김).
 * - 모르는 공개 방법은 **비밀(끝까지)**로 읽어요(모를 때는 늘 좁은 쪽).
 */
import { fitPut, type Shot } from "./fit";
import { DEX } from "./limits";
import { CTRL } from "./text-clean";

export const HAND_OPEN = ["all", "flag", "never"] as const;
export type HandOpen = (typeof HAND_OPEN)[number];
export type HandoutDef = { id: string; n: string; body: string; pic: string | null; fit?: Shot; open: HandOpen; flag: string; self: boolean };

type Raw = Record<string, unknown>;
const obj = (x: unknown): Raw => (x && typeof x === "object" && !Array.isArray(x) ? (x as Raw) : {});
const FILE = /^[A-Za-z0-9_-]{1,120}$/;
/** 여러 줄 글 — 안 보이는 글자를 걷고 자름 */
const body = (x: unknown, max: number): string => (typeof x === "string" ? [...x.replace(/\r\n?/g, "\n").replace(CTRL, "")].slice(0, max).join("") : "");
/** 적 · 추적자의 도감 글 */
export const dexNote = (x: unknown): string => body(x, DEX.note);

export function readHandout(id: string, name: string, raw: unknown): HandoutDef {
  const d = obj(raw);
  const open = (HAND_OPEN as readonly unknown[]).includes(d.open) ? (d.open as HandOpen) : "never";
  const flag = open === "flag" && typeof d.flag === "string" && FILE.test(d.flag) ? d.flag : "";
  return { id, n: [...name].slice(0, DEX.name).join(""), body: body(d.body, DEX.body), pic: typeof d.pic === "string" && FILE.test(d.pic) ? d.pic : null, ...fitPut(d.pic_fit), open, flag, self: open !== "all" && d.self === true };
}

/* ── 도감 설정 ── */
export const DEX_KEYS = ["info", "enemy", "item", "end"] as const;
export type DexKey = (typeof DEX_KEYS)[number];
export type DexHow = "q" | "hide";
export type DexSet = Record<DexKey, DexHow>;
/** 처음 값(시안) — 아이템만 숨김 */
export const DEX_0: DexSet = { info: "q", enemy: "q", item: "hide", end: "q" };
/** 저장할 때 — 모르는 칸 · 값이면 null */
export function checkDexSet(raw: unknown): DexSet | null {
  const r = obj(raw);
  if (Object.keys(r).some((k) => !(DEX_KEYS as readonly string[]).includes(k)) || DEX_KEYS.some((k) => r[k] !== "q" && r[k] !== "hide")) return null;
  return Object.fromEntries(DEX_KEYS.map((k) => [k, r[k]])) as DexSet;
}
export const dexSetOf = (rules: unknown): DexSet => checkDexSet(obj(rules).dex) ?? DEX_0;
