/**
 * 로그 파일에서 읽어 낸 줄(F14 — 가져오기 1단계의 결과 · 브라우저 안에서만).
 *
 * 파일은 **글자로만** 읽어요(D4 4-7 · D8 7-5): 브라우저의 DOMParser로 만든 문서는 화면에 붙이지 않고, 스크립트도 돌지 않고, 그림도 불러오지 않아요.
 * 읽어 낸 글자만 이 모양으로 옮겨요. 파일 자체는 어디에도 남기지 않아요.
 *
 * 이 파일은 DOM 없이 도는 순수한 함수만 둬요(단위 시험) — DOM을 쓰는 읽기는 dom.ts.
 */

import { gradeOf, type LogKind, type LogRoll, type LogStat } from "@/lib/data/log";

/** 탭(묶음)마다의 처음 고름 — 본문 · 잡담 · 빼기 */
export type GroupPick = "main" | "chat" | "drop";

export type RawMsg = {
  /** 파일 안의 차례(합친 뒤 다시 매김 — 4단계의 고침이 이 번호에 붙어요) */
  key: number;
  at: string | null;
  /** 탭 · 묶음 이름(코코포리아 = 탭 · Roll20 = 줄의 종류 · 붙여넣기 = [탭]) */
  group: string;
  who: string;
  /** 로그에 적힌 이름색(없으면 null) */
  color: string | null;
  /** 코코포리아 얼굴 그림 번호(파일 안의 그림을 가리킴) */
  face: string | null;
  kind: LogKind;
  text: string;
  dice?: LogRoll;
  stat?: LogStat;
  /** 오류 난 굴림(가져오지 않아요) */
  err?: boolean;
  /** 시스템 줄(상태 변화로 바꾸는 줄) */
  system?: boolean;
  /** 이름 · 시각을 앞 줄에서 이어받았나(Roll20 연속 발화) */
  follow?: boolean;
  /** 원래 굴림 줄의 글(주사위 카드로 안 바꿀 때 씀) */
  raw?: string;
};

export type RawGroup = { label: string; hint: string; pick: GroupPick; n: number };

export type ParsedFile = {
  name: string;
  bytes: number;
  from: "ccfolia" | "roll20" | "paste";
  msgs: RawMsg[];
  /** 얼굴 그림 번호 → data: 주소(코코포리아 — 그림 파일만 · 올릴 때 다시 검사해요) */
  faces: Record<string, string>;
  /** 처음 · 마지막 시각(없으면 null) */
  first: string | null;
  last: string | null;
};

const FW_GT = /[＞>]/;
const DOTS = new Set([".", "·", "。", "…", ".."]);

/** "." 한 글자 같은 줄 */
export const isDotLine = (text: string) => DOTS.has(text.trim());

/** "───✷───" 같은 꾸밈 줄(장면 구분선) */
export const isDecorLine = (text: string) => text.trim().length > 0 && /^[─━—\-~=✷✦✧*·•\s]+$/.test(text.trim());

/** 판정 안내 줄("✷ 판정 ✷" · "── 전투 ──") — 가운데 글만 남겨요 */
export function cueText(text: string): string | null {
  const m = text.trim().match(/^[─━—\-~=✷✦✧*·•\s]{1,}(.{1,20}?)[─━—\-~=✷✦✧*·•\s]{1,}$/);
  const mid = m?.[1]?.trim() ?? "";
  return mid && !/^[─━—\-~=✷✦✧*·•\s]+$/.test(mid) ? mid : null;
}

/**
 * 코코포리아(BCDice) 굴림 글 → 주사위 한 번.
 * cmd = 친 명령("CC<=60 듣기"), result = 결과 글("(1D100<=60) ＞ 21 ＞ 어려운 성공").
 */
export function parseRollText(cmd: string, result: string): { dice: LogRoll } | { err: true } {
  const r = result.trim();
  if (/^에러|^error/i.test(r)) return { err: true };
  const parts = r.split(FW_GT).map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return { err: true };
  const head = parts[0]!.replace(/\s*보너스,\s*패널티\s*주사위\[[^\]]*\]/g, "").trim();
  const expr = head.replace(/^\(|\)$/g, "").trim();
  const tg = expr.match(/<=\s*(\d+)/);
  const last = parts[parts.length - 1]!;
  const g = gradeOf(last);
  const valueText = g.result ? (parts[parts.length - 2] ?? "") : last;
  const num = valueText.match(/-?\d+/);
  const diceText = parts.slice(1).find((p) => /\[[\d,\s]+\]/.test(p));
  const dice = diceText ? (diceText.match(/\[([\d,\s]+)\]/)![1]!.split(",").map((x) => Number(x.trim())).filter((x) => Number.isFinite(x)).slice(0, 40)) : [];
  const c = cmd.trim();
  const skill = /^(cc|ccb|cbr|sccb)/i.test(c) ? c.replace(/^\S+\s*/, "").trim() : tg ? c : "";
  return {
    dice: {
      expr: expr.slice(0, 120),
      skill: skill.slice(0, 60),
      target: tg ? Number(tg[1]) : null,
      value: num ? Number(num[0]) : null,
      result: g.result,
      grade: g.grade,
      dice,
      dmg: null,
    },
  };
}

/** "[ 하람 ] SAN : 80 → 79" → 상태 변화 */
export function parseStatText(text: string): { who: string; stat: LogStat } | null {
  const m = text.trim().match(/^\[\s*(.+?)\s*\]\s*(.+?)\s*[:：]\s*(-?\d+)\s*(?:→|->)\s*(-?\d+)/);
  if (!m) return null;
  return { who: m[1]!.slice(0, 40), stat: { name: m[2]!.slice(0, 40), from: Number(m[3]), to: Number(m[4]) } };
}

/** 줄 글 안에 굴림이 같이 적힌 옛 코코포리아 · 붙여넣기("CC<=60 듣기 (1D100<=60) ＞ 21 ＞ 어려운 성공") */
export function splitInlineRoll(text: string): { cmd: string; result: string } | null {
  const m = text.match(/^(.*?)\s*(\(\s*\d*[Dd]\d+[^)]*\)\s*[＞>].*)$/s);
  if (!m || !m[2]) return null;
  return { cmd: m[1]!.trim(), result: m[2] };
}

/**
 * 붙여넣은 글 → 줄. 한 줄 = "[탭] 이름 : 글" 또는 "이름 : 글". 이름이 없는 줄은 앞 줄에 이어 붙여요.
 * 시각이 없어서 플레이 시간은 못 세요(시안 9-5 "붙여넣은 글에는 시각이 없어요").
 */
export function parsePaste(text: string): RawMsg[] {
  const out: RawMsg[] = [];
  for (const rawLine of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = rawLine.replace(/\s+$/, "");
    if (!line.trim()) continue;
    const m = line.match(/^\s*(?:\[([^\]]{1,20})\]\s*)?([^:：\[\]]{1,40}?)\s*[:：]\s?(.*)$/);
    if (m) {
      const group = m[1]?.trim() || "본문";
      const who = m[2]!.trim();
      const body = m[3] ?? "";
      const inline = splitInlineRoll(body);
      const roll = inline ? parseRollText(inline.cmd, inline.result) : null;
      if (roll && "dice" in roll) out.push({ key: out.length, at: null, group, who, color: null, face: null, kind: "dice", text: inline!.cmd, dice: roll.dice, raw: body });
      else out.push({ key: out.length, at: null, group, who, color: null, face: null, kind: "say", text: body });
    } else if (out.length) {
      out[out.length - 1]!.text += `\n${line}`;
    } else {
      out.push({ key: 0, at: null, group: "본문", who: "", color: null, face: null, kind: "narr", text: line });
    }
  }
  return out;
}

/**
 * 여러 파일 합치기 — 시각으로 이어 붙이고, 같은 줄(시각 · 탭 · 이름 · 글이 같음)은 한 번만(시안 9-5).
 * 시각이 없는 파일은 뒤에 차례대로 붙여요. 돌려줄 때 key를 0부터 다시 매겨요.
 */
export function mergeFiles(files: { msgs: RawMsg[] }[]): { msgs: RawMsg[]; dupes: number[] } {
  const seen = new Set<string>();
  const dupes: number[] = [];
  const all: { m: RawMsg; file: number; i: number }[] = [];
  files.forEach((f, fi) => {
    let n = 0;
    for (const m of f.msgs) {
      const id = m.at ? `${m.at}|${m.group}|${m.who}|${m.kind}|${m.text}` : null;
      if (id && seen.has(id)) {
        n++;
        continue;
      }
      if (id) seen.add(id);
      all.push({ m, file: fi, i: all.length });
    }
    dupes.push(n);
  });
  const timed = all.filter((x) => x.m.at);
  const untimed = all.filter((x) => !x.m.at);
  timed.sort((a, b) => (a.m.at! < b.m.at! ? -1 : a.m.at! > b.m.at! ? 1 : a.i - b.i));
  const msgs = [...timed, ...untimed].map((x, k) => ({ ...x.m, key: k }));
  return { msgs, dupes };
}

/** 탭(묶음) 목록과 처음 고름 */
export function groupsOf(msgs: RawMsg[]): RawGroup[] {
  const m = new Map<string, number>();
  for (const x of msgs) m.set(x.group, (m.get(x.group) ?? 0) + 1);
  return [...m.entries()].map(([label, n]) => ({ label, n, hint: hintOf(label), pick: pickOf(label) }));
}

function pickOf(label: string): GroupPick {
  const l = label.toLowerCase();
  if (/잡담|other|雑談|chat/.test(l)) return "chat";
  if (/정보|info|情報/.test(l)) return "drop";
  return "main";
}

const HINTS: Record<string, string> = {
  대사: "캐릭터 이름이 붙은 줄",
  나레이션: "이야기 서술(/desc)",
  굴림: "주사위 카드로 바뀌어요",
  "장식 줄": "장면 구분선으로 바뀌어요",
  "엔딩 문구": "가운데 정렬 엔딩(/emas)",
};
function hintOf(label: string): string {
  if (HINTS[label]) return HINTS[label]!;
  const p = pickOf(label);
  return p === "chat" ? "본문 사이에 작게 끼워 넣는 줄" : p === "drop" ? "방 안내 같은 줄" : "이야기 본문";
}

/** 회색 계열 이름색(코코포리아 기본 #888888 등)인가 — 그러면 색을 새로 정해요 */
export function isGrayish(hex: string | null): boolean {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return true;
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return Math.max(r, g, b) - Math.min(r, g, b) < 24;
}

/** #888 · rgb(…) → #rrggbb(못 읽으면 null) */
export function normalizeColor(v: string | null | undefined): string | null {
  if (!v) return null;
  const s = v.trim().toLowerCase();
  const short = s.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/);
  if (short) return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  const rgb = s.match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/);
  if (rgb) return `#${[rgb[1], rgb[2], rgb[3]].map((x) => Math.min(255, Number(x)).toString(16).padStart(2, "0")).join("")}`;
  return null;
}
