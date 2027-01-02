/**
 * 세계 쪽 값 검사(화면과 서버가 같은 함수) — 화면의 칸 길이만 믿지 않아요(D7 L7).
 * 통과하면 다듬은 값, 아니면 null. 글 칸은 글자로만 다뤄요(서식 · 링크 없음).
 */
import { checkDexSet } from "./handouts";
import { checkSparSet } from "./spars";
import { checkPairSet } from "./pairs";
import { checkCraftSet, checkFarmSet } from "./crafts";
import { checkBoxSet } from "./bases";
import { checkLetterSet } from "./letters";
import { checkCombatSet, checkHealSet } from "./battleSet";
import { checkCommSet } from "./comms";
import { ROLL_KEYS, checkRoll, checkSys, type RollKey } from "./rollRules";
import { DAY_KEYS, checkDay, type DayKey } from "./day";
import { toImageRef, type ImageRef } from "@/lib/media/refs";
import { CURSOR_0, SCREEN_FX_0, checkCursorPatch, checkScreenFxPatch } from "@/lib/effects/config";
import { checkAlSet } from "./alarms";
import { CURSOR_AT, LIST_ID, YT_ID, contrast, readCur, readCust, readSkin } from "./design";
import { readIntroFit, readPicFit, shotOf } from "./fit";
import { RULE_KEYS, checkRule, type RuleKey } from "./rules";
import { bodyText, lineText } from "./text-clean";
import { SYS_PIC, WORLD_APPROVE, WORLD_BRIGHT, WORLD_FONTS, WORLD_JOIN, WORLD_MAKERS, WORLD_PALETTES, WORLD_SPEC, WORLD_STYLES } from "./keys";
import { HAPPEN, ITEM_LIMITS, SKIN, WORLD_LIMITS as L } from "./limits";
import type { SysPic, WorldFieldKey, WorldFields, WorldHome } from "./types";
import { PIN_SHAPES, PLACE_KINDS } from "./engine/places";

export { bodyText, lineText } from "./text-clean";

export const worldName = (raw: unknown): string | null => lineText(raw, L.name) || null;
export const worldOne = (raw: unknown): string | null => lineText(raw, L.one);
/** 같은 이름인지 견주는 글자(앞뒤 빈칸 · 큰 작은 영어 글자는 같은 것으로) */
export const worldNameKey = (name: string): string => name.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();

const pick =
  <T extends string>(list: readonly T[]) =>
  (raw: unknown): T | null =>
    list.includes(raw as T) ? (raw as T) : null;
const bool = (raw: unknown): boolean | null => (typeof raw === "boolean" ? raw : null);
const int = (min: number, max: number) => (raw: unknown) => (typeof raw === "number" && Number.isInteger(raw) && raw >= min && raw <= max ? raw : null);

/** 올린 그림 한 장(앨범 글 가리키기는 안 받아요 — 세계의 그림은 세계에 딸린 파일이에요) · 없음은 null */
function pic(raw: unknown): { v: ImageRef | null } | null {
  if (raw === null) return { v: null };
  const r = toImageRef(raw);
  return r && "file" in r ? { v: { file: r.file } } : null;
}
export function readSysPic(raw: unknown): SysPic | null {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  if (!(SYS_PIC as readonly unknown[]).includes(r.t)) return null;
  if (r.t === "mark") return { t: "mark" };
  const fit = shotOf({ crop: r.crop }, "sq");
  const crop = fit ? { crop: fit.crop } : {};
  if (r.t === "pic") return { t: "pic", ...crop };
  return typeof r.file === "string" && r.file.length > 0 && r.file.length <= 120 ? { t: "file", file: r.file, ...crop } : null;
}

/** 칸 하나의 값 검사 — 됨이면 { value } · 틀리면 null */
export function checkField<K extends WorldFieldKey>(key: K, raw: unknown): { value: WorldFields[K] } | null {
  const wrap = (v: unknown) => (v === null ? null : { value: v as WorldFields[K] });
  if ((RULE_KEYS as readonly string[]).includes(key)) return checkRule(key as RuleKey, raw) as { value: WorldFields[K] } | null;
  if ((ROLL_KEYS as readonly string[]).includes(key)) return checkRoll(key as RollKey, raw) as { value: WorldFields[K] } | null;
  // 세계 설정 › 시간 · 시스템 › 켜기(W4-③)
  if ((DAY_KEYS as readonly string[]).includes(key)) return checkDay(key as DayKey, raw) as { value: WorldFields[K] } | null;
  if (key === "sys") return checkSys(raw) as { value: WorldFields[K] } | null;
  // 세계 설정 › 시스템 › 상점(W6-①) — 화폐 이름(1 ~ 6자 · 한 줄) · MPC 호감도 쓰기
  if (key === "shop") {
    const m = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
    if (!m || Object.keys(m).length !== 2 || typeof m.loveW !== "boolean" || typeof m.coin !== "string") return null;
    const coin = m.coin.replace(/\s+/g, " ").trim();
    if (!coin || [...coin].length > ITEM_LIMITS.coin) return null;
    return { value: { coin, loveW: m.loveW } as WorldFields[K] };
  }
  // 세계 설정 › 시스템 › 제작 · 키우기(W7-①)
  if (key === "craftSet") {
    const got = checkCraftSet(raw);
    return got.ok ? { value: got.value as WorldFields[K] } : null;
  }
  if (key === "farmSet") return wrap(checkFarmSet(raw));
  // 세계 설정 › 시스템 › 공동 창고(W7-②)
  if (key === "boxSet") return wrap(checkBoxSet(raw));
  // 세계 설정 › 시스템 › 편지 · 통신(W7-③)
  if (key === "letterSet") return wrap(checkLetterSet(raw));
  // 세계 설정 › 시스템 › 전투 · 회복(W8-①)
  if (key === "combatSet") return wrap(checkCombatSet(raw));
  if (key === "healSet") return wrap(checkHealSet(raw));
  // 세계 설정 › 시스템 › 페어(W8-③-가)
  if (key === "pairSet") return wrap(checkPairSet(raw));
  // 세계 설정 › 시스템 › 도감 · 엔딩 수집(W10-①-가)
  if (key === "dexSet") return wrap(checkDexSet(raw));
  // 세계 설정 › 시스템 › 대련(W8-③-나)
  if (key === "sparSet") return wrap(checkSparSet(raw));
  // 세계 설정 › 알림 · 권한(W9-①)
  if (key === "al") return wrap(checkAlSet(raw));
  if (key === "commSet") {
    const got = checkCommSet(raw);
    return got.ok ? { value: got.value as WorldFields[K] } : null;
  }
  // 세계 설정 › 지도(W5-①) — 켬/끔 · 장소 번호 모양(있는 장소인지는 저장하는 문이 봐요)
  if (key === "map") {
    const m = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
    // 연결된 곳만 지도에(W5-②)는 옛 화면이 안 보낼 수 있어서 없으면 끔
    if (!m || typeof m.linkOnly !== "boolean" || typeof m.start !== "string" || !(m.start === "" || /^[A-Za-z0-9_-]{1,64}$/.test(m.start))) return null;
    if (m.nearOnly !== undefined && typeof m.nearOnly !== "boolean") return null;
    if (Object.keys(m).some((k) => !["linkOnly", "start", "nearOnly", "pic", "pins"].includes(k))) return null;
    const out: WorldFields["map"] = { linkOnly: m.linkOnly, start: m.start, nearOnly: m.nearOnly === true };
    // 지도 그림 · 종류 기본 핀(W5-③-나) — 없으면 그대로 둠(옛 화면) · 그림은 파일 번호 모양만(내 것 · 이 세계의 것인지는 저장하는 문이 봐요)
    if (m.pic !== undefined) {
      const f = m.pic === null ? null : m.pic && typeof m.pic === "object" && !Array.isArray(m.pic) ? (m.pic as Record<string, unknown>).file : undefined;
      if (f !== null && !(typeof f === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(f) && Object.keys(m.pic as object).length === 1)) return null;
      out.pic = f === null ? null : { file: f };
    }
    if (m.pins !== undefined) {
      const pins = m.pins && typeof m.pins === "object" && !Array.isArray(m.pins) ? (m.pins as Record<string, unknown>) : null;
      if (!pins || Object.keys(pins).length !== PLACE_KINDS.length) return null;
      const got = {} as NonNullable<WorldFields["map"]["pins"]>;
      for (const k of PLACE_KINDS) {
        const x = pins[k] && typeof pins[k] === "object" ? (pins[k] as Record<string, unknown>) : null;
        if (!x || Object.keys(x).length !== 2 || typeof x.c !== "string" || !/^#[0-9a-fA-F]{6}$/.test(x.c) || !(PIN_SHAPES as readonly unknown[]).includes(x.s)) return null;
        got[k] = { c: x.c.toLowerCase(), s: x.s as (typeof PIN_SHAPES)[number] };
      }
      out.pins = got;
    }
    return { value: out as WorldFields[K] };
  }
  switch (key as WorldFieldKey) {
    case "name":
      return wrap(worldName(raw));
    case "one":
      // 세계 설정에서는 한 줄 소개를 비워 둘 수 없어요(09-3 "고칠 것: 빈 한 줄 소개") — 새 세계 만들기에서만 비워도 돼요
      return wrap(worldOne(raw) || null);
    case "intro":
      return wrap(bodyText(raw, L.intro));
    case "notice":
      return wrap(bodyText(raw, L.notice));
    case "credit":
      return wrap(lineText(raw, L.credit));
    case "sys_name":
      return wrap(lineText(raw, L.sysName) || null);
    case "intro_pic":
    case "pic": {
      const p = pic(raw);
      return p ? { value: p.v as WorldFields[K] } : null;
    }
    case "sys_pic":
      return wrap(readSysPic(raw));
    case "bright":
      return wrap(pick(WORLD_BRIGHT)(raw));
    case "notice_on":
    case "allow_copy":
    case "allow_reexport":
      return wrap(bool(raw));
    case "join":
      return wrap(pick(WORLD_JOIN)(raw));
    case "approve":
      return wrap(pick(WORLD_APPROVE)(raw));
    case "spec":
      return wrap(pick(WORLD_SPEC)(raw));
    case "max":
      return wrap(int(L.people.min, L.people.max)(raw));
    case "per_char":
      return wrap(int(L.perChar.min, L.perChar.max)(raw));
    case "style":
      return wrap(pick(WORLD_STYLES)(raw));
    case "pal":
      return wrap(pick(WORLD_PALETTES)(raw));
    case "font":
      return wrap(pick(WORLD_FONTS)(raw));
    case "tfont":
      if (raw === null) return { value: null as WorldFields[K] };
      return wrap(pick(WORLD_FONTS)(raw));
    case "bgmOn":
      return wrap(bool(raw));
    case "bgmYt":
      return typeof raw === "string" && (raw === "" || YT_ID.test(raw)) ? { value: raw as WorldFields[K] } : null;
    case "bgmList":
      return typeof raw === "string" && (raw === "" || LIST_ID.test(raw)) ? { value: raw as WorldFields[K] } : null;
    case "bgmT":
      return typeof raw === "string" && raw.length <= HAPPEN.bgmTitle ? { value: (lineText(raw, HAPPEN.bgmTitle) ?? "") as WorldFields[K] } : null;
    case "bgmVol":
      return wrap(int(HAPPEN.vol.min, HAPPEN.vol.max)(raw));
    // 배경 그림 · 덮는 정도 · 칸 투명도 · 화면 효과 · 다크 컬러칩(W9-①)
    case "bg": {
      // { file, pc?, mob? } — 맞춘 자리는 읽는 함수가 범위로 맞춰요
      const { pc, mob, ...only } = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
      const p = pic(raw === null ? null : typeof raw === "object" ? only : raw);
      const bg = readSkin({ bg: p?.v ? { ...p.v, pc, mob } : null }).bg;
      return p && (p.v === null || bg) ? { value: bg as WorldFields[K] } : null;
    }
    case "bgDim":
      return wrap(int(SKIN.dim.min, SKIN.dim.max)(raw));
    case "bgTr":
      return wrap(int(SKIN.tr.min, SKIN.tr.max)(raw));
    case "fx": {
      if (raw === null) return { value: null as WorldFields[K] };
      const full = checkScreenFxPatch(raw).ok && Object.keys(SCREEN_FX_0).every((k) => k in (raw as object));
      return full ? { value: readSkin({ fx: raw }).fx as WorldFields[K] } : null;
    }
    case "dark": {
      if (raw === null) return { value: null as WorldFields[K] };
      const r = typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
      if (Object.keys(r).length !== 2 || !(r.cust === null || readCust(r.cust))) return null;
      return wrap(readSkin({ dark: r }).dark);
    }
    case "cur": {
      const r = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
      if (Object.keys(r).length !== 2 || !(CURSOR_AT as readonly unknown[]).includes(r.at)) return null;
      const full = r.at === "own" ? checkCursorPatch(r.cfg).ok && Object.keys(CURSOR_0).every((k) => k in (r.cfg as object)) : r.cfg === null;
      return full ? wrap(readCur(r)) : null;
    }
    case "pic_fit":
      return raw && typeof raw === "object" && !Array.isArray(raw) ? { value: readPicFit(raw) as WorldFields[K] } : null;
    case "intro_fit":
      return raw && typeof raw === "object" && !Array.isArray(raw) ? { value: readIntroFit(raw) as WorldFields[K] } : null;
    case "cust": {
      if (raw === null) return { value: null as WorldFields[K] };
      return wrap(readCust(raw));
    }
    default:
      return null;
  }
}

export const FIELD_KEYS: readonly WorldFieldKey[] = [
  "name", "one", "intro", "intro_pic", "intro_fit", "pic", "pic_fit", "bright", "notice_on", "notice", "credit", "allow_copy", "allow_reexport",
  "join", "max", "per_char", "spec", "sys_name", "sys_pic", "style", "pal", "cust", "font", "tfont", "bgmOn", "bgmYt", "bgmList", "bgmT", "bgmVol", "bg", "bgDim", "bgTr", "fx", "dark", "cur",
  "approve", ...RULE_KEYS, ...ROLL_KEYS, ...DAY_KEYS, "sys", "map", "shop", "craftSet", "farmSet", "boxSet", "letterSet", "commSet", "combatSet", "healSet", "pairSet", "sparSet", "dexSet", "al",
];

/** 두 값이 같은가(칸 하나 — 그림 · 색 묶음은 속까지) */
export const sameValue = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && sameValue((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
};

/** 직접 고른 색에서 글자가 안 읽히나(본문 4.5 — D1 CONTRAST). 막지는 않고 알려 줘요 */
export const hardToRead = (c: { sf: string; tx: string }): boolean => contrast(c.sf, c.tx) < 4.5;

/** 홈의 세계형 설정 — 보낸 칸만. 모르는 칸 · 틀린 값이면 그 칸 이름 */
export function checkWorldHome(raw: unknown): { ok: true; value: Partial<WorldHome> } | { ok: false; field: string } {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!r || !Object.keys(r).length) return { ok: false, field: "patch" };
  const out: Partial<WorldHome> = {};
  for (const [k, v] of Object.entries(r)) {
    if (k === "on" && typeof v === "boolean") out.on = v;
    else if (k === "makers" && (WORLD_MAKERS as readonly unknown[]).includes(v)) out.makers = v as WorldHome["makers"];
    else if (k === "font" && (WORLD_FONTS as readonly unknown[]).includes(v)) out.font = v as WorldHome["font"];
    else return { ok: false, field: k };
  }
  return { ok: true, value: out };
}
