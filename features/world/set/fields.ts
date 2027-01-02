/** 세계 설정의 칸 표(11-1) — 칸이 어느 구역 · 어느 작은 탭에 있는지 · 저장된 값을 화면 모양으로 · 값을 사람이 읽는 글로 · 틀린 칸 찾기 */
import { mapFieldsOf } from "@/lib/world/engine/places";
import { checkField } from "@/lib/world/input";
import { readIntroFit, readPicFit } from "@/lib/world/fit";
import { FX_FILTER_LABEL, FX_PARTICLE_LABEL } from "@/lib/text/editor";
import { AL_0 } from "@/lib/world/alarms";
import type { WorldDesign } from "@/lib/world/design";
import { ST } from "@/lib/world/textSet";
import { BARS, W_AL, type SysPicKind } from "@/lib/world/keys";
import { BRIGHT_NAME, FONT_NAME, JOIN_NAME, PALETTE_NAME, SHAPE_NAME, SPEC_NAME, STYLE_NAME, SYS_PIC_NAME, WT } from "@/lib/world/text";
import { COMBAT_SET_0, HEAL_SET_0 } from "@/lib/world/battleSet";
import { FT as BTT } from "@/lib/world/textBattle";
import { BAR_NAME, RULES_0, oldPct, rulesFit } from "@/lib/world/rules";
import { ROLL_0, dieText, readSys, rollFit } from "@/lib/world/rollRules";
import { DAY_RULES_0 } from "@/lib/world/day";
import { FT, SYS_NAME } from "@/lib/world/textFlow";
import { SYSTEMS } from "@/lib/world/keys";
import { ROLL_KINDS } from "@/lib/world/keys";
import { ROLL_KIND_NAME, RT } from "@/lib/world/textRun";
import { BT } from "@/lib/world/textBag";
import { HT } from "@/lib/world/textHappen";
import { CT, TRAIT_MODE_NAME } from "@/lib/world/textChar";
import type { CharPic } from "@/lib/world/char";
import type { WorldDetail, WorldFieldKey, WorldFields } from "@/lib/world/types";
import { PLT } from "@/lib/world/textPlace";
import { ACTS } from "@/lib/world/engine/effects";
import { fxWorldOf } from "@/lib/world/engine/fxWorld";
import { validEffect } from "@/lib/world/engine/valid";
import { BDT } from "@/lib/world/textBody";
import { PAIR_SET_0 } from "@/lib/world/pairs";
import { PRT } from "@/lib/world/textPair";
import { DEX_0, DEX_KEYS } from "@/lib/world/handouts";
import { SPAR_SET_0 } from "@/lib/world/spars";
import { DT } from "@/lib/world/textDex";
import { SPT } from "@/lib/world/textSpar";
import { CRAFT_SET_0, FARM_SET_0, checkCraftSet } from "@/lib/world/crafts";
import { shopOf } from "@/lib/world/items";
import { KT } from "@/lib/world/textCraft";
import { BOX_SET_0 } from "@/lib/world/bases";
import { ET } from "@/lib/world/textBase";
import { LETTER_SET_0 } from "@/lib/world/letters";
import { COMM_SET_0, checkCommSet } from "@/lib/world/comms";
import { CMT, LT } from "@/lib/world/textLetter";
import { AT } from "@/lib/world/textAil";
import { MT } from "@/lib/world/textMpc";
import { ACT_NAME, REFILL_BASE_NAME, REFILL_NAME, TT, hourName } from "@/lib/world/textTime";

export const SECS = { basic: ["intro", "entry"], people: ["gm", "join"], chr: ["stat", "trait", "bar", "make", "pf", "bag", "act", "dead"], dice: ["die", "kind", "crit"], time: ["day", "tz"], sys: ["on", "map", "battle", "heal", "pair", "spar", "dex", "shop", "craft", "farm", "box", "letter", "comm"], design: ["theme", "font", "back", "cur", "bgm"], alert: ["al", "perm"] } as const;
export type Sec = keyof typeof SECS;
export type Sub = (typeof SECS)[Sec][number];
export const SEC_KEYS = Object.keys(SECS) as Sec[];

export const PLACE: Record<WorldFieldKey, [Sec, Sub]> = {
  name: ["basic", "intro"], one: ["basic", "intro"], intro: ["basic", "intro"], intro_pic: ["basic", "intro"], intro_fit: ["basic", "intro"], pic: ["basic", "intro"], pic_fit: ["basic", "intro"], bright: ["basic", "intro"],
  notice_on: ["basic", "entry"], notice: ["basic", "entry"], credit: ["basic", "entry"], allow_copy: ["basic", "entry"], allow_reexport: ["basic", "entry"],
  join: ["people", "join"], max: ["people", "join"], per_char: ["people", "join"], spec: ["people", "join"], sys_name: ["people", "join"], sys_pic: ["people", "join"],
  style: ["design", "theme"], pal: ["design", "theme"], cust: ["design", "theme"], font: ["design", "font"], tfont: ["design", "font"],
  bgmOn: ["design", "bgm"], bgmYt: ["design", "bgm"], bgmList: ["design", "bgm"], bgmT: ["design", "bgm"], bgmVol: ["design", "bgm"],
  bg: ["design", "back"], bgDim: ["design", "back"], bgTr: ["design", "back"], fx: ["design", "back"], dark: ["design", "theme"], cur: ["design", "cur"], al: ["alert", "al"],
  stats: ["chr", "stat"], traits: ["chr", "trait"], total: ["chr", "make"], trMode: ["chr", "make"], trN: ["chr", "make"], approve: ["chr", "make"], skill: ["chr", "make"], skillOpen: ["chr", "make"], skillSay: ["chr", "make"], pf: ["chr", "pf"],
  bars: ["chr", "bar"], items: ["chr", "pf"], money: ["chr", "pf"], bag: ["chr", "bag"], eq: ["chr", "bag"],
  acts: ["chr", "act"], refill: ["chr", "act"], refillH: ["chr", "act"], refillBase: ["chr", "act"], revive: ["chr", "dead"], reviveV: ["chr", "dead"], newChar: ["chr", "dead"],
  dieN: ["dice", "die"], dieM: ["dice", "die"], succ: ["dice", "die"], show: ["dice", "die"], anim: ["dice", "die"], perKind: ["dice", "kind"],
  critOn: ["dice", "crit"], critHi: ["dice", "crit"], fumLo: ["dice", "crit"], coop: ["dice", "crit"],
  dayOn: ["time", "day"], dayFmt: ["time", "day"], dayOwn: ["time", "day"], tzOn: ["time", "tz"], tzN: ["time", "tz"], sys: ["sys", "on"], map: ["sys", "map"], shop: ["sys", "shop"], craftSet: ["sys", "craft"], farmSet: ["sys", "farm"], boxSet: ["sys", "box"], letterSet: ["sys", "letter"], commSet: ["sys", "comm"], combatSet: ["sys", "battle"], healSet: ["sys", "heal"], pairSet: ["sys", "pair"], sparSet: ["sys", "spar"], dexSet: ["sys", "dex"],
};

/** w_get이 준 세계 → 설정 칸 값(서버의 fieldsNow와 같은 모양 — "내가 본 값"으로 다시 보내요) */
export function fieldsOf(d: WorldDetail): WorldFields {
  const g = d.gm_side;
  return {
    name: d.name, one: d.one, intro: d.intro, intro_pic: d.intro_pic, intro_fit: d.intro_fit, pic: d.pic, pic_fit: d.pic_fit, bright: d.bright, notice_on: d.notice_on, notice: d.notice, credit: d.credit,
    allow_copy: g?.allow_copy ?? false, allow_reexport: g?.allow_reexport ?? false, join: d.join, max: d.max, per_char: d.per_char, spec: d.spec, sys_name: d.sys_name, sys_pic: d.sys_pic,
    style: d.design.style, pal: d.design.pal, cust: d.design.cust, font: d.design.font, tfont: d.design.tfont,
    bgmOn: d.design.bgmOn, bgmYt: d.design.bgmYt, bgmList: d.design.bgmList, bgmT: d.design.bgmT, bgmVol: d.design.bgmVol, bg: d.design.bg, bgDim: d.design.bgDim, bgTr: d.design.bgTr, fx: d.design.fx, dark: d.design.dark, cur: d.design.cur, al: g?.al ?? AL_0, approve: d.approve, ...(g?.rules ?? RULES_0), ...(g?.roll ?? ROLL_0),
    ...(g?.time ?? DAY_RULES_0), sys: g?.sys ?? readSys(null), map: g?.map ?? mapFieldsOf(null), shop: g?.shop ?? shopOf(null), craftSet: g?.craftSet ?? CRAFT_SET_0, farmSet: g?.farmSet ?? FARM_SET_0, boxSet: g?.boxSet ?? BOX_SET_0,
    letterSet: g?.letterSet ?? LETTER_SET_0, commSet: g?.commSet ?? COMM_SET_0, combatSet: g?.combatSet ?? COMBAT_SET_0, healSet: g?.healSet ?? HEAL_SET_0, pairSet: g?.pairSet ?? PAIR_SET_0, sparSet: g?.sparSet ?? SPAR_SET_0, dexSet: g?.dexSet ?? DEX_0,
  };
}

/** 고치는 중 값으로 디자인 묶음을(미리보기) */
export const designOf = (f: WorldFields): WorldDesign => ({
  v: 1, style: f.style, pal: f.pal, cust: f.cust, font: f.font, tfont: f.tfont, bgmOn: f.bgmOn, bgmYt: f.bgmYt, bgmList: f.bgmList, bgmT: f.bgmT, bgmVol: f.bgmVol, bg: f.bg, bgDim: f.bgDim, bgTr: f.bgTr, fx: f.fx, dark: f.dark, cur: f.cur,
});

const CUT = 60;
const short = (s: string) => {
  const one = s.replace(/\s+/g, " ").trim();
  return [...one].length > CUT ? `${[...one].slice(0, CUT).join("")}…` : one || WT.set.empty;
};
/** 값 하나를 글로("바뀐 것" 줄 · 다른 창에서 바뀐 값 견주기) */
export function say(key: WorldFieldKey, v: unknown): string {
  const named = (m: Record<string, string>) => m[v as string] ?? WT.set.none;
  switch (key) {
    case "notice_on":
    case "allow_copy":
    case "allow_reexport":
    case "skill":
    case "skillOpen":
      return v ? WT.set.on : WT.set.off;
    case "pic":
    case "bg":
    case "intro_pic":
      return v ? WT.set.picOn : WT.set.none;
    case "bright":
      return named(BRIGHT_NAME);
    case "join":
      return named(JOIN_NAME);
    case "spec":
      return named(SPEC_NAME);
    case "style":
      return named(STYLE_NAME);
    case "pal":
      return named(PALETTE_NAME);
    case "font":
      return named(FONT_NAME);
    case "tfont":
      return v === null ? WT.set.tfontSame : named(FONT_NAME);
    case "pic_fit": {
      const f = readPicFit(v);
      return `${WT.set.slotCard} ${f.card.zoom}% · ${WT.set.slotHero} ${f.hero.zoom}%`;
    }
    case "intro_fit": {
      const f = readIntroFit(v);
      return f.shape === "orig" ? SHAPE_NAME.orig : `${SHAPE_NAME[f.shape]} · ${f.crop.zoom}%`;
    }
    case "approve":
      return named(CT.set.make.approveName);
    case "trMode":
      return named(TRAIT_MODE_NAME);
    case "total":
    case "trN":
      return `${Number(v)}${CT.set.point}`;
    case "bars":
      return short(BARS.map((k) => (v as WorldFields["bars"])[k]).filter((b) => b.on).map((b) => `${b.n} ${b.start}${b.regen ? ` (${AT.set.regenN} ${b.regen < 0 ? "−" : "+"}${Math.abs(b.regen)})` : ""} (${BDT.set.say(b.end === "mut" ? `${BDT.set.of.mut} ${b.mut} ${b.grace}${BDT.set.hour}` : BDT.set.of[b.end])})`).join(" · "));
    case "items":
      return (v as WorldFields["items"]).length ? BT.count((v as WorldFields["items"]).reduce((n, x) => n + x.n, 0)) : WT.set.none;
    case "eq":
      return short((v as WorldFields["eq"]).map((e) => `${e.n}${e.c > 1 ? ` ×${e.c}` : ""}`).join(" · ")) || WT.set.none;
    case "money":
      return String(v);
    case "bag":
      return v === 0 ? BT.set.bag.free : `${Number(v)}${BT.set.bag.unit}`;
    case "skillSay":
      return v ? short(String(v)) : CT.set.make.sayNone;
    case "stats":
    case "traits":
    case "pf":
      return short((Array.isArray(v) ? v : []).map((x) => (x as { n?: string }).n || WT.set.empty).join(" · ")) || WT.set.none;
    case "max":
      return WT.set.nPeople(Number(v));
    case "per_char":
      return WT.perLine(Number(v));
    case "cust":
      return v && typeof v === "object" ? Object.values(v).join(" · ") : WT.set.none;
    case "sys_pic":
      return SYS_PIC_NAME[(v as { t?: SysPicKind } | null)?.t ?? "mark"];
    case "anim":
    case "newChar":
    case "critOn":
    case "bgmOn":
    case "dayOn":
    case "tzOn":
      return v ? WT.set.on : WT.set.off;
    case "tzN":
      return short((v as string[]).join(" · "));
    case "acts":
      return short(ACTS.filter((k) => (v as WorldFields["acts"])[k] > 0).map((k) => `${ACT_NAME[k]} ${(v as WorldFields["acts"])[k]}`).join(" · ")) || TT.set.actRow(0);
    case "revive":
      return named(AT.set.of);
    case "refill":
      return named(REFILL_NAME);
    case "refillH":
      return hourName(Number(v));
    case "refillBase":
      return named(REFILL_BASE_NAME);
    case "dayFmt":
      return named(FT.time.fmtName);
    case "map": {
      const m = v as WorldFields["map"];
      return `${m.linkOnly ? PLT.set.linkOn : PLT.set.linkOff}${m.nearOnly ? ` · ${PLT.set.nearOn}` : ""} · ${m.start ? PLT.set.startSet : PLT.set.startFirst} · ${m.pic ? PLT.set.picOn : PLT.set.picOff}`;
    }
    case "shop": {
      const s = v as WorldFields["shop"];
      return `${s.coin} · ${s.loveW ? MT.set.loveOn : MT.set.loveOff}`;
    }
    case "craftSet": {
      const c = v as WorldFields["craftSet"];
      return short(KT.set.say(c.craftOn, c.craftN.map((n, i) => KT.set.nth(n, i + 1)), c.craftHow));
    }
    case "boxSet": {
      const b = v as WorldFields["boxSet"];
      return ET.set.say(b.n, b.where, b.take);
    }
    case "letterSet":
      return LT.set.say(v as WorldFields["letterSet"]);
    case "commSet":
      return CMT.set.say(v as WorldFields["commSet"]);
    case "combatSet": {
      const c = v as WorldFields["combatSet"];
      return BTT.set.say(c.item, c.turn, BTT.set.wipeOf[c.wipe]);
    }
    case "healSet": {
      const h = v as WorldFields["healSet"];
      return short(BARS.map((k) => `${BAR_NAME[k]} ${h[k].who === "off" ? BTT.set.whoOf.off : `${h[k].who === "pair" ? `${BTT.set.whoOf.pair} ` : ""}${h[k].dice.join(" / ")}`}`).join(" · "));
    }
    case "pairSet": {
      const p = v as WorldFields["pairSet"];
      return PRT.set.say(p.n, p.coop);
    }
    case "sparSet": {
      const p = v as WorldFields["sparSet"];
      return SPT.set.say(p.real, p.dare, p.day, p.bond);
    }
    case "dexSet": {
      const p = v as WorldFields["dexSet"];
      return DEX_KEYS.map((k) => `${DT.set.key[k]} ${DT.set.how[p[k]]}`).join(" · ");
    }
    case "farmSet": {
      const f = v as WorldFields["farmSet"];
      return KT.set.farmSay(f.crop, f.ani);
    }
    case "sys":
      return short(SYSTEMS.filter((k) => (v as WorldFields["sys"])[k]).map((k) => SYS_NAME[k][0]).join(" · ")) || WT.set.none;
    case "bgmYt":
    case "bgmList":
      return v ? String(v) : WT.set.none;
    case "bgmVol":
      return `${Number(v)}`;
    case "bgDim":
    case "bgTr":
      return `${Number(v)}${ST.back.pct}`;
    case "fx": {
      const c = v as WorldFields["fx"];
      return c ? ST.back.fxOf(c.p === "none" ? null : FX_PARTICLE_LABEL[c.p], c.f === "none" ? null : FX_FILTER_LABEL[c.f]) : WT.set.none;
    }
    case "dark": {
      const c = v as WorldFields["dark"];
      return c ? (c.cust ? WT.set.field.cust : PALETTE_NAME[c.pal]) : WT.set.none;
    }
    case "cur":
      return ST.cur.at[(v as WorldFields["cur"]).at];
    case "al": {
      const off = W_AL.filter((k) => !(v as WorldFields["al"])[k]).map((k) => ST.al.names[k][0]);
      return off.length ? short(ST.al.offs(off.join(" · "))) : ST.al.allOn;
    }
    case "show":
      return named(RT.set.showName);
    case "coop":
      return named(RT.set.coopName);
    case "dieM":
      return `D${Number(v)}`;
    case "perKind":
      return short(ROLL_KINDS.flatMap((k) => ((v as WorldFields["perKind"])[k] ? [`${ROLL_KIND_NAME[k]} ${dieText((v as WorldFields["perKind"])[k]!)}`] : [])).join(" · ")) || WT.set.none;
    default:
      return short(String(v ?? ""));
  }
}

export type Edits = { [K in WorldFieldKey]?: { from: WorldFields[K]; to: WorldFields[K] } };

/** 저장을 막는 칸(빈 이름 · 빈 한 줄 소개 · 켰는데 빈 주의사항 · 빈 시스템 이름 · 겹친 이름) */
export function errorsOf(f: WorldFields, edits: Edits, taken: string | null): Partial<Record<WorldFieldKey, string>> {
  const out: Partial<Record<WorldFieldKey, string>> = {};
  const S = WT.set;
  for (const k of Object.keys(edits) as WorldFieldKey[]) {
    if (checkField(k, f[k])) continue;
    out[k] = k === "name" ? S.nameErr : k === "one" ? S.oneErr : k === "sys_name" ? S.sysErr : S.field[k];
  }
  if (out.traits && f.traits.some(oldPct)) out.traits = BT.set.trait.pct;
  else if (out.traits && f.traits.every((t) => t.n.trim()) && f.traits.some((t) => t.e && !(t.v > 0))) out.traits = BT.set.trait.err;
  else if (out.traits) out.traits = CT.set.trait.err;
  const noMut = out.bars ? BARS.map((k) => f.bars[k]).find((b) => b.on && b.end === "mut" && !b.mut.trim()) : undefined;
  if (out.bars) out.bars = noMut ? BDT.set.nameErr(noMut.n) : BT.set.bar.err;
  // 변이한 동안 효과 — 서버와 같은 검사(고른 스탯을 그사이 뺀 것 등 · W8-②-나)
  else if (edits.bars && BARS.some((k) => f.bars[k].on && f.bars[k].end === "mut" && f.bars[k].mutE.some((e) => !validEffect(e, { ctx: "mut", save: true }, fxWorldOf(f)).ok))) out.bars = BDT.set.effErr;
  if (out.eq) out.eq = BT.set.bag.err;
  if (out.items) out.items = BT.set.start.err;
  if (out.tzN) out.tzN = TT.set.tzErr;
  if (out.acts) out.acts = TT.set.actErr;
  if (out.shop) out.shop = MT.set.coinErr;
  if (out.craftSet) {
    const got = checkCraftSet(f.craftSet);
    out.craftSet = !got.ok && got.why ? KT.set.err[got.why] : KT.set.errAny;
  }
  if (out.farmSet) out.farmSet = KT.set.farmErr;
  if (out.combatSet) out.combatSet = BTT.set.err;
  if (out.healSet) out.healSet = BTT.set.healErr;
  if (out.boxSet) out.boxSet = ET.set.err;
  if (out.letterSet) out.letterSet = LT.set.err;
  if (out.commSet) {
    const got = checkCommSet(f.commSet);
    out.commSet = !got.ok && got.why ? CMT.set.err[got.why] : CMT.set.errAny;
  }
  for (const k of ["stats", "pf"] as const) if (out[k]) out[k] = k === "stats" ? CT.set.stat.err : CT.set.pf.err;
  if ((edits.stats || edits.total) && !out.stats && !rulesFit(f)) out.total = CT.set.make.totalErr;
  if (taken !== null && f.name.trim() === taken) out.name = WT.nameDup;
  if ((edits.critHi || edits.fumLo || edits.dieN || edits.dieM || edits.critOn) && !rollFit(f)) out.critHi = RT.set.critErr;
  if ((edits.notice_on || edits.notice) && f.notice_on && !f.notice.trim()) out.notice = S.noticeErr;
  if ((edits.bgmOn || edits.bgmYt || edits.bgmList) && f.bgmOn && !f.bgmYt && !f.bgmList) out.bgmYt = HT.set.urlErr;
  return out;
}

/** 지금 고른 시스템 계정 그림(저장 전 값으로) — 기본 마크거나 대표 그림이 없으면 없음 */
export function sysFaceOf(f: Pick<WorldFields, "sys_pic" | "pic">): CharPic | null {
  const p = f.sys_pic;
  const file = p.t === "file" ? p.file : p.t === "pic" && f.pic && "file" in f.pic ? f.pic.file : null;
  return file ? { file, ...(p.t !== "mark" && p.crop ? { crop: p.crop } : {}) } : null;
}
