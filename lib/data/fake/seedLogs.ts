/**
 * TRPG 백업 로그의 처음 모습(F14) — 줄 · 이름 · 장소는 모두 지어낸 것이에요(23 문서 7장 4번 · 실제 로그는 저장소에 넣지 않아요).
 *
 * - 백업 로그가 있는 세션(has_log)마다 한 벌: 장 · 나레이션 · 대사 · 잡담 · 주사위(판정 · 피해 · 주사위 눈) · 상태 변화 · 판정 안내 줄 ·
 *   구분선 · 받은 자료 · 엔딩이 다 나와서 로그 보기의 모양 넷 · 잡담 접기 · 찾기를 눌러 볼 수 있어요. 플레이한 날이 둘 이상이면 날마다 한 덩어리.
 * - 멤버 공개 · 비공개 세션에도 로그를 넣어요(줄 · 화자 이름에 표식 낱말 — 못 읽는 사람이 받으면 시험이 잡아요).
 * - "안개 낀 부두"의 두 캐릭터에는 얼굴 그림(코드로 그린 무늬)이 있어요.
 * - 게시판에 기억해 둔 화자 둘(KP · 하람 — 다음 가져오기의 처음 값).
 */

import type { FileRow, LogLineRow, LogSpeakerRow, PostRow } from "../types";
import type { LogLine, LogRole } from "../log";
import { readSession } from "../trpg";
import { BOARDS, CANARY } from "./seed";
import { SEED_SESSION } from "./seedSessions";

type Cast = { a: string; b: string; kp: string; pl: [string, string]; place: string };

/** 세션마다의 캐릭터 · 장소(지어낸 이름) — 함수로 둬요(seed.ts와 서로 불러서, 읽는 순간에는 CANARY가 아직 없을 수 있어요) */
const casts = (): Record<string, Cast> => ({
  [SEED_SESSION.open]: { a: "하람", b: "백건", kp: "KP", pl: ["별사슴", "도토리묵"], place: "오래된 장례식장" },
  [SEED_SESSION.extras[0]]: { a: "서윤", b: "등대지기", kp: "KP", pl: ["밤송이", "솔방울"], place: "안개 낀 부두" },
  [SEED_SESSION.extras[1]]: { a: "은재", b: "여름", kp: "GM", pl: ["은행잎", "밤송이"], place: "푸른 기차역" },
  [SEED_SESSION.extras[3]]: { a: "초록", b: "하늘", kp: "GM", pl: ["밤송이", "도토리"], place: "눈 오는 기숙사" },
  [SEED_SESSION.extras[4]]: { a: "라온", b: "새벽", kp: "GM", pl: ["은행잎", "솔방울"], place: "재가 내리는 광장" },
  [SEED_SESSION.extras[7]]: { a: "유리", b: "선우", kp: "KP", pl: ["도토리", "은행잎"], place: "여름 별장" },
  "p-세션-member": { a: `멤버화자 ${CANARY}log-sp1`, b: "이안", kp: "KP", pl: ["밤송이", "은행잎"], place: `멤버 세션 장소 ${CANARY}log-m` },
  "p-세션-private": { a: `비공개화자 ${CANARY}log-sp2`, b: "해솔", kp: "KP", pl: ["밤송이", "솔방울"], place: `비공개 세션 장소 ${CANARY}log-p` },
});

type T = Omit<LogLine, "ord" | "at"> & { step?: number };

/** 하루치 대본 — {A} {B} {KP} {P1} {P2} {PLACE} 자리 */
function dayScript(c: Cast, day: number): T[] {
  const s = (who: string, text: string, tab: "main" | "chat" = "main"): T => ({ tab, who, kind: "say", text });
  const n = (text: string): T => ({ tab: "main", who: c.kp, kind: "narr", text });
  const chat = (who: string, text: string): T => ({ tab: "chat", who, kind: "say", text, step: 1 });
  if (day === 0)
    return [
      { tab: "main", who: "", kind: "narr", text: "", chapter: "도입" },
      n(`${c.place}에 도착합니다. 비가 그친 뒤라 바닥이 아직 젖어 있어요.`),
      n("안내판의 글씨는 반쯤 지워져 있습니다. 어디로 가 볼까요?"),
      chat(c.pl[0], "시작하기 전에 물 좀 떠 올게요"),
      chat(c.pl[1], "네네 천천히요"),
      chat(c.pl[0], "왔습니다!"),
      s(c.a, "(우산을 접으며) 생각보다 조용하네. 사람이 하나도 없어."),
      s(c.a, "일단 안쪽부터 둘러보자."),
      s(c.b, "…발소리 들었어? 방금 위층에서."),
      { tab: "main", who: "", kind: "sep", text: "판정" },
      { tab: "main", who: c.a, kind: "dice", text: "CC<=60 듣기", dice: { expr: "1D100<=60", skill: "듣기", target: 60, value: 21, result: "어려운 성공", grade: "hard", dice: [], dmg: null } },
      n("멀리에서 무언가 끌리는 소리를 듣습니다. 위층 복도 끝이에요."),
      s(c.b, "내가 먼저 올라갈게. 뒤에서 불 비춰 줘."),
      { tab: "main", who: c.b, kind: "dice", text: "CC<=45 은밀행동", dice: { expr: "1D100<=45", skill: "은밀행동", target: 45, value: 77, result: "실패", grade: "fail", dice: [], dmg: null } },
      n("계단이 크게 삐걱입니다. 위층의 소리가 뚝 멈춰요."),
      chat(c.pl[1], "아 망했다ㅋㅋㅋ"),
      chat(c.pl[0], "괜찮아요 아직 안 들켰을 수도"),
      { tab: "main", who: "", kind: "sep", text: "" },
      { tab: "main", who: "", kind: "narr", text: "", chapter: "위층 복도" },
      n("복도 끝 방의 문이 조금 열려 있습니다. 안쪽에서 차가운 바람이 새어 나와요."),
      s(c.a, "들어가 보자. 여기까지 왔는데."),
      n("방 한가운데 낡은 상자가 놓여 있습니다. 상자 위에 봉투가 하나 있어요."),
      { tab: "main", who: c.kp, kind: "doc", text: `${c.a} 님께\n\n이 편지를 읽고 있다면 이미 늦었을지도 모릅니다.\n상자는 열지 마세요.` },
      s(c.b, "(편지를 접으며) …열지 말라는데."),
      s(c.a, "열어야지."),
      { tab: "main", who: c.a, kind: "dice", text: "1D100<=70 정신분석", dice: { expr: "1D100<=70", skill: "정신분석", target: 70, value: 3, result: "대성공", grade: "crit", dice: [], dmg: null } },
      n("상자 안에는 오래된 사진 한 장뿐입니다. 사진 속 사람과 눈이 마주친 것 같은 기분이 들어요."),
      { tab: "main", who: c.a, kind: "stat", text: "", stat: { name: "SAN", from: 62, to: 59 } },
      chat(c.pl[0], "대성공인데 이성 깎이는 거 실화예요?"),
      chat(c.pl[1], "ㅋㅋㅋㅋ 운이 좋은 건지 나쁜 건지"),
    ];
  return [
    { tab: "main", who: "", kind: "narr", text: "", chapter: day === 1 ? "둘째 날" : "셋째 날" },
    n("다음 날 아침입니다. 어젯밤의 사진은 책상 위에 그대로 있어요."),
    s(c.b, "잠은 좀 잤어?"),
    s(c.a, "아니. 계속 그 얼굴이 떠올라서."),
    { tab: "main", who: "", kind: "sep", text: "전투" },
    { tab: "main", who: c.b, kind: "dice", text: "1D3+1 피해", dice: { expr: "1D3+1", skill: "주먹", target: null, value: 3, result: "", grade: "none", dice: [2, 1], dmg: 3 } },
    { tab: "main", who: c.a, kind: "dice", text: "CC<=50 회피", dice: { expr: "1D100<=50", skill: "회피", target: 50, value: 9, result: "극단적 성공", grade: "extreme", dice: [], dmg: null } },
    n("그림자가 흩어집니다. 방 안이 갑자기 밝아져요."),
    { tab: "main", who: c.b, kind: "stat", text: "", stat: { name: "HP", from: 11, to: 8 } },
    s(c.a, "끝났어. 이제 정말 끝났어."),
    { tab: "main", who: c.b, kind: "dice", text: "CC<=30 행운", dice: { expr: "1D100<=30", skill: "행운", target: 30, value: 99, result: "대실패", grade: "fumble", dice: [], dmg: null } },
    chat(c.pl[1], "마지막에 이게 뭐야"),
    { tab: "main", who: "", kind: "sep", text: "" },
    { tab: "main", who: "", kind: "end", text: "END · 생환" },
  ];
}

const KST = 9 * 60;
/** 그날(홈 시간대) 저녁 9시부터 */
function startOf(day: string): number {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d, 21, 0) - KST * 60 * 1000;
}

const ROLE_COLORS: Record<string, string> = { a: "#4f7aa6", b: "#a6524f", kp: "#8a7f6d" };

/** 세션 하나의 로그 줄 · 화자 */
function logOf(p: PostRow): { lines: LogLineRow[]; speakers: LogSpeakerRow[] } {
  const c = casts()[p.id]!;
  const days = readSession(p.data).dates.map((x) => x.d);
  const useDays = days.length ? days.slice(0, 3) : [p.created_at.slice(0, 10)];
  const out: LogLineRow[] = [];
  useDays.forEach((day, k) => {
    let t = startOf(day);
    for (const x of dayScript(c, Math.min(k, 2))) {
      const { step, ...line } = x;
      t += (step ?? 2) * 60 * 1000;
      out.push({ ...line, ord: out.length, at: new Date(t).toISOString(), post_id: p.id });
    }
  });
  const at = p.created_at;
  const sp = (key: string, name: string, role: LogRole, color: string, face: string | null): LogSpeakerRow => ({
    id: `sp-${p.id}-${key}`,
    board_id: p.board_id,
    post_id: p.id,
    name,
    role,
    color,
    face: face ? { img: { file: face }, crop: { zoom: 100, x: 50, y: 50 } } : null,
    updated_at: at,
  });
  const faced = p.id === SEED_SESSION.extras[0];
  return {
    lines: out,
    speakers: [
      sp("kp", c.kp, "kp", ROLE_COLORS.kp!, null),
      sp("a", c.a, "pc", ROLE_COLORS.a!, faced ? "f-face-1" : null),
      sp("b", c.b, p.id === SEED_SESSION.open ? "kpc" : "pc", ROLE_COLORS.b!, faced ? "f-face-2" : null),
      sp("p1", c.pl[0], "pl", "#888888", null),
      sp("p2", c.pl[1], "pl", "#888888", null),
    ],
  };
}

/**
 * 처음 모습의 로그 — 이미 깔렸으면(sp-…-kp 줄이 있음) 아무것도 안 해요. posts는 그 자리에서 has_log · log_from을 켜요.
 * 돌려주는 것: 로그 줄 · 화자(세션마다 + 게시판에 기억해 둔 둘) · 얼굴 그림 파일.
 */
export function seedLogs(posts: PostRow[], speakersNow: LogSpeakerRow[]): { lines: LogLineRow[]; speakers: LogSpeakerRow[]; files: FileRow[] } {
  if (speakersNow.some((s) => s.id.startsWith("sp-p-"))) return { lines: [], speakers: [], files: [] };
  const lines: LogLineRow[] = [];
  const speakers: LogSpeakerRow[] = [];
  const all = casts();
  for (const p of posts) {
    if (p.kind !== "session" || !all[p.id]) continue;
    const s = readSession(p.data);
    p.data = { ...s, has_log: true, log_from: p.id === SEED_SESSION.extras[1] ? "roll20" : "ccfolia" };
    const one = logOf(p);
    lines.push(...one.lines);
    speakers.push(...one.speakers);
  }
  const owner = posts.find((p) => p.id === SEED_SESSION.extras[0]);
  const files: FileRow[] = owner
    ? ["서윤", "등대지기"].map((label, i) => ({
        id: `f-face-${i + 1}`,
        owner_id: owner.author_id,
        state: "post" as const,
        post_id: owner.id,
        draft_id: null,
        type: "image/png",
        bytes: 400 * 400,
        w: 400,
        h: 400,
        name: `얼굴-${i + 1}.png`,
        pattern: { label, hue: i ? 200 : 20 },
        created_at: owner.created_at,
      }))
    : [];
  const at = new Date(Date.UTC(2026, 10, 1)).toISOString();
  speakers.push(
    { id: "sp-known-kp", board_id: BOARDS.session, post_id: null, name: "KP", role: "kp", color: "#8a7f6d", face: null, updated_at: at },
    { id: "sp-known-a", board_id: BOARDS.session, post_id: null, name: "하람", role: "pc", color: "#4f7aa6", face: null, updated_at: at },
  );
  return { lines, speakers, files };
}
