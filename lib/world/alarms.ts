/**
 * 세계의 알림 기본값(W9-① · 시안 World-Set 11-1 "알림 · 권한" `al` · 기획서 12장) — GM이 정하는 처음 값이에요.
 * 참여자가 그 알림을 **한 번이라도** 켜거나 끄면 그 사람 것이 먼저예요. GM에게만 가는 〈승인을 기다리는 부탁〉은 여기에 없어요(늘 켜진 채로 시작).
 * 저장하는 곳 = 세계 규칙 묶음의 `al`(★) — 없는 칸은 켬.
 */
import { W_AL, W_NOTIFY, type WorldAl, type WorldNotify } from "./keys";

export type AlSet = Record<WorldAl, boolean>;
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const NOTIFY_OF: Record<WorldAl, WorldNotify> = { msg: "w_msg", call: "w_call", story: "w_story", battle: "w_battle", vote: "w_vote", hand: "w_hand", done: "w_done", tracker: "w_tracker" };

const readAl = (raw: unknown): AlSet => Object.fromEntries(W_AL.map((k) => [k, !(isObj(raw) && raw[k] === false)])) as AlSet;
export const AL_0: AlSet = readAl(null);
export const alSetOf = (rules: unknown): AlSet => readAl(isObj(rules) ? rules.al : null);
/** 저장 전 검사 — 여덟 칸이 모두 켬 / 끔이어야 해요 */
export function checkAlSet(raw: unknown): AlSet | null {
  if (!isObj(raw) || Object.keys(raw).length !== W_AL.length || !W_AL.every((k) => typeof raw[k] === "boolean")) return null;
  return readAl(raw);
}
/** 그 사람에게 실제로 걸리는 켬 / 끔 — 그 사람이 정한 것 → GM의 기본값 → 켬. al = 규칙 묶음의 `al` 그대로 */
export function kindsOf(al: unknown, kinds: unknown): Record<WorldNotify, boolean> {
  const [base, mine] = [readAl(al), isObj(kinds) ? kinds : {}];
  const def = Object.fromEntries(W_AL.map((k) => [NOTIFY_OF[k], base[k]])) as Partial<Record<WorldNotify, boolean>>;
  return Object.fromEntries(W_NOTIFY.map((k) => [k, typeof mine[k] === "boolean" ? mine[k] : (def[k] ?? true)])) as Record<WorldNotify, boolean>;
}
