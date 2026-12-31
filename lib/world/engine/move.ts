/**
 * [이동] 블록 · 지도 이동(W5-① · D11 9-4 · 13-3 · D11-W5-1 4장 · 6장 6번 · 11번) — 판(run.ts)에서 떼어 낸 몫.
 * 판 · 줄 · 흐름의 함수는 run.ts의 것을 그대로 써요(flow.ts와 같은 방식).
 */
import type { SendCard } from "../flowCards";
import type { Block, Rich } from "./blocks";
import { costText, gaugeNames, moveCheck, payCost, startOf, type Lack, type MoveWhy, type PlaceDef, type PlaceLink } from "./places";
import { markPlace } from "./quest";
import { alive, blockOf, branchWho, condCtx, emit, gmNote, go, josaOf, next, presserOf, sys1, type Board, type Run, type Wait } from "./run";
import { HUNT_0 } from "../trackers";
import { reap } from "./death";
import { huntRoll } from "./hunt";
import { turnOver } from "./lively";
import { endOf, stunned } from "./sheet";
import type { Kit } from "./types";
import { ACT_SYS } from "./acts";
import { hourOn, placeEffects, placeOn } from "./placeFx";
import { TT } from "../textTime";
import type { ActCtx } from "./places";

/** 행동 횟수 비용을 셈하는 데 드는 것(W5-③-가) — 그 종류의 시스템이 켜진 세계에서만 */
export const actCtx = (b: Board, kit: Kit): ActCtx => ({ kit, on: (k) => b.sys[ACT_SYS[k]] === true });

/* ── [이동](W5-① · D11 9-4 · 13-3 · D11-W5-1 4장 · 6장 6번 · 11번) ── */

/**
 * [이동] 블록 — 도착 장소의 조건 · 연결 · 비용을 안 봐요 · 옮겨진 사람의 턴으로 안 세요 · 다른 방에 묶여 있어도 옮겨요 · 핀 없는 장소도 돼요.
 * 옮겨지는 사람이 그 방의 살아 있는 사람 전부면 **방째** · 일부면 도착 장소에 **새 방**(흐름은 누른 사람이 있는 방에서 이어져요).
 */
export function moveStep(b: Board, kit: Kit, run: Run, blk: Extract<Block, { t: "move" }>): void {
  // 지역을 고르면 그 지역의 처음 장소로(D6c 5장 — 겹을 건너뛰어도 돼요)
  const raw = b.places.get(blk.v.place);
  const to = raw?.isArea ? startOf(raw, b.places) : raw;
  if (!to) {
    gmNote(b, kit, run, blk.id, "이동할 장소 없음 — [이동] 건너뜀");
    return next(run);
  }
  if (blk.v.who === "split") {
    const cands = alive(b).map((c) => ({ id: c.id, n: c.name }));
    if (!cands.length) {
      gmNote(b, kit, run, blk.id, "보낼 사람 없음 — [이동] 건너뜀");
      return next(run);
    }
    const line = emit(b, kit, { room: b.room, kind: "send", scope: "room", to: [], by: null, name: "", ...sendFace(run, blk.id, to.name, cands) });
    run.wait = { t: "send", block: blk.id, card: line.id };
    if (run.presser) run.bound = [run.presser];
    b.out.runChanged = true;
    return;
  }
  const live = alive(b).map((c) => c.id);
  const who = blk.v.who === "room" ? live : blk.v.who === "presser" ? [presserOf(run)].filter((x): x is string => x !== null && live.includes(x)) : branchWho(run).filter((x) => live.includes(x));
  moveChars(b, kit, run, blk.id, to, who);
  next(run);
}
/** 지도 이동이 막힌 까닭(★ 문이 같은 낱말로 답해요 — WorldReason) */
export type MoveFail = { ok: false; why: "room_busy" | "move_busy" | "timer_lock" | "char_stun" | "not_in_room" | MoveWhy; lack?: Lack[]; msg?: string };
/**
 * 지도 이동 — 방째 옮겨요(W5-① · 시안 10-13 · D11-W5-1 4장). 권한(방을 만든 사람 · GM 쪽)은 문이 먼저 봐요.
 * 막힘: 진행 중 · 다른 방에 묶인 캐릭터 · 제한시간 "이동 막기" · 행동 못 함(이동) · 장소 검사(보임 · 해금 · 연결 · 조건 · 비용).
 * 됨: 모두 가진 것을 확인한 뒤 비용을 한 번에 · 살아 있는 캐릭터 모두 1턴 · "장소 옮기기까지" 효과 끝 · 줄 + 들어갈 때 지문
 * by = 옮긴 사람의 이름(캐릭터 이름 · GM이면 "GM") · links · linkOnly = 연결(지도를 끈 세계는 늘 연결된 곳만)
 */
export function moveWhy(b: Board, kit: Kit, to: PlaceDef | undefined, links: readonly PlaceLink[], linkOnly: boolean, gm = false): { ok: true; skipped: number; to: PlaceDef } | MoveFail {
  if (b.run) return { ok: false, why: "room_busy" };
  const live = alive(b);
  if (!live.length) return { ok: false, why: "not_in_room" };
  if (live.some((c) => c.busy !== null)) return { ok: false, why: "move_busy" };
  if (b.timer?.lock && b.timer.ends > kit.now) return { ok: false, why: "timer_lock" };
  const sheets = live.flatMap((c) => (b.sheets.get(c.id) ? [b.sheets.get(c.id)!] : []));
  // GM 비상구(확인 2026-12-19 · D11-W5-1 11장): 장소의 보임 · 해금 · 연결 · 조건 · 비용 · 행동 못 함을 안 봐요 — 진행 중 · 다른 방에 묶임 · 제한시간은
  // GM이 끝낼 도구가 따로 있어서 그대로(반쯤 돌던 흐름이 장소를 잃지 않게)
  if (gm) {
    const dest = to?.isArea ? startOf(to, b.places) : to;
    if (!dest) return { ok: false, why: to ? "area_empty" : "place_gone" };
    if (dest.id === b.place) return { ok: false, why: "same_place" };
    return { ok: true, skipped: 0, to: dest };
  }
  if (sheets.some((s) => stunned(s, "move", kit))) return { ok: false, why: "char_stun" };
  const got = moveCheck({ from: b.place, to, links, linkOnly, look: { chars: sheets, cond: (c) => condCtx(b, kit, c?.id ?? null) }, movers: sheets, by: b.places, act: actCtx(b, kit) });
  return got.ok ? { ok: true, skipped: got.skipped.length, to: got.to } : { ok: false, why: got.why, ...(got.lack ? { lack: got.lack } : {}), ...(got.msg !== undefined ? { msg: got.msg } : {}) };
}
/**
 * gm = GM 비상구(GM 쪽이 옮김) — 검사 · 비용 · 턴 없이 옮기고 "장소 옮기기까지" 효과만 끝내요. 손댄 기록은 문이 남겨요.
 */
export function mapMove(b: Board, kit: Kit, to: PlaceDef | undefined, links: readonly PlaceLink[], linkOnly: boolean, by: string, gm = false): { ok: true } | MoveFail {
  const got = moveWhy(b, kit, to, links, linkOnly, gm);
  if (!got.ok) return got;
  const sheets = alive(b).flatMap((c) => (b.sheets.get(c.id) ? [b.sheets.get(c.id)!] : []));
  const p = got.to;
  for (const s of sheets) {
    const t = gm ? endOf(s, "move") : endOf(turnOver(payCost(p, s, actCtx(b, kit)), kit), "move");
    if (t !== s || !gm) {
      b.sheets.set(s.id, t);
      b.out.turned.add(s.id);
    }
    b.out.at.set(s.id, b.room);
  }
  const paid = gm ? "" : costText(p, b.coin, (id) => kit.item(id)?.n ?? "아이템", actCtx(b, kit).on, gaugeNames(kit));
  sys1(b, kit, "room", `${by} — 이 방을 ${p.name}${josaOf("으로/로", p.name)} 이동. 방의 캐릭터 모두 동행.${paid ? ` (${paid}씩 소모)` : ""}`);
  if (got.skipped) b.out.lines.push({ id: kit.id(), room: b.room, kind: "sys", scope: "gm", to: [], by: null, name: "", text: "아직 지원하지 않는 비용 — 건너뜀(생존 게이지)" });
  if (gm) b.out.lines.push({ id: kit.id(), room: b.room, kind: "sys", scope: "gm", to: [], by: null, name: "", text: "GM 비상구로 이동 — 연결 · 조건 · 비용 확인 없음, 턴 경과 없음" });
  const first = !b.visited.has(p.id);
  b.place = p.id;
  b.out.moves.push({ t: "room", room: b.room, place: p.id, first });
  arrive(b, kit, b.room, p, first, sheets.map((x) => x.id));
  b.visited.add(p.id);
  // 이동만 해도 추적자가 나타나요(W8-②-가 · D11 10장) — GM 비상구는 턴이 아니라서 안 굴려요
  if (!gm) {
    reap(b, kit);
    huntRoll(b, kit, { enter: true, turn: true, move: true });
  }
  return { ok: true };
}

/** 옮겨요 — 방째 또는 새 방. 방 수 끝에 닿았으면 통째로 안 하고(반쯤 하지 않게) GM에게만 한 줄(D11-W5-1 6장 11번) */
export function moveChars(b: Board, kit: Kit, run: Run, block: string, to: PlaceDef, who: readonly string[]): void {
  const ids = [...new Set(who)];
  if (!ids.length) return gmNote(b, kit, run, block, "이동할 사람 없음 — [이동] 건너뜀");
  const live = alive(b).map((c) => c.id);
  const whole = live.every((c) => ids.includes(c));
  if (whole && b.place === to.id) return gmNote(b, kit, run, block, `이미 "${to.name}"에 있음 — [이동] 건너뜀`);
  if (!whole && b.roomsLeft <= 0) return gmNote(b, kit, run, block, "이 세계에 방을 더 열 수 없음 — [이동] 건너뜀");
  const movers = b.chars.filter((c) => (whole ? true : ids.includes(c.id)));
  // "장소 옮기기까지" 효과는 옮겨진 사람에게서 끝나요(D6b 9장)
  for (const c of movers) {
    const s = b.sheets.get(c.id);
    if (!s) continue;
    const t = endOf(s, "move");
    if (t !== s) {
      b.sheets.set(c.id, t);
      b.out.turned.add(c.id);
    }
  }
  const names = movers.filter((c) => c.alive && c.owner !== null).map((c) => c.name).join(", ");
  if (whole) {
    run.came = true;
    sys1(b, kit, "room", `이 방이 "${to.name}"${josaOf("으로/로", to.name)} 이동.`);
    b.place = to.id;
    const first = !b.visited.has(to.id);
    b.out.moves.push({ t: "room", room: b.room, place: to.id, first });
    arrive(b, kit, b.room, to, first, movers.filter((c) => c.alive).map((c) => c.id));
    b.visited.add(to.id);
    for (const c of movers) if (c.alive && c.owner !== null) b.out.at.set(c.id, b.room);
    return;
  }
  const room = kit.id();
  const lead = (run.presser && movers.find((c) => c.id === run.presser)) || movers[0]!;
  b.roomsLeft--;
  b.out.moves.push({ t: "split", from: b.room, room, place: to.id, name: to.name, mode: b.meta.mode, hidden: b.meta.hidden, madeBy: lead.owner, chars: movers.map((c) => c.id), first: true });
  sys1(b, kit, "room", `${names} — "${to.name}"${josaOf("으로/로", to.name)} 출발`);
  for (const c of movers) b.out.at.set(c.id, room);
  const follow = run.presser !== null && movers.some((c) => c.id === run.presser);
  // 갈라진 사람이 지금 있는 방 — 같이 하는 퀘스트가 이 흐름 뒤에서 끝나면 그 방에도 알려요(D11-W6-2 11장 · 무작위 조합 씨앗 568에서 찾음)
  b.away = new Map(b.away);
  for (const c of b.chars) {
    const went = ids.includes(c.id);
    if (went === follow) b.away.delete(c.id);
    else b.away.set(c.id, went ? room : b.room);
  }
  if (follow) {
    run.came = true;
    // 흐름이 누른 사람을 따라 새 방으로 — 이 방의 "방" 플래그 · 제한시간은 이 방에 남아요.
    // 남는 캐릭터의 "그 캐릭터만" 플래그도 판에서 내려요(새 방의 판을 새로 실은 모습과 같게 — 적을 값은 out에 그대로 · W5-③-가 무작위 조합 씨앗 231에서 찾음)
    leaveRoom(b);
    const stay = b.chars.filter((c) => !ids.includes(c.id)).map((c) => `@${c.id}`);
    for (const k of [...b.flags.on]) if (stay.some((t) => k.endsWith(t))) b.flags.on.delete(k);
    b.room = room;
    b.chars = movers;
    b.place = to.id;
    b.visited = new Set([to.id]);
  } else b.chars = b.chars.filter((c) => !ids.includes(c.id));
  emit(b, kit, { room, kind: "sys", scope: "room", to: [], by: null, name: "", text: `${names} — ${to.name} 도착` });
  arrive(b, kit, room, to, true, movers.filter((c) => c.alive).map((c) => c.id));
}
/** 흐름이 다른 방으로 옮겨 가기 전 — 이 방의 "방" 플래그(열쇠 플래그@r)는 "플래그@r:방"으로 · 제한시간은 이 방 몫으로 남겨요 */
function leaveRoom(b: Board): void {
  for (const [k, v] of [...b.out.flags]) {
    if (!k.endsWith("@r")) continue;
    b.out.flags.delete(k);
    b.out.flags.set(`${k}:${b.room}`, v);
  }
  for (const k of [...b.flags.on]) if (k.endsWith("@r")) b.flags.on.delete(k);
  if (b.out.timerChanged || b.timer) b.out.stash.push({ room: b.room, timer: b.timer });
  b.timer = null;
  b.out.timerChanged = false;
  b.hunt = { ...HUNT_0, off: b.hunt.off }; // 따라붙은 추적자는 원래 방에 남아요(D11 10장)
}
/**
 * 도착 — 들어갈 때 지문(시스템 계정 이름 · 그림 · 첫 방문만 / 매번 — 기획서 7장) + 장소 효과 "들어올 때 한 번"(W5-③-가 · 들어온 사람마다 · 매번) ·
 * "실제 N시간마다"를 지금부터 세기 시작해요. chars = 들어온 살아 있는 캐릭터
 */
export function arrive(b: Board, kit: Kit, room: string, to: PlaceDef, first: boolean, chars: readonly string[]): void {
  if (to.text && (to.when !== "first" || first)) {
    const rich: Rich[] = [{ t: to.text }];
    emit(b, kit, { room, kind: "acct", scope: "room", to: [], by: "acct", name: b.sysName, text: to.text, rich, ...(to.pic ? { pic: to.pic, ...(to.picFit ? { fit: to.picFit } : {}) } : {}) });
  }
  const { list, later } = placeEffects(to, kit, "enter");
  if (later) emit(b, kit, { room, kind: "sys", scope: "gm", to: [], by: null, name: "", text: `아직 지원하지 않는 장소 효과 — 건너뜀(${to.name} · 들어올 때)` });
  const texts: string[] = [];
  for (const id of chars) {
    const s = b.sheets.get(id);
    if (!s) continue;
    const got = list.length ? placeOn(to, list, s, kit) : { s, text: "" };
    // 퀘스트의 "장소 가기"도 여기서 채워요(W6-②)
    const t = markPlace(hourOn(to, got.s, kit, false).s, kit, to.id, to.area);
    if (t !== s) b.sheets.set(id, t);
    if (got.text) texts.push(got.text);
  }
  if (texts.length) emit(b, kit, { room, kind: "sys", scope: "room", to: [], by: null, name: "", text: TT.fxLine(to.name, texts.join(" · ")) });
}
/** 떼어 보낼 사람을 정하는 카드(기다리는 모습) */
const sendFace = (run: Run, block: string, place: string, cands: SendCard["cands"]): { text: string; card: SendCard } => ({
  text: `"${place}"${josaOf("으로/로", place)} 보낼 사람 선택`,
  card: { v: 1, t: "send", run: run.id, block, place, cands, sent: [], st: "wait" },
});
/** 방의 사람이 바뀌었어요 — 고를 사람을 지금 방에 맞춰요(run.ts의 regroup) */
export function resend(b: Board, run: Run, blk: Extract<Block, { t: "move" }>, id: string): void {
  const raw = b.places.get(blk.v.place);
  const to = raw?.isArea ? startOf(raw, b.places) : raw;
  b.out.fixes.push({ room: b.room, id, ...sendFace(run, blk.id, to?.name ?? "", alive(b).map((c) => ({ id: c.id, n: c.name }))) });
}
/** 떼어 보낼 사람이 정해졌어요 */
export function sent(b: Board, kit: Kit, run: Run, chars: readonly string[]): void {
  const w = run.wait as Extract<Wait, { t: "send" }>;
  const blk = blockOf(run, w.block) as Extract<Block, { t: "move" }> | undefined;
  const raw = blk ? b.places.get(blk.v.place) : undefined;
  const to = raw?.isArea ? startOf(raw, b.places) : raw; // 지역이면 처음 장소로(W5-②)
  const who = chars.map((id) => ({ id, n: b.chars.find((c) => c.id === id)?.name ?? "" }));
  b.out.fixes.push({ room: b.room, id: w.card, card: { v: 1, t: "send", run: run.id, block: w.block, place: to?.name ?? "", cands: [], sent: who, st: to ? "done" : "void" }, text: to?.name ?? "" });
  run.wait = null;
  run.bound = [];
  b.out.runChanged = true;
  if (to && blk) moveChars(b, kit, run, blk.id, to, chars);
  next(run);
  go(b, kit);
}
