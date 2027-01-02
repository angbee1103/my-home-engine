/**
 * 교육(W6-② · 기획서 9 · 10장 · 시안 World-Sys `eduNpc` · D11-W6-2 3장) — MPC에게 값을 내고 스탯 · 특성을 올려요.
 * 막는 차례: 호감도 단계 → 기본 조건 → 더 올릴 수 있나 → 화폐 → 아이템 → 하루 횟수 → 행동 횟수(훈련). 판정이 있으면 실패해도 값 · 횟수를 써요(D11-W6-2 2장 ④).
 */
import { BAG, RULE_LIMITS } from "../limits";
import type { MpcDef } from "../mpcs";
import type { TrainDef } from "../quests";
import { GT } from "../textLetter";
import { QT } from "../textQuest";
import { TT } from "../textTime";
import { actLeft, actMax, spendAct } from "./acts";
import { applyEffects } from "./apply";
import type { RollV } from "./blocks";
import { check } from "./cond";
import { dayEnd } from "./happen";
import { favorOf, favorOn } from "./mpc";
import { markRoll, payable, takeOpen } from "./quest";
import { todayOf } from "./questBlock";
import { bump, cardText, condCtx, countOf, emit, judgeCard, noRun, passed, rollOne, sys1, type Board } from "./run";
import type { Kit, Sheet } from "./types";

export type EduWhy = "edu_stage" | "edu_cond" | "edu_max" | "no_money" | "edu_item" | "edu_day" | "act_none";
/** 하루 횟수의 열쇠(w_counters) — 교육 × 캐릭터 × 오늘 */
export const eduKey = (t: string, char: string, today: string): string => `t:${t}:c:${char}:${today}`;
/** 오르는 것이 주스탯인가 특성인가(없는 스탯이면 null = 못 여는 교육) */
export const eduStat = (t: TrainDef, kit: Pick<Kit, "rules">): { k: "stat" | "trait"; n: string } | null => {
  const s = kit.rules.stats.find((x) => x.id === t.stat);
  const tr = kit.rules.traits.find((x) => x.id === t.stat);
  return s ? { k: "stat", n: s.n } : tr ? { k: "trait", n: tr.n } : null;
};

/** 그 MPC에게 이 교육을 지금 받을 수 있나(stage = 필요한 단계 번호 · 비면 누구나) */
export function eduWhy(b: Board, kit: Kit, m: MpcDef, t: TrainDef, stage: string, s: Sheet): { why: EduWhy; arg: string } | null {
  const st = stage ? m.stages.find((x) => x.id === stage) : undefined;
  const no = (why: EduWhy, arg = "") => ({ why, arg });
  // 호감도를 끈 세계 · MPC면 0으로 셈해요(Y91과 같게)
  if (st && (favorOn(m, kit.loveW) ? favorOf(s, m.id) : 0) < st.a) return no("edu_stage", st.n);
  if (!check(t.conds, condCtx(b, kit, s.id))) return no("edu_cond");
  const of = eduStat(t, kit);
  if (!of) return no("edu_cond");
  if ((s[of.k === "stat" ? "stats" : "traits"][t.stat] ?? RULE_LIMITS[of.k].min) >= RULE_LIMITS[of.k].max) return no("edu_max");
  if (s.money < t.coin) return no("no_money");
  if (t.item && payable(s, t.item, kit) < t.itemN) return no("edu_item", kit.item(t.item)?.n ?? "물건");
  if (countOf(b, eduKey(t.id, s.id, todayOf(b, kit))) >= t.day) return no("edu_day");
  const left = b.sys.growth ? actLeft(s, kit, "train") : null;
  if (left !== null && left < 1) return no("act_none");
  return null;
}

/** 교육을 받아요(막힘은 부르는 쪽이 eduWhy로 먼저) */
export function doEdu(b: Board, kit: Kit, m: MpcDef, t: TrainDef, char: string): void {
  let s = b.sheets.get(char)!;
  const of = eduStat(t, kit)!;
  const key = eduKey(t.id, char, todayOf(b, kit));
  const it = t.item ? kit.item(t.item) : undefined;
  const max = actMax(s, kit, "train");
  s = { ...s, money: Math.min(BAG.moneyMax, s.money - t.coin) };
  if (t.item) s = takeOpen(s, t.item, t.itemN);
  s = spendAct(s, kit, "train", 1) ?? s;
  bump(b, key);
  b.sheets.set(char, s);
  const paid = [t.coin ? QT.pay.coin(t.coin, b.coin) : "", it ? QT.pay.item(it.n, t.itemN) : ""].filter((x) => x).join(" · ");
  let ok = true;
  if (t.chk === "yes") {
    // 판정 종류가 없는 굴림이라 세계의 기본 주사위로 · 스탯 보너스와 "다음 한 번"은 보통 판정과 같게
    const v: RollV = { memo: "", once: "no", kind: "battle", stat: t.cs, dc: t.cv, dice: { n: b.roll.dieN, m: b.roll.dieM }, who: "presser", coop: 0, rule: "any", hide: false, hmsg: "", crit: false };
    const r = rollOne(b, kit, v, char, s.name);
    ok = passed(r.res);
    const run = noRun(`${QT.mpc.edu} · ${t.n}`, char, kit.now);
    const j = judgeCard(b, kit, run, "", v, null, [r], r.res, "done");
    emit(b, kit, { room: b.room, kind: "judge", scope: "room", to: [], by: null, name: "", text: cardText(b, kit, v, [r], r.res, "done"), card: { ...j.card, label: j.card.label || QT.mpc.edu }, gm: j.gm });
    if (ok) b.sheets.set(char, markRoll(b.sheets.get(char)!, kit, t.cs));
  }
  s = b.sheets.get(char)!;
  let res = GT.fail;
  if (ok) {
    const got = applyEffects([{ k: of.k, pick: t.stat, tg: "me", parts: [{ sign: 1, kind: "num", v: t.amt }], min: null, max: null, unit: "n", dur: "perm", cond: "none" }], new Map([[char, s]]), { me: char, pick: null, room: [char] }, { ctx: "reward", from: t.n, ref: null }, kit, dayEnd(kit.now, kit.dayH));
    const up = got.changes.find((c) => c.t === "score");
    s = got.all.get(char)!;
    b.sheets.set(char, s);
    res = QT.mpc.up(of.n, up?.t === "score" ? up.by : t.amt);
    sys1(b, kit, "room", QT.line.edu(s.name, m.n, res, paid));
  } else sys1(b, kit, "room", QT.line.eduFail(s.name, m.n, t.n, paid));
  // 성장창의 "기록"(W7-③) — 그 캐릭터의 주인 · GM 쪽에게만
  b.out.grow.push({ char, k: "edu", ref: `${m.id}:${t.id}`, name: t.n, res, cost: [paid, max !== null && b.sys.growth ? GT.cost(1) : ""].filter((x) => x).join(" · ") });
  // 남은 횟수는 그 캐릭터의 주인 · GM 쪽에게만(P5)
  const left = QT.line.eduLeft(Math.max(0, t.day - countOf(b, key)), t.day);
  sys1(b, kit, "chars", max !== null && b.sys.growth ? `${left} · ${TT.actUsed("train", 1, actLeft(s, kit, "train") ?? 0, max)}` : left, [char]);
}
