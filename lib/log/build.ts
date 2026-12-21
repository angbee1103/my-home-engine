/**
 * 가져오기의 2 · 3 · 4단계를 줄에 입혀요(F14 · 순수한 함수 — 단위 시험).
 *
 * - 2단계: 탭(묶음)마다 본문 / 잡담 / 빼기 · 줄 정리(상태 칩 · 주사위 카드 · KP 글은 나레이션 · 잡담 역할의 줄은 잡담 · "." 줄 지우기 · 이름 이어받기)
 * - 3단계: 화자마다 역할 · 이름색 · 얼굴(자료 역할의 대사는 "받은 자료" 카드)
 * - 4단계: 줄마다 장 시작 · 위와 합치기 · 고치기 · 지우기(되살리기) — 고침은 원래 줄 번호(key)에 붙어서 앞 단계로 돌아가도 남아요
 */

import { LOG_LIMITS } from "@/lib/config/limits";
import { LOG_CHAT_COLOR, LOG_PALETTE, type LogLine, type LogRole, type LogSpeaker } from "@/lib/data/log";
import { cueText, isDotLine, isGrayish, type GroupPick, type RawMsg } from "./raw";

export type Tidy = {
  /** 시스템 줄은 상태 칩으로 */
  stat: boolean;
  /** 굴림 줄은 주사위 카드로(오류 난 굴림은 늘 뺌) */
  dice: boolean;
  /** KP 역할이 본문에 쓴 대사는 나레이션으로 */
  kp: boolean;
  /** 잡담(플레이어) 역할이 쓴 줄은 잡담으로 */
  pl: boolean;
  /** "." 한 글자 줄 지우기 */
  dot: boolean;
  /** 연속 발화는 앞 줄의 이름 · 시각을 이어받기(Roll20) */
  follow: boolean;
};
export const TIDY_0: Tidy = { stat: true, dice: true, kp: true, pl: true, dot: true, follow: true };

/** 4단계에서 고친 것(원래 줄 번호 key에 붙어요) */
export type LineEdits = {
  del: Record<number, true>;
  /** 이 줄을 위 줄에 합침 */
  merge: Record<number, true>;
  text: Record<number, string>;
  /** 여기서 장 시작(제목) */
  chap: Record<number, string>;
};
export const EDITS_0: LineEdits = { del: {}, merge: {}, text: {}, chap: {} };

/** 2 · 3단계를 입힌 줄 — 4단계가 그리는 것 */
export type DraftLine = Omit<LogLine, "ord" | "chapter"> & { key: number };

export type BuildResult = { lines: DraftLine[]; main: number; chat: number; drop: number; counts: { stat: number; dice: number; kp: number; pl: number; dot: number; err: number } };

/** 2 · 3단계 입히기 */
export function buildLines(msgs: RawMsg[], groups: Record<string, GroupPick>, tidy: Tidy, roles: Record<string, LogRole>): BuildResult {
  const counts = { stat: 0, dice: 0, kp: 0, pl: 0, dot: 0, err: 0 };
  const lines: DraftLine[] = [];
  let drop = 0;
  for (const m of msgs) {
    const pick = groups[m.group] ?? "main";
    if (pick === "drop") {
      drop++;
      continue;
    }
    if (m.err) {
      counts.err++;
      drop++;
      continue;
    }
    if (m.kind !== "dice" && m.kind !== "stat" && m.kind !== "sep" && isDotLine(m.text)) {
      counts.dot++;
      if (tidy.dot) {
        drop++;
        continue;
      }
    }
    const who = !tidy.follow && m.follow ? "" : m.who;
    const role = who ? roles[who] : undefined;
    let tab: DraftLine["tab"] = pick;
    if (role === "pl" && who) {
      counts.pl++;
      if (tidy.pl) tab = "chat";
    }
    let line: DraftLine = { key: m.key, at: m.at, tab, who, kind: m.kind, text: m.text };
    if (m.kind === "stat" && m.stat) {
      counts.stat++;
      line = tidy.stat ? { ...line, stat: m.stat, text: "" } : { ...line, kind: "narr", who: "", text: m.text };
    } else if (m.kind === "dice" && m.dice) {
      counts.dice++;
      line = tidy.dice ? { ...line, dice: m.dice } : { ...line, kind: "say", text: m.raw ?? m.text };
    } else if (m.kind === "dice") {
      line = { ...line, kind: "say" };
    } else if (m.kind === "narr" && m.system) {
      line = { ...line, who: "" };
    } else if (m.kind === "narr") {
      const cue = cueText(m.text);
      if (cue && m.text.length <= 30) line = { ...line, kind: "sep", text: cue };
    }
    if (line.kind === "say" && role === "kp" && tab === "main") {
      counts.kp++;
      if (tidy.kp) line = { ...line, kind: "narr" };
    }
    if (line.kind === "say" && role === "doc") line = { ...line, kind: "doc" };
    // 로그 편집에서 "자료"를 다른 역할로 바꾸면 다시 대사로
    else if (line.kind === "doc" && role !== "doc" && who) line = { ...line, kind: "say" };
    lines.push(line);
  }
  return { lines, main: lines.filter((l) => l.tab === "main").length, chat: lines.filter((l) => l.tab === "chat").length, drop, counts };
}

/* ── 3단계: 화자 ─────────────────────────────────────────── */

export type SpeakerDraft = LogSpeaker & {
  /** 로그에 나온 줄 수 */
  n: number;
  /** 로그에 적힌 이름색 */
  orig: string | null;
  /** 파일 안의 얼굴 그림(data: — 올리기 전) */
  localFace: string | null;
  /** 이 파일(또는 따로 고른 HTML 파일)에서 이 이름이 쓴 얼굴 그림(data:) — 기억해 둔 얼굴 대신 쓸 수 있게 늘 들고 있어요 */
  fileFace: string | null;
  /**
   * 다음 로그에도 기억 — **체크 = 지금 기억돼 있음**(확정 2026-12-15). 처음 보는 캐릭터는 꺼짐 · 이미 기억해 둔 캐릭터만 켜짐.
   * 켜진 것을 끄면 그 자리에서 기억한 값을 안 쓰고(plain), [끝내기]에서 게시판의 기억을 지워요.
   */
  remember: boolean;
  /** 이 게시판에 기억해 둔 캐릭터인가 */
  known: boolean;
  /** 기억해 둔 값으로 시작했을 때만 — 기억을 끄면 돌아갈 값(파일 · 짐작) */
  plain: Pick<LogSpeaker, "role" | "color" | "face"> & { localFace: string | null } | null;
};

/** 이름마다 파일 안에서 처음 쓴 얼굴 그림(data:) */
export function facesByName(msgs: RawMsg[], faces: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of msgs) if (m.who && m.face && faces[m.face] && !out[m.who]) out[m.who] = faces[m.face]!;
  return out;
}

/** 이름으로 역할 짐작 — KP · GM은 KP, 잡담 탭에만 나오면 잡담 */
export function guessRole(name: string, onlyChat: boolean): LogRole {
  const n = name.trim();
  if (/^kpc\b|\bkpc$/i.test(n)) return "kpc";
  if (/^(kp|gm|키퍼|게임\s?마스터)\b|\((kp|gm)\)$|^(kp|gm)$/i.test(n)) return "kp";
  if (onlyChat) return "pl";
  return "pc";
}

/**
 * 화자 처음 값 — 저장된 로그의 화자(로그 편집) → 기억해 둔 화자(같은 이름) → 짐작.
 * 이름색은 로그 색이 회색이거나 다른 캐릭터와 겹치면 고르기 여덟 색에서 차례로(시안 9-5 안내).
 */
export function speakerDrafts(msgs: RawMsg[], faces: Record<string, string>, known: LogSpeaker[], groups: Record<string, GroupPick>, saved: LogSpeaker[] = []): { list: SpeakerDraft[]; recolored: string[] } {
  const by = new Map<string, { n: number; main: number; color: string | null; face: string | null }>();
  for (const m of msgs) {
    if (!m.who || (groups[m.group] ?? "main") === "drop") continue;
    const x = by.get(m.who) ?? { n: 0, main: 0, color: null, face: null };
    x.n++;
    if ((groups[m.group] ?? "main") === "main") x.main++;
    x.color ??= m.color;
    x.face ??= m.face && faces[m.face] ? m.face : null;
    by.set(m.who, x);
  }
  const used = new Set<string>();
  const recolored: string[] = [];
  let pal = 0;
  const nextColor = () => {
    for (let i = 0; i < LOG_PALETTE.length; i++) {
      const c = LOG_PALETTE[(pal + i) % LOG_PALETTE.length]!;
      if (!used.has(c)) {
        pal = (pal + i + 1) % LOG_PALETTE.length;
        return c;
      }
    }
    return LOG_PALETTE[pal++ % LOG_PALETTE.length]!;
  };
  const list = [...by.entries()]
    .sort((a, b) => b[1].n - a[1].n)
    .slice(0, LOG_LIMITS.speakers)
    .map(([name, x]): SpeakerDraft => {
      const sv = saved.find((s) => s.name === name);
      const mem = known.find((s) => s.name === name);
      const k = sv ?? mem;
      const role = k?.role ?? guessRole(name, x.main === 0);
      let color = k?.color ?? x.color ?? null;
      if (!k) {
        if (role === "pl") color = LOG_CHAT_COLOR;
        else if (!color || isGrayish(color) || used.has(color)) {
          color = nextColor();
          recolored.push(name);
        }
      }
      used.add(color!);
      const local = x.face ? faces[x.face]! : null;
      return { name, role, color: color!, face: k?.face ?? null, n: x.n, orig: x.color, localFace: k?.face ? null : local, fileFace: local, remember: !!mem, known: !!mem, plain: null };
    });
  // 기억해 둔 값으로 시작한 캐릭터 — 기억을 끄면 돌아갈 값. 다른 캐릭터의 색이 안 바뀌게 모두 정한 뒤에 남은 색으로
  for (const sp of list) {
    if (!sp.known || saved.some((s) => s.name === sp.name)) continue;
    const role = guessRole(sp.name, by.get(sp.name)!.main === 0);
    const color = role === "pl" ? LOG_CHAT_COLOR : sp.orig && !isGrayish(sp.orig) && !used.has(sp.orig) ? sp.orig : nextColor();
    used.add(color);
    sp.plain = { role, color, face: null, localFace: sp.fileFace };
  }
  return { list, recolored };
}

/* ── 4단계 ──────────────────────────────────────────────── */

/** 4단계에서 보이는 줄(합친 줄은 위 줄에 붙어 사라짐) */
export type EditRow = DraftLine & { merged: number[]; del: boolean; chapter: string | null; edited: boolean };

export function editRows(lines: DraftLine[], e: LineEdits): EditRow[] {
  const rows: EditRow[] = [];
  for (const l of lines) {
    const text = e.text[l.key] ?? l.text;
    const prev = rows[rows.length - 1];
    if (e.merge[l.key] && prev && !e.del[l.key] && !prev.del) {
      prev.text = [prev.text, text].filter(Boolean).join("\n");
      prev.merged.push(l.key);
      continue;
    }
    rows.push({ ...l, text, merged: [], del: !!e.del[l.key], chapter: e.chap[l.key] ?? null, edited: e.text[l.key] !== undefined });
  }
  return rows;
}

/** 보낼 줄 — 지운 줄은 빼고 · 지운 줄에 붙은 장 제목은 다음 줄로 옮겨요 */
export function finalLines(rows: EditRow[]): LogLine[] {
  const out: LogLine[] = [];
  let carry: string | null = null;
  for (const r of rows) {
    if (r.del) {
      carry = r.chapter ?? carry;
      continue;
    }
    const chapter = r.chapter ?? carry;
    carry = null;
    out.push({ ...toLine(r), ord: out.length, ...(chapter !== null ? { chapter: chapter.slice(0, LOG_LIMITS.chapter) } : {}) });
  }
  return out;
}

/** 줄의 칸만(4단계 표시 칸은 빼고) */
function toLine(r: DraftLine): Omit<LogLine, "ord" | "chapter"> {
  return { at: r.at, tab: r.tab, who: r.who, kind: r.kind, text: r.text, ...(r.dice ? { dice: r.dice } : {}), ...(r.stat ? { stat: r.stat } : {}) };
}

/** 큰 로그는 나눠 보내요(D8 7-5) */
export function chunks<T>(list: T[], size: number = LOG_LIMITS.part): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** 이미 있는 로그(로그 편집) → 4단계의 줄 · 장 제목 */
export function fromSaved(lines: LogLine[]): { draft: DraftLine[]; chap: Record<number, string> } {
  const chap: Record<number, string> = {};
  const draft = lines.map((l, i): DraftLine => {
    if (l.chapter !== undefined) chap[i] = l.chapter;
    return { ...toLine({ ...l, key: i }), key: i };
  });
  return { draft, chap };
}
