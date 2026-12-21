import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { BOARDS, PEOPLE } from "@/lib/data/fake/seed";
import { SEED_SESSION } from "@/lib/data/fake/seedSessions";
import { _resetAllForTests, clearPasses, getDb, setSession } from "@/lib/data/fake/store";
import { LOG_LIMITS } from "@/lib/config/limits";
import { checkLine, checkSpeaker, checkType, checkView, gapsOf, gradeOf, LOG_TYPE_0, LOG_VIEW_0, playDays, readLine, readType, readView } from "@/lib/data/log";
import { logTypeVars, mobileSize } from "@/lib/log/type";
import { readSession } from "@/lib/data/trpg";
import type { Result } from "@/lib/data/types";
import { buildLines, chunks, EDITS_0, editRows, facesByName, finalLines, guessRole, speakerDrafts, TIDY_0 } from "@/lib/log/build";
import { cueText, groupsOf, isGrayish, mergeFiles, normalizeColor, parsePaste, parseRollText, parseStatText, splitInlineRoll, type RawMsg } from "@/lib/log/raw";
import { gradeColors } from "@/lib/log/colors";

/**
 * F14 — TRPG 백업 로그: 줄 모양(D3 5-4 · D5 15장 C) · 파일에서 읽은 글 다루기(순수한 함수) · 2 ~ 4단계 입히기 ·
 * 가짜 문(로그 보기 = 세션을 읽는 사람 · 기억해 둔 화자 = 그 게시판에 쓰는 사람 · 가져오기 = 쓴 사람만 — D7 E14 · G8 · G9) ·
 * 나눠 보내기(D8 7-5) · 얼굴 그림은 "이 글의 것 · 내가 올린 것 · 기억해 둔 얼굴"만(X1-15).
 */

type Who = "guest" | keyof typeof PEOPLE;
function as(who: Who) {
  setSession({ id: who === "guest" ? null : PEOPLE[who], keepLogin: false });
  clearPasses();
}
const ok = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(`실패: ${JSON.stringify(r)}`);
  return r.data;
};
const OPEN = SEED_SESSION.open; // 밤송이 · 전체 공개 · 로그 있음
const FOG = SEED_SESSION.extras[0]; // 밤송이 · 전체 공개 · 로그 · 얼굴 그림
const STATION = SEED_SESSION.extras[1]; // 은행잎 · 로그 있음(Roll20)
const NOLOG = SEED_SESSION.extras[2]; // 밤송이 · 로그 없음
const S = BOARDS.session;

function pngBytes(w: number, h: number): Uint8Array {
  const b = new Uint8Array(64);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
}
async function uploadPng() {
  const bytes = pngBytes(200, 200);
  const t = ok(await door.upload_begin({ name: "얼굴.png", type: "image/png", bytes: bytes.length }));
  ok(await door.put_file(t.put_url, new Blob([bytes as BlobPart], { type: "image/png" })));
  return ok(await door.upload_finish(t.upload_id));
}

const line = (over: Record<string, unknown> = {}) => ({ at: "2026-11-20T12:00:00.000Z", tab: "main", who: "하람", kind: "say", text: "안녕", ...over });

/** 가져오기 한 번(시작 → 나눠 보내기 → 끝내기) */
async function importLog(postId: string, lines: unknown[], fin: Record<string, unknown> = {}) {
  const b = await door.log_import_begin(postId, { total: lines.length });
  if (!b.ok) return b;
  for (const part of chunks(lines)) {
    const r = await door.log_import_part(b.data.token, part);
    if (!r.ok) return r;
  }
  return door.log_import_finish(b.data.token, { speakers: [{ name: "하람", role: "pc", color: "#4f7aa6", face: null }], remember: [], view: LOG_VIEW_0, from: "paste", ...fin });
}

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

describe("줄 모양 (D3 5-4 · D5 15장 C)", () => {
  it("엄하게 보기: 종류 · 탭 · 글자 수 · 주사위 칸 · 상태 칸 · 장 제목", () => {
    expect(checkLine(line()).ok).toBe(true);
    expect(checkLine(line({ kind: "roll" })).ok).toBe(false); // 열쇠 이름은 dice
    expect(checkLine(line({ tab: "info" })).ok).toBe(false);
    expect(checkLine(line({ text: "가".repeat(LOG_LIMITS.text + 1) })).ok).toBe(false);
    expect(checkLine(line({ who: "줄\n바꿈" })).ok).toBe(false);
    expect(checkLine(line({ kind: "dice" })).ok).toBe(false); // 주사위 칸이 없음
    expect(checkLine(line({ kind: "dice", dice: { expr: "1D100<=60", value: 21, target: 60, grade: "hard" } })).ok).toBe(true);
    expect(checkLine(line({ kind: "dice", dice: { grade: "great" } })).ok).toBe(false);
    expect(checkLine(line({ dice: { value: 1 } })).ok).toBe(false); // 대사에 주사위 칸
    expect(checkLine(line({ kind: "stat", stat: { name: "SAN", from: 80, to: 79 } })).ok).toBe(true);
    expect(checkLine(line({ chapter: "가".repeat(LOG_LIMITS.chapter + 1) })).ok).toBe(false);
    expect(checkLine(line({ at: "어제" })).ok).toBe(false);
    // 조종 글자 · 방향 바꾸기 글자는 빼요
    const c = checkLine(line({ text: "a‮b\u0007c" }));
    expect(c.ok && c.value.text).toBe("abc");
  });

  it("너그럽게 읽기 · 처음 모습 · 화자 검사(얼굴은 올린 파일만)", () => {
    expect(readLine({ kind: "모름", text: 3 }, 0)).toMatchObject({ kind: "narr", text: "", tab: "main" });
    expect(readView({ mode: "novel", chat: "x" })).toEqual({ ...LOG_VIEW_0, mode: "novel" });
    expect(checkView({ mode: "script", chat: "fold", dice: "neon", dice_color: "signal" }).ok).toBe(true);
    expect(checkView({ mode: "script", chat: "fold", dice: "neon", color: "signal" }).ok).toBe(false);
    expect(checkSpeaker({ name: "하람", role: "pc", color: "#4F7AA6", face: null })).toEqual({ ok: true, value: { name: "하람", role: "pc", color: "#4f7aa6", face: null } });
    expect(checkSpeaker({ name: "하람", role: "boss", color: "#4f7aa6" }).ok).toBe(false);
    expect(checkSpeaker({ name: "하람", role: "pc", color: "red; background:url(x)" }).ok).toBe(false);
    expect(checkSpeaker({ name: "하람", role: "pc", color: "#4f7aa6", face: { img: { album_post: "p-x" }, crop: {} } }).ok).toBe(false);
  });

  it("플레이 시간: 본문 시각으로 · 90분 넘게 비면 다른 덩어리 · 그 덩어리가 시작한 날(홈 시간대)에", () => {
    const L = (at: string, tab: "main" | "chat" = "main") => ({ at, tab });
    // 한국 시각 11-20 21:00 ~ 23:00(120분 · 사이가 60분씩) · 잡담은 안 셈 · 3시간 뒤(다음 날 02:00) 다시 10분
    const days = playDays([L("2026-11-20T12:00:00Z"), L("2026-11-20T13:00:00Z"), L("2026-11-20T14:00:00Z"), L("2026-11-20T16:30:00Z", "chat"), L("2026-11-20T17:00:00Z"), L("2026-11-20T17:10:00Z")]);
    expect(days).toEqual([
      { d: "2026-11-20", min: 120 },
      { d: "2026-11-21", min: 10 },
    ]);
    expect(playDays([{ at: null, tab: "main" }])).toEqual([]);
    expect([...gapsOf([{ at: "2026-11-20T12:00:00Z" }, { at: null }, { at: "2026-11-20T14:00:00Z" }]).entries()]).toEqual([[2, 120]]);
  });
});

describe("파일에서 읽은 글 (순수한 함수)", () => {
  it("코코포리아 굴림 글: 식 · 기능 · 목표치 · 값 · 결과 · 등급 · 보너스 글 빼기 · 오류", () => {
    const r = parseRollText("CC<=60 듣기", "(1D100<=60) 보너스, 패널티 주사위[0] ＞ 21 ＞ 21 ＞ 어려운 성공");
    expect(r).toEqual({ dice: { expr: "1D100<=60", skill: "듣기", target: 60, value: 21, result: "어려운 성공", grade: "hard", dice: [], dmg: null } });
    expect(parseRollText("2D6", "(2D6) ＞ 7[3,4] ＞ 7")).toMatchObject({ dice: { value: 7, dice: [3, 4], grade: "none", skill: "" } });
    expect(parseRollText("cc<=50 회피", "(1D100<=50) ＞ 99 ＞ 대실패")).toMatchObject({ dice: { grade: "fumble", value: 99 } });
    expect(parseRollText("CC<=x", "에러: 알 수 없는 명령")).toEqual({ err: true });
    expect(gradeOf("극단적 성공").grade).toBe("extreme");
    expect(splitInlineRoll("CC<=60 듣기 (1D100<=60) ＞ 21 ＞ 어려운 성공")).toEqual({ cmd: "CC<=60 듣기", result: "(1D100<=60) ＞ 21 ＞ 어려운 성공" });
  });

  it("상태 줄 · 판정 안내 줄 · 색 · 회색", () => {
    expect(parseStatText("[ 하람 ] SAN : 80 → 79")).toEqual({ who: "하람", stat: { name: "SAN", from: 80, to: 79 } });
    expect(parseStatText("그냥 글")).toBeNull();
    expect(cueText("✷ 판정 ✷")).toBe("판정");
    expect(cueText("───✷───")).toBeNull();
    expect(normalizeColor("#888")).toBe("#888888");
    expect(normalizeColor("rgb(79, 122, 166)")).toBe("#4f7aa6");
    expect(normalizeColor("url(javascript:x)")).toBeNull();
    expect(isGrayish("#888888")).toBe(true);
    expect(isGrayish("#4f7aa6")).toBe(false);
  });

  it("붙여넣기: [탭] 이름 : 글 · 이름 없는 줄은 앞 줄에 이어 붙임 · 굴림 · 시각 없음", () => {
    const m = parsePaste("[메인] KP : 장례식은 오늘 오후예요.\n이어지는 줄\n[메인] 하람 : CC<=60 듣기 (1D100<=60) ＞ 21 ＞ 어려운 성공\n[잡담] 솔 : ㅋㅋ");
    expect(m).toHaveLength(3);
    expect(m[0]).toMatchObject({ group: "메인", who: "KP", kind: "say", text: "장례식은 오늘 오후예요.\n이어지는 줄", at: null });
    expect(m[1]).toMatchObject({ kind: "dice", dice: { skill: "듣기", value: 21 } });
    expect(groupsOf(m).map((g) => [g.label, g.pick])).toEqual([
      ["메인", "main"],
      ["잡담", "chat"],
    ]);
  });

  it("여러 파일 합치기: 시각으로 이어 붙이고 겹친 줄은 한 번만 · 시각 없는 줄은 뒤에", () => {
    const mk = (at: string | null, text: string): RawMsg => ({ key: 0, at, group: "[메인]", who: "KP", color: null, face: null, kind: "say", text });
    const a = { msgs: [mk("2026-01-01T10:00:00Z", "하나"), mk("2026-01-01T10:02:00Z", "셋")] };
    const b = { msgs: [mk("2026-01-01T10:01:00Z", "둘"), mk("2026-01-01T10:02:00Z", "셋"), mk(null, "붙여넣기")] };
    const r = mergeFiles([a, b]);
    expect(r.msgs.map((x) => x.text)).toEqual(["하나", "둘", "셋", "붙여넣기"]);
    expect(r.msgs.map((x) => x.key)).toEqual([0, 1, 2, 3]);
    expect(r.dupes).toEqual([0, 1]);
  });
});

describe("2 · 3 · 4단계 입히기", () => {
  const msgs: RawMsg[] = [
    { key: 0, at: "2026-01-01T10:00:00Z", group: "[메인]", who: "KP", color: "#888888", face: null, kind: "say", text: "도착합니다." },
    { key: 1, at: "2026-01-01T10:01:00Z", group: "[메인]", who: "하람", color: "#888888", face: "cc1", kind: "say", text: "안녕" },
    { key: 2, at: "2026-01-01T10:02:00Z", group: "[잡담]", who: "솔", color: "#e0e0e0", face: null, kind: "say", text: "ㅋㅋ" },
    { key: 3, at: "2026-01-01T10:03:00Z", group: "[메인]", who: "하람", color: null, face: null, kind: "dice", text: "CC<=60 듣기", dice: { expr: "1D100<=60", skill: "듣기", target: 60, value: 21, result: "어려운 성공", grade: "hard", dice: [], dmg: null }, raw: "CC<=60 듣기 (1D100<=60) ＞ 21 ＞ 어려운 성공" },
    { key: 4, at: "2026-01-01T10:04:00Z", group: "[메인]", who: "하람", color: null, face: null, kind: "dice", text: "CC<=x", err: true },
    { key: 5, at: "2026-01-01T10:05:00Z", group: "[메인]", who: "하람", color: null, face: null, kind: "stat", text: "[ 하람 ] SAN : 80 → 79", stat: { name: "SAN", from: 80, to: 79 }, system: true },
    { key: 6, at: "2026-01-01T10:06:00Z", group: "[메인]", who: "하람", color: null, face: null, kind: "say", text: "." },
    { key: 7, at: "2026-01-01T13:00:00Z", group: "[정보]", who: "방", color: null, face: null, kind: "say", text: "방 안내" },
    { key: 8, at: "2026-01-01T13:00:00Z", group: "[메인]", who: "KP", color: null, face: null, kind: "say", text: "다음 날입니다." },
  ];
  const picks = Object.fromEntries(groupsOf(msgs).map((g) => [g.label, g.pick]));

  it("탭 처음 고름 · 줄 정리 켬 / 끔 · 역할이 바꾸는 것", () => {
    expect(picks).toEqual({ "[메인]": "main", "[잡담]": "chat", "[정보]": "drop" });
    const roles = { KP: "kp" as const, 하람: "pc" as const, 솔: "pl" as const };
    const r = buildLines(msgs, picks, TIDY_0, roles);
    expect(r.lines.map((l) => [l.key, l.tab, l.kind])).toEqual([
      [0, "main", "narr"], // KP의 본문 대사 → 나레이션
      [1, "main", "say"],
      [2, "chat", "say"],
      [3, "main", "dice"],
      [5, "main", "stat"],
      [8, "main", "narr"],
    ]);
    expect(r.drop).toBe(3); // 오류 굴림 · "." 줄 · [정보] 탭
    const off = buildLines(msgs, picks, { ...TIDY_0, kp: false, dice: false, stat: false, dot: false }, roles);
    expect(off.lines.find((l) => l.key === 0)!.kind).toBe("say");
    expect(off.lines.find((l) => l.key === 3)).toMatchObject({ kind: "say", text: "CC<=60 듣기 (1D100<=60) ＞ 21 ＞ 어려운 성공" });
    expect(off.lines.find((l) => l.key === 5)).toMatchObject({ kind: "narr", who: "" });
    expect(off.lines.some((l) => l.key === 6)).toBe(true);
    // 잡담 역할의 본문 줄은 잡담으로 · 자료 역할의 대사는 받은 자료
    const asChat = buildLines(msgs, picks, TIDY_0, { ...roles, 하람: "pl" });
    expect(asChat.lines.find((l) => l.key === 1)!.tab).toBe("chat");
    expect(buildLines(msgs, picks, TIDY_0, { ...roles, 하람: "doc" }).lines.find((l) => l.key === 1)!.kind).toBe("doc");
    // 로그 편집: 이미 "받은 자료"인 줄도 역할을 바꾸면 다시 대사로
    const saved: RawMsg[] = [{ key: 0, at: null, group: "[본문]", who: "편지", color: null, face: null, kind: "doc", text: "열지 마세요" }];
    const sp = groupsOf(saved).reduce((o, g) => ({ ...o, [g.label]: g.pick }), {});
    expect(buildLines(saved, sp, TIDY_0, { 편지: "doc" }).lines[0]!.kind).toBe("doc");
    expect(buildLines(saved, sp, TIDY_0, { 편지: "npc" }).lines[0]!.kind).toBe("say");
  });

  it("화자 처음 값: 짐작 · 회색 이름색은 새로 · 기억해 둔 화자 그대로 · 파일 안의 얼굴", () => {
    expect(guessRole("KP", false)).toBe("kp");
    expect(guessRole("ㄱㅈ (GM)", false)).toBe("kp");
    expect(guessRole("KPC 하루", false)).toBe("kpc");
    expect(guessRole("솔", true)).toBe("pl");
    const d = speakerDrafts(msgs, { cc1: "data:image/png;base64,AAAA" }, [{ name: "KP", role: "kp", color: "#123456", face: null }], picks);
    const by = Object.fromEntries(d.list.map((x) => [x.name, x]));
    expect(by.KP).toMatchObject({ role: "kp", color: "#123456" });
    expect(by["하람"]!.role).toBe("pc");
    expect(by["하람"]!.color).not.toBe("#888888");
    expect(by["하람"]!.localFace).toBe("data:image/png;base64,AAAA");
    expect(by["솔"]).toMatchObject({ role: "pl", color: "#888888" });
    expect(d.recolored).toContain("하람");
    expect(by["방"]).toBeUndefined(); // 뺀 탭에만 나오는 사람
  });

  it("기억(2026-12-15): 체크 = 기억돼 있음 — 처음 보는 화자는 꺼짐 · 기억해 둔 화자만 켜짐 · 끄면 돌아갈 파일 값(얼굴 · 역할 · 안 겹치는 색)", () => {
    const png = "data:image/png;base64,AAAA";
    const face = { img: { file: "f-old" }, crop: { zoom: 100, x: 50, y: 50 } };
    const known = [{ name: "하람", role: "npc" as const, color: "#123456", face }];
    const d = speakerDrafts(msgs, { cc1: png }, known, picks);
    const by = Object.fromEntries(d.list.map((x) => [x.name, x]));
    expect(by.KP).toMatchObject({ remember: false, known: false, plain: null });
    expect(by["하람"]).toMatchObject({ remember: true, known: true, role: "npc", color: "#123456", face, localFace: null, fileFace: png });
    expect(by["하람"]!.plain).toMatchObject({ role: "pc", face: null, localFace: png });
    expect(d.list.filter((x) => x.name !== "하람").map((x) => x.color)).not.toContain(by["하람"]!.plain!.color);
    // 로그 편집: 저장된 값이 먼저 · 기억을 꺼도 저장된 값 그대로(돌아갈 값 없음)
    const fix = speakerDrafts(msgs, {}, known, picks, [{ name: "하람", role: "kpc", color: "#654321", face: null }]);
    expect(fix.list.find((x) => x.name === "하람")).toMatchObject({ role: "kpc", color: "#654321", remember: true, known: true, plain: null });
    expect(facesByName(msgs, { cc1: png })).toEqual({ 하람: png });
  });

  it("4단계: 합치기 · 지우기(지운 줄의 장 제목은 다음 줄로) · 고치기 · 차례 다시", () => {
    const b = buildLines(msgs, picks, TIDY_0, { KP: "kp", 하람: "pc", 솔: "pl" });
    const rows = editRows(b.lines, { ...EDITS_0, merge: { 2: true }, del: { 0: true }, chap: { 0: "도입" }, text: { 8: "고친 줄" } });
    expect(rows.find((r) => r.key === 1)!.merged).toEqual([2]);
    const out = finalLines(rows);
    expect(out[0]).toMatchObject({ ord: 0, who: "하람", chapter: "도입", text: "안녕\nㅋㅋ" });
    expect(out.at(-1)).toMatchObject({ text: "고친 줄", ord: out.length - 1 });
    expect(out.some((l) => l.text === "도착합니다.")).toBe(false);
    expect(chunks([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it("판정 색: 테마 색은 포인트에서 색상만 돌려요 · 구분 색은 밝은 / 어두운 바탕 따로", () => {
    const t = gradeColors("theme", "#c4553f", "#ebe6dd");
    expect(new Set(Object.values(t)).size).toBe(4);
    expect(Object.values(t).every((c) => /^#[0-9a-f]{6}$/.test(c))).toBe(true);
    expect(gradeColors("signal", "#000000", "#ffffff").ex).toBe("#b07a10");
    expect(gradeColors("signal", "#000000", "#111111").ex).toBe("#f0c35a");
  });
});

describe("로그 보기 문 (D7 G8 · 9장 1번)", () => {
  it("처음 모습: 로그가 있는 세션 · 장 · 주사위 · 상태 · 잡담 · 나오는 화자만 · 처음 모습 · 어디서", async () => {
    const d = ok(await door.get_log(OPEN));
    expect(d.lines.length).toBeGreaterThan(20);
    expect(d.lines.map((l) => l.ord)).toEqual(d.lines.map((_, i) => i));
    expect(d.lines.some((l) => l.chapter === "도입")).toBe(true);
    expect(d.lines.some((l) => l.kind === "dice" && l.dice?.grade === "crit")).toBe(true);
    expect(d.lines.some((l) => l.kind === "stat")).toBe(true);
    expect(d.lines.some((l) => l.tab === "chat")).toBe(true);
    const names = new Set(d.lines.map((l) => l.who).filter(Boolean));
    expect(d.speakers.every((s) => names.has(s.name))).toBe(true);
    expect(d.view).toEqual(LOG_VIEW_0);
    expect(d.from).toBe("ccfolia");
    expect(ok(await door.get_log(STATION)).from).toBe("roll20");
    expect(ok(await door.get_log(NOLOG)).lines).toEqual([]);
    // 얼굴 그림(무늬)은 그 세션을 읽는 손님도 받아요
    const fog = ok(await door.get_log(FOG));
    const face = fog.speakers.find((s) => s.face)!.face!;
    expect((await door.file_url(face.img)).ok).toBe(true);
  });

  it("못 읽는 세션: 손님 · 다른 멤버에게 멤버 공개 · 비공개 세션의 줄 · 화자 0 · 표식 낱말 0 / 쓴 사람 · 주인은 됨", async () => {
    for (const who of ["guest", "member2", "co", "world", "pending"] as const) {
      as(who);
      const priv = await door.get_log("p-세션-private");
      expect(priv.ok).toBe(false);
      expect(JSON.stringify(priv)).not.toContain("CANARY");
    }
    for (const who of ["guest", "world", "pending"] as const) {
      as(who);
      const mem = await door.get_log("p-세션-member");
      expect(mem.ok).toBe(false);
      expect(JSON.stringify(mem)).not.toContain("CANARY");
    }
    as("member2");
    expect(ok(await door.get_log("p-세션-member")).lines.length).toBeGreaterThan(0);
    as("member1");
    expect(JSON.stringify(ok(await door.get_log("p-세션-private")))).toContain("CANARY-log");
    as("owner");
    expect(ok(await door.get_log("p-세션-private")).lines.length).toBeGreaterThan(0);
    // 없는 · 세션이 아닌 · 지운 글은 똑같이 "없음"
    for (const id of ["없는-글", "p-일기-all", "p-세션-trashed"]) expect(await door.get_log(id)).toEqual({ ok: false, error: "notfound" });
  });

  it("비밀번호 세션은 풀어야 · 기억해 둔 화자는 그 게시판에 쓸 수 있는 사람만(D7 G9)", async () => {
    as("member2");
    expect(await door.get_log("p-세션-pw")).toMatchObject({ ok: false, error: "locked" });
    for (const who of ["guest", "world", "pending"] as const) {
      as(who);
      expect((await door.log_speakers_known(S)).ok).toBe(false);
    }
    as("member2");
    expect(ok(await door.log_speakers_known(S)).map((s) => s.name).sort()).toEqual(["KP", "하람"]);
    expect((await door.log_speakers_known(BOARDS.diary)).ok).toBe(false); // 세션 게시판이 아님
  });
});

describe("가져오기 · 로그 고치기 문 (D7 E14 · D8 7-5)", () => {
  it("쓴 사람만: 손님 · 승인 대기 · 다른 멤버 · 공동 작성자 · 주인 모두 거절", async () => {
    for (const who of ["guest", "pending", "world", "member2", "co", "owner"] as const) {
      as(who);
      const r = await door.log_import_begin(NOLOG, { total: 1 });
      expect(r.ok).toBe(false);
    }
    as("member1");
    expect((await door.log_import_begin(NOLOG, { total: 1 })).ok).toBe(true);
    // 다른 사람은 남의 가져오기 표에 끼어들 수 없어요
    const t = ok(await door.log_import_begin(NOLOG, { total: 1 }));
    as("member2");
    expect(await door.log_import_part(t.token, [line()])).toEqual({ ok: false, error: "notfound" });
    expect((await door.log_import_finish(t.token, {})).ok).toBe(false);
  });

  it("가져오면 줄이 통째로 바뀌고 · 로그 있음 · 처음 모습 · 어디서 · (고르면) 날짜별 시간", async () => {
    as("member1");
    const lines = Array.from({ length: LOG_LIMITS.part + 7 }, (_, i) => line({ text: `줄 ${i}`, ...(i === 0 ? { chapter: "도입" } : {}) }));
    const r = ok(await importLog(NOLOG, lines, { view: { mode: "novel", chat: "show", dice: "hud", dice_color: "signal" }, dates: [{ d: "2026-11-20", min: 95 }] }));
    expect(r.count).toBe(lines.length);
    const s = readSession(getDb().posts.find((p) => p.id === NOLOG)!.data);
    expect(s.has_log).toBe(true);
    expect(s.dates).toEqual([{ d: "2026-11-20", min: 95 }]);
    expect(s.log_from).toBe("paste");
    const d = ok(await door.get_log(NOLOG));
    expect(d.lines).toHaveLength(lines.length);
    expect(d.lines[0]).toMatchObject({ ord: 0, chapter: "도입", text: "줄 0" });
    expect(d.view).toEqual({ ...LOG_VIEW_0, mode: "novel", chat: "show", dice: "hud", dice_color: "signal" });
    // 세션 편집 창은 로그 값을 못 바꿔요(F13 문이 그대로 둠)
    ok(await door.session_update(NOLOG, { title: "고친 이름" }));
    expect(readSession(getDb().posts.find((p) => p.id === NOLOG)!.data)).toMatchObject({ has_log: true, log_from: "paste" });
    // 다시 가져오면 옛 줄은 없어요
    ok(await importLog(NOLOG, [line({ text: "새 로그" })]));
    expect(ok(await door.get_log(NOLOG)).lines.map((l) => l.text)).toEqual(["새 로그"]);
  });

  it("끝내기 전에는 아무것도 안 바뀜 · 줄 수가 다르면 · 틀린 줄 · 너무 많은 줄 · 틀린 날짜 · 같은 화자 둘 거절", async () => {
    as("member1");
    const before = ok(await door.get_log(OPEN)).lines.length;
    const t = ok(await door.log_import_begin(OPEN, { total: 2 }));
    ok(await door.log_import_part(t.token, [line()]));
    expect(ok(await door.get_log(OPEN)).lines.length).toBe(before);
    expect(await door.log_import_finish(t.token, {})).toMatchObject({ ok: false, error: "invalid" });
    expect(await door.log_import_part(t.token, [line({ kind: "x" })])).toMatchObject({ ok: false, error: "invalid" });
    expect(await door.log_import_part(t.token, [line(), line()])).toMatchObject({ ok: false, error: "invalid" }); // 알린 수보다 많음
    expect(await door.log_import_begin(OPEN, { total: LOG_LIMITS.lines + 1 })).toMatchObject({ ok: false, error: "invalid" });
    expect(await importLog(OPEN, [line()], { dates: [{ d: "2026-02-30", min: 10 }] })).toMatchObject({ ok: false, error: "invalid" });
    expect(await importLog(OPEN, [line()], { speakers: [{ name: "하람", role: "pc", color: "#111111", face: null }, { name: "하람", role: "npc", color: "#111111", face: null }] })).toMatchObject({ ok: false, error: "invalid" });
    expect(await importLog(OPEN, [line()], { remember: ["없는 사람"] })).toMatchObject({ ok: false, error: "invalid" });
    expect(ok(await door.get_log(OPEN)).lines.length).toBe(before);
  });

  it("얼굴: 내가 올린 그림은 세션에 붙고 읽는 사람이 받음 · 남의 그림 · 다른 세션의 그림은 거절(X1-15)", async () => {
    as("member2");
    const others = await uploadPng();
    as("member1");
    const mine = await uploadPng();
    expect(await importLog(NOLOG, [line()], { speakers: [{ name: "하람", role: "pc", color: "#4f7aa6", face: { img: others.ref, crop: { zoom: 100, x: 50, y: 50 } } }] })).toMatchObject({ ok: false, error: "invalid", fields: ["face"] });
    expect(await importLog(NOLOG, [line()], { speakers: [{ name: "하람", role: "pc", color: "#4f7aa6", face: { img: { file: "f-face-1" }, crop: { zoom: 100, x: 50, y: 50 } } }] })).toMatchObject({ ok: false, error: "invalid" });
    ok(await importLog(NOLOG, [line()], { speakers: [{ name: "하람", role: "pc", color: "#4f7aa6", face: { img: mine.ref, crop: { zoom: 100, x: 50, y: 50 } } }] }));
    as("guest");
    const d = ok(await door.get_log(NOLOG));
    expect((await door.file_url(d.speakers[0]!.face!.img)).ok).toBe(true);
  });

  it("다음 로그에도 기억: 게시판에 한 벌(얼굴은 따로 베낌) · 다음 가져오기에서 그 얼굴을 쓰면 새 세션 쪽으로 베낌 · 쓰는 사람만 그 얼굴을 읽음", async () => {
    as("member1");
    const mine = await uploadPng();
    const sp = { name: "새얼굴", role: "npc", color: "#7d6aa0", face: { img: mine.ref, crop: { zoom: 120, x: 40, y: 30 } } };
    ok(await importLog(NOLOG, [line({ who: "새얼굴" })], { speakers: [sp], remember: ["새얼굴"] }));
    const known = ok(await door.log_speakers_known(S)).find((s) => s.name === "새얼굴")!;
    expect(known).toMatchObject({ role: "npc", color: "#7d6aa0" });
    expect(known.face!.img).not.toEqual(mine.ref); // 따로 베낀 얼굴
    expect(getDb().files.find((f) => "file" in known.face!.img && f.id === known.face!.img.file)!.state).toBe("face");
    // 손님은 기억해 둔 얼굴을 못 읽고(게시판에 못 씀) · 다른 멤버(쓸 수 있음)는 읽어요
    as("guest");
    expect((await door.file_url(known.face!.img)).ok).toBe(false);
    as("member2");
    expect((await door.file_url(known.face!.img)).ok).toBe(true);
    // 다른 멤버가 자기 세션에 기억해 둔 얼굴을 쓰면 그 세션 쪽으로 베껴요
    ok(await importLog(STATION, [line({ who: "새얼굴" })], { speakers: [{ ...sp, face: known.face }] }));
    const used = ok(await door.get_log(STATION)).speakers.find((s) => s.name === "새얼굴")!;
    expect(used.face!.img).not.toEqual(known.face!.img);
    expect(getDb().files.find((f) => "file" in used.face!.img && f.id === used.face!.img.file)).toMatchObject({ state: "post", post_id: STATION });
  });

  it("기억 끄기(2026-12-15): 끄고 끝내면 게시판의 기억과 그 얼굴 파일이 지워짐 · 지난 로그의 얼굴은 그대로 · 켠 이름과 같이 보내면 거절", async () => {
    as("member1");
    const mine = await uploadPng();
    const sp = { name: "새얼굴", role: "npc", color: "#7d6aa0", face: { img: mine.ref, crop: { zoom: 100, x: 50, y: 50 } } };
    ok(await importLog(NOLOG, [line({ who: "새얼굴" })], { speakers: [sp], remember: ["새얼굴"] }));
    const kept = ok(await door.log_speakers_known(S)).find((s) => s.name === "새얼굴")!.face!.img as { file: string };
    expect(await importLog(NOLOG, [line({ who: "새얼굴" })], { speakers: [sp], remember: ["새얼굴"], forget: ["새얼굴"] })).toMatchObject({ ok: false, error: "invalid", fields: ["forget"] });
    // 안 켜고 끝내기만 하면(끈 것이 아님) 기억은 그대로
    ok(await importLog(NOLOG, [line({ who: "새얼굴" })], { speakers: [{ ...sp, face: null }] }));
    expect(ok(await door.log_speakers_known(S)).some((s) => s.name === "새얼굴")).toBe(true);
    as("member2");
    ok(await importLog(STATION, [line({ who: "새얼굴" })], { speakers: [{ ...sp, face: { ...sp.face, img: kept } }], forget: ["새얼굴", "없는 이름"] }));
    expect(ok(await door.log_speakers_known(S)).map((s) => s.name)).toEqual(["KP", "하람"]);
    expect(getDb().files.some((f) => f.id === kept.file)).toBe(false);
    const past = ok(await door.get_log(STATION)).speakers.find((s) => s.name === "새얼굴")!; // 같은 끝내기에서 쓴 얼굴은 세션 쪽에 베껴 둠
    expect((await door.file_url(past.face!.img)).ok).toBe(true);
  });

  it("세션을 영구 삭제하면 로그 줄 · 그 세션의 화자도 지워요", async () => {
    as("member1");
    ok(await door.post_trash([OPEN]));
    expect(await door.get_log(OPEN)).toEqual({ ok: false, error: "notfound" });
    as("owner");
    ok(await door.trash_purge([OPEN]));
    expect(getDb().log_lines.some((l) => l.post_id === OPEN)).toBe(false);
    expect(getDb().log_speakers.some((s) => s.post_id === OPEN)).toBe(false);
    expect(getDb().log_speakers.some((s) => s.post_id === null)).toBe(true); // 기억해 둔 화자는 남아요
  });
});

describe("글 모양 · 기억한 글 모양 (고침 2026-12-04 — 쓴 사람이 정함 · 기억은 본인만)", () => {
  it("글 모양 칸: 정해진 값만 · 빠지면 기본 · 틀리면 거절(문) / 너그럽게 읽기는 기본으로 · CSS 변수는 숫자 · 글꼴 열쇠만", () => {
    expect(readView({ ...LOG_VIEW_0 })).toEqual(LOG_VIEW_0);
    expect(readType({ font: "serif", size: 18, lh: 2.05, gap: 3.4, side: 0, align: "center" })).toEqual({ font: "serif", size: 18, lh: 2.05, gap: 3.4, same: null, side: 0, align: "center" });
    expect(readType({ font: "comic; color:red", size: 13, lh: "2", gap: 9, side: -1, align: "justify; x" })).toEqual(LOG_TYPE_0);
    // 다른 종류 줄 사이 = 숫자(요청 2026-12-04) — 0.1 걸음 · 1 ~ 6
    expect(readType({ gap: 3.45 }).gap).toBeNull();
    expect(readType({ gap: 0.5 }).gap).toBeNull();
    // 같은 종류 줄 사이(2026-12-08) — 같은 단위 · 같은 범위 · 옛 자료(칸 없음)는 기본
    expect(readType({ same: 2.8 }).same).toBe(2.8);
    expect(readType({ same: 2.85 }).same).toBeNull();
    expect(readType({ same: 7 }).same).toBeNull();
    expect(readType({ gap: 3 }).same).toBeNull();
    expect(checkType({ same: 0.5 })).toEqual({ ok: false, field: "same" });
    expect(checkView({ ...LOG_VIEW_0, same: 3.1 })).toEqual({ ok: true, value: { ...LOG_VIEW_0, same: 3.1 } });
    expect(checkView({ ...LOG_VIEW_0, size: 18 })).toEqual({ ok: true, value: { ...LOG_VIEW_0, size: 18 } });
    expect(checkView({ mode: "script", chat: "fold", dice: "min", dice_color: "theme" })).toEqual({ ok: true, value: LOG_VIEW_0 });
    expect(checkView({ ...LOG_VIEW_0, size: 19 }).ok).toBe(false);
    expect(checkView({ ...LOG_VIEW_0, font: "url(x)" }).ok).toBe(false);
    expect(checkView({ ...LOG_VIEW_0, gap: 2.5 }).ok).toBe(true);
    expect(checkView({ ...LOG_VIEW_0, gap: 6.5 }).ok).toBe(false);
    expect(checkView({ ...LOG_VIEW_0, align: "start" }).ok).toBe(false);
    expect(checkType({ side: 5 })).toEqual({ ok: false, field: "side" });
    // 기본: 대본형 15px · 소설형 17px · 폰은 조금 작게
    expect(logTypeVars(LOG_VIEW_0)["--lt-size"]).toBe("15px");
    expect(logTypeVars({ ...LOG_VIEW_0, mode: "novel" })["--lt-size"]).toBe("17px");
    expect(logTypeVars({ ...LOG_VIEW_0, mode: "novel" })["--lt-font"]).toBe("var(--font-serif)");
    expect(logTypeVars({ ...LOG_VIEW_0, font: "hand", side: 4 })).toMatchObject({ "--lt-font": "var(--font-hand)", "--lt-w": "600px", "--lt-pad-m": "30px" });
    expect([mobileSize(14), mobileSize(15), mobileSize(17), mobileSize(20)]).toEqual([13, 14, 15, 18]);
    // 다른 종류 줄 사이 · 정렬 기본(대본형 3 · 소설형 3.2 · 양쪽 맞춤 + 마지막 줄 왼쪽)
    expect(logTypeVars(LOG_VIEW_0)).toMatchObject({ "--lt-gap": "3", "--lt-align": "justify", "--lt-align-last": "left" });
    expect(logTypeVars({ ...LOG_VIEW_0, mode: "novel" })["--lt-gap"]).toBe("3.2");
    expect(logTypeVars({ ...LOG_VIEW_0, gap: 4.5, align: "center" })).toMatchObject({ "--lt-gap": "4.5", "--lt-align": "center", "--lt-align-last": "center" });
  });

  it("가져올 때 고른 글 모양이 세션에 남고 · 보는 사람 누구나 그 모습으로 받음(손님 포함)", async () => {
    as("member1");
    const view = { ...LOG_VIEW_0, mode: "novel", font: "sans", size: 18, lh: 2.3, gap: 4.2, side: 3, align: "right" };
    ok(await importLog(NOLOG, [line()], { view }));
    as("guest");
    expect(ok(await door.get_log(NOLOG)).view).toEqual(view);
    as("member1");
    expect((await importLog(NOLOG, [line()], { view: { ...view, lh: 3 } })).ok).toBe(false);
  });

  it("다음 로그에도 이 글 모양: 켜면 내 것만 기억 · 끄면 잊음 · 안 보내면 그대로 · 남(주인 포함)은 못 봄 · 손님 · 승인 대기는 거절", async () => {
    as("member1");
    expect(ok(await door.log_style_mine(S))).toBeNull();
    const view = { ...LOG_VIEW_0, font: "serif", size: 17, lh: null, gap: 3, side: 1, align: "left" };
    ok(await importLog(NOLOG, [line()], { view, remember_style: true }));
    expect(ok(await door.log_style_mine(S))).toEqual({ font: "serif", size: 17, lh: null, gap: 3, same: null, side: 1, align: "left" });
    // 안 보내면 그대로
    ok(await importLog(NOLOG, [line()], { view: LOG_VIEW_0 }));
    expect(ok(await door.log_style_mine(S))?.font).toBe("serif");
    for (const who of ["owner", "co", "member2"] as const) {
      as(who);
      expect(ok(await door.log_style_mine(S))).toBeNull();
    }
    for (const who of ["guest", "pending"] as const) {
      as(who);
      expect((await door.log_style_mine(S)).ok).toBe(false);
    }
    as("member1");
    expect((await importLog(NOLOG, [line()], { remember_style: "yes" })).ok).toBe(false);
    ok(await importLog(NOLOG, [line()], { remember_style: false }));
    expect(ok(await door.log_style_mine(S))).toBeNull();
    expect(getDb().log_styles).toEqual([]);
  });
});
