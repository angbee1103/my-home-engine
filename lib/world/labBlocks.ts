/**
 * 블록 연습실(W4-① · 28 문서 8-2 · D11-W4-1 9장) — 시험용 홈의 GM이 [블록 연습실 열기]를 누르면 그 세계에 놓이는 연습 진입.
 * 버튼 글에 하는 일이 그대로 적혀 있어요(대화에 "연습실" 꼬리표는 안 띄워요 — 몰입 규칙). 블록 편집기(W9-④)가 생기기 전까지 사람이 눌러 볼 재료예요.
 *
 * 빠짐 검사(tests/unit/world-coverage.test.ts)가 이 목록을 읽어서, 끝난 묶음의 블록이 여기 다 쓰였는지 봐요.
 * 블록 번호는 진입마다 앞 글자를 붙여 세계 안에서 겹치지 않게 해요("한 번만 실행"의 열쇠가 블록 번호예요).
 */
import type { EntryKind } from "./keys";

/** 연습 플래그 둘 — 세계 전체 · 그 캐릭터만 */
export const LAB_FLAGS = [
  { key: "fw", name: "연습 플래그", scope: "world" },
  { key: "fc", name: "연습 플래그 · 캐릭터", scope: "char" },
] as const;
export type LabFlagIds = { fw: string; fc: string };
/** 조건에 쓰는 연습 물건(연습 물건 주기로 들어오는 것 — 없으면 화폐 조건으로) */
export const LAB_BANDAGE = "붕대";
/** 엔딩 블록이 보여 줄 연습 엔딩(W4-③ — 블록 연습실을 열면 엔딩 목록에 하나 놓여요) */
export const LAB_ENDING = { name: "연습 엔딩", body: "연습실의 문이 열리고, 모두 밖으로 나왔어요." };
/** 블록 연습실을 열면 켜는 시스템(W4-③ — 투표 · 제한시간 · 퍼즐은 처음에 꺼져 있어서 · 대련은 처음부터 켜져 있지만 꺼 둔 세계에서도 눌러 보게 — W8-③-나) */
export const LAB_SYS = ["vote", "timer", "puzzle", "ailment", "battle", "spar"] as const;

type Raw = Record<string, unknown>;
export type LabEntry = { name: string; kind: EntryKind; data: Raw };

const T = (id: string, body: string, v: Raw = {}) => ({ id, t: "text", v: { body: [{ t: body }], ...v } });
const flagOn = (f: string, st: "on" | "off" = "on") => ({ what: "flag", name: f, st, cmp: "eq", val: 0 });

/** 효과 한 줄(연습용 — 체력 · 첫 주스탯) */
const fx = (k: "hp" | "stat" | "stun", v: number, o: Raw = {}) => ({ k, pick: "", tg: "me", parts: v ? [{ sign: v < 0 ? -1 : 1, kind: "num", v: Math.abs(v) }] : [], min: null, max: null, unit: "n", dur: "now", cond: "none", ...o });

/**
 * 연습 진입 전부(차례대로) — f = 연습 플래그 번호 · bandage = 붕대 아이템 번호(없으면 null) · stat = 첫 주스탯 번호 ·
 * bgm = 세계 브금의 유튜브 번호(W4-② — 저장소에 곡 주소를 넣지 않으려고 세계 설정의 것을 빌려 써요 · 없으면 그 진입은 GM에게 "주소가 비었어요")
 */
export function labEntries(f: LabFlagIds, bandage: string | null, p: string, stat = "s1", bgm: { yt: string; list: string } | null = null, ending = ""): LabEntry[] {
  const b = (x: string) => `${p}${x}`;
  const rollBr = (ok: string, no: string, to = "branch") => [
    { k: "ok", ch: [T(b(`${ok}-o`), "성공 갈래예요.", { to })] },
    { k: "fail", ch: [T(b(`${ok}-f`), "실패 갈래예요.", { to })] },
  ];
  const roll = (id: string, v: Raw, br: { k: string; ch: Raw[] }[] = rollBr(id, id)) => ({ id: b(id), t: "roll", v: { kind: "search", stat: "s1", dc: 8, ...v }, br });
  const bandCond = bandage ? { what: "item", name: bandage, st: "", cmp: "ge", val: 1 } : { what: "coin", name: "", st: "", cmp: "ge", val: 10 };
  return [
    // ── 글 ──
    {
      name: "글 · 모두 · 누른 사람만", kind: "act",
      data: { blocks: [
        T(b("t1"), "바람이 창문을 두드려요.", { who: "acct" }),
        { id: b("t2"), t: "text", v: { body: [{ t: "누군가 " }, { t: "당신만", b: true, c: "point" }, { t: " 들리게 속삭여요." }], who: "name", wname: "낯선 목소리", to: "presser" } },
      ] },
    },
    { name: "글 · 모든 대화방 공지", kind: "act", data: { blocks: [T(b("n1"), "모든 대화방에 알려요: 정전이 시작됐어요.", { dest: "all" })] } },
    { name: "대사 무작위", kind: "mpc", data: { blocks: [{ id: b("r1"), t: "rand", v: { who: "name", wname: "고양이", list: [{ t: "야옹.", w: 2 }, { t: "냐아.", w: 1 }, { t: "(하품)", w: 1 }] } }] } },
    // ── 선택지 ──
    {
      name: "선택지 · 누른 사람(잠김 하나)", kind: "act",
      data: { blocks: [
        { id: b("c1"), t: "choice", v: { q: "어느 쪽으로 갈까요?", who: "presser", hideMode: "lock", lockMsg: "연습 플래그를 켜면 열려요", opts: [{ t: "왼쪽" }, { t: "오른쪽" }, { t: "비밀 통로", c: flagOn(f.fw) }] },
          br: [{ k: "0", ch: [T(b("c1-0"), "왼쪽 복도로 들어섰어요.")] }, { k: "1", ch: [T(b("c1-1"), "오른쪽 계단을 내려갔어요.")] }, { k: "2", ch: [T(b("c1-2"), "벽 뒤의 통로를 찾았어요.")] }] },
      ] },
    },
    {
      name: "선택지 · 다수결 20초(숨김 하나)", kind: "act",
      data: { blocks: [
        { id: b("c2"), t: "choice", v: { q: "다 같이 정해요. 문을 열까요?", who: "major", hideMode: "hide", lim: 20, limU: "s", tdef: 1, opts: [{ t: "연다" }, { t: "기다린다" }, { t: "부순다", c: flagOn(f.fw) }] },
          br: [{ k: "0", ch: [T(b("c2-0"), "문이 삐걱 열렸어요.")] }, { k: "1", ch: [T(b("c2-1"), "조금 더 기다리기로 했어요.")] }, { k: "2", ch: [T(b("c2-2"), "문을 부쉈어요!")] }] },
      ] },
    },
    {
      name: "갈래 안의 끝 · 합류", kind: "act",
      data: { blocks: [
        { id: b("e1"), t: "choice", v: { q: "여기서 멈출까요?", who: "presser", opts: [{ t: "멈춘다" }, { t: "계속한다" }] },
          br: [{ k: "0", ch: [T(b("e1-0"), "여기서 끝이에요."), { id: b("e1-end"), t: "end", v: {} }] }, { k: "1", ch: [T(b("e1-1"), "계속 가요.")] }] },
        T(b("e2"), "합류했어요."),
      ] },
    },
    // ── 판정 ──
    { name: "판정 · 꼭 성공", kind: "search", data: { blocks: [roll("j1", { dc: 0 }, rollBr("j1", "j1", "roller"))] } },
    { name: "판정 · 꼭 실패", kind: "search", data: { blocks: [roll("j2", { dc: 999 }, rollBr("j2", "j2", "roller"))] } },
    { name: "판정 · 전원 각자(절반 넘게)", kind: "search", data: { blocks: [roll("j3", { who: "each", rule: "half" })] } },
    { name: "판정 · 숨김", kind: "search", data: { blocks: [roll("j4", { hide: true, hmsg: "어딘가 이상한 기분이 들어요." }, [])] } },
    {
      name: "판정 · 대성공 · 대실패", kind: "search",
      data: { blocks: [roll("j5", { crit: true }, [...rollBr("j5", "j5", "roller"), { k: "great", ch: [T(b("j5-g"), "대성공 갈래예요!", { to: "roller" })] }, { k: "fumble", ch: [T(b("j5-u"), "대실패 갈래예요…", { to: "roller" })] }])] },
    },
    { name: "판정 · 방에서 정한 사람", kind: "search", data: { blocks: [roll("j6", { who: "picked" }, rollBr("j6", "j6", "roller"))] } },
    { name: "판정 · 협동 2명", kind: "search", data: { blocks: [roll("j7", { who: "coop", coop: 2, dc: 12 }, rollBr("j7", "j7", "roller"))] } },
    // ── 확률 · 조건 ──
    {
      name: "확률 50 · 30 · 나머지", kind: "act",
      data: { blocks: [{ id: b("p1"), t: "prob", v: { rows: [{ p: 50 }, { p: 30 }] }, br: [{ k: "0", ch: [T(b("p1-0"), "50% 갈래예요.")] }, { k: "1", ch: [T(b("p1-1"), "30% 갈래예요.")] }, { k: "rest", ch: [T(b("p1-r"), "나머지 갈래예요.")] }] }] },
    },
    {
      name: "조건 · 연습 플래그", kind: "act",
      data: { blocks: [{ id: b("k1"), t: "cond", v: flagOn(f.fw), br: [{ k: "yes", ch: [T(b("k1-y"), "플래그가 켜져 있어요.")] }, { k: "no", ch: [T(b("k1-n"), "플래그가 꺼져 있어요.")] }] }] },
    },
    {
      name: bandage ? "조건 · 붕대 1개 이상" : "조건 · 화폐 10 이상", kind: "act",
      data: { blocks: [{ id: b("k2"), t: "cond", v: bandCond, br: [{ k: "yes", ch: [T(b("k2-y"), "맞아요.", { to: "presser" })] }, { k: "no", ch: [T(b("k2-n"), "아니에요.", { to: "presser" })] }] }] },
    },
    // ── 횟수 · 한 번만 · 보이는 조건 ──
    { name: "캐릭터마다 1번", kind: "act", data: { cnt: "n", cntN: 1, cntBy: "char", blocks: [T(b("x1"), "캐릭터마다 한 번이에요.")] } },
    { name: "방마다 1번", kind: "act", data: { cnt: "n", cntN: 1, cntBy: "room", blocks: [T(b("x2"), "이 방에서 한 번이에요.")] } },
    { name: "세계 1번", kind: "act", data: { cnt: "n", cntN: 1, cntBy: "world", blocks: [T(b("x3"), "이 세계에서 한 번이에요.")] } },
    { name: "하루 2번", kind: "act", data: { cnt: "daily", cntN: 2, cntBy: "char", blocks: [T(b("x4"), "오늘 두 번까지예요.")] } },
    { name: "한 번만 실행(캐릭터마다)", kind: "act", data: { blocks: [T(b("x5"), "처음 한 번만 보이는 글이에요.", { once: "char" }), T(b("x6"), "늘 보이는 글이에요.")] } },
    { name: "숨김 진입(플래그로 보임)", kind: "act", data: { conds: [flagOn(f.fw)], hide: "hide", blocks: [T(b("h1"), "숨어 있던 버튼이에요.")] } },
    { name: "잠긴 진입", kind: "act", data: { conds: [flagOn(f.fc)], hide: "lock", lock: "캐릭터의 연습 플래그를 켜야 눌러요", blocks: [T(b("h2"), "잠금이 풀렸어요.")] } },
    // ── 일어나는 일(W4-②) — 효과 · 얻기 · 잃기 · 플래그 · 브금 ──
    { name: "효과 · 누른 사람 체력 −10", kind: "act", data: { blocks: [{ id: b("f1"), t: "effect", v: { list: [fx("hp", -10)], who: "presser" } }] } },
    { name: "효과 · 모두 체력 +5", kind: "act", data: { blocks: [{ id: b("f2"), t: "effect", v: { list: [fx("hp", 5)], who: "room" } }] } },
    { name: "효과 · 정한 사람 힘 +2(3턴)", kind: "act", data: { blocks: [{ id: b("f3"), t: "effect", v: { list: [fx("stat", 2, { pick: stat, dur: "turn", durN: 3 })], who: "picked" } }] } },
    { name: "효과 · 함정 기절(1턴)", kind: "act", data: { blocks: [T(b("f3s"), "발밑의 덫이 튀어 올랐어요. 다음 행동 한 번이 막혀요."), { id: b("f3t"), t: "effect", v: { list: [fx("stun", 0, { pick: "all", dur: "turn", durN: 1 })], who: "presser" } }] } },
    {
      name: "효과 · 판정 성공한 사람만", kind: "search",
      data: { blocks: [roll("f4", { who: "each", rule: "any", dc: 0 }, [{ k: "ok", ch: [{ id: b("f4-o"), t: "effect", v: { list: [fx("hp", 3)], who: "branch" } }] }])] },
    },
    { name: "효과 · 캐릭터 플래그 켠 사람", kind: "act", data: { blocks: [{ id: b("f5"), t: "effect", v: { list: [fx("hp", -1)], who: "cond", tw: "flag", twn: f.fc } }] } },
    {
      name: bandage ? "얻기 · 붕대 1d3 · 모두" : "얻기 · 화폐 1d3 · 모두", kind: "act",
      data: { blocks: [{ id: b("g1"), t: "gain", v: bandage ? { kind: "item", name: bandage, cnt: "1d3", to: "room" } : { kind: "coin", cnt: "1d3", to: "room" } }] },
    },
    { name: "얻기 · 화폐 20", kind: "act", data: { blocks: [{ id: b("g2"), t: "gain", v: { kind: "coin", cnt: "20", to: "presser" } }] } },
    {
      name: bandage ? "얻기 · 붕대 50개(받을 것)" : "얻기 · 화폐 50", kind: "act",
      data: { blocks: [{ id: b("g3"), t: "gain", v: bandage ? { kind: "item", name: bandage, cnt: "50", to: "presser" } : { kind: "coin", cnt: "50", to: "presser" } }] },
    },
    {
      name: bandage ? "얻기 · 붕대 · 받을 사람 정하기" : "얻기 · 화폐 · 받을 사람 정하기", kind: "act",
      data: { blocks: [{ id: b("g4"), t: "gain", v: bandage ? { kind: "item", name: bandage, cnt: "1", to: "picked" } : { kind: "coin", cnt: "5", to: "picked" } }] },
    },
    {
      name: bandage ? "잃기 · 붕대 99개 · 화폐 30" : "잃기 · 화폐 30", kind: "act",
      data: { blocks: [...(bandage ? [{ id: b("l1"), t: "lose", v: { kind: "item", name: bandage, cnt: "99", who: "presser" } }] : []), { id: b("l2"), t: "lose", v: { kind: "coin", cnt: "30", who: "presser" } }] as Raw[] },
    },
    {
      name: "플래그 · 세계 켜고 끄기", kind: "act",
      data: { blocks: [{ id: b("q1"), t: "cond", v: flagOn(f.fw), br: [{ k: "yes", ch: [{ id: b("q1-y"), t: "flag", v: { name: f.fw, on: false } }] }, { k: "no", ch: [{ id: b("q1-n"), t: "flag", v: { name: f.fw, on: true } }] }] }] },
    },
    { name: "플래그 · 캐릭터 · 모두 켜기", kind: "act", data: { blocks: [{ id: b("q2"), t: "flag", v: { name: f.fc, on: true, to: "room" } }] } },
    { name: "플래그 · 캐릭터 · 나만 끄기", kind: "act", data: { blocks: [{ id: b("q3"), t: "flag", v: { name: f.fc, on: false, to: "presser" } }] } },
    {
      name: "브금 · 이 방(천천히)", kind: "act",
      data: { blocks: [{ id: b("m1"), t: "bgm", v: { mode: "set", yt: bgm?.yt ?? "", list: bgm?.list ?? "", title: "연습 브금 · 이 방", scope: "room", fade: "slow" } }] },
    },
    { name: "브금 · 세계 전체 끄기", kind: "act", data: { blocks: [{ id: b("m2"), t: "bgm", v: { mode: "off", scope: "world", fade: "now" } }] } },
    // ── 흐름(W4-③) — 투표 · 퍼즐 · 제한시간 · 시간 넘기기 · 엔딩 · 잠깐 멈춤 ──
    {
      name: "투표 · 익명 · 모두 내면", kind: "act",
      data: { blocks: [{ id: b("v1"), t: "vote", v: { q: "어디로 갈까요?", opts: ["창고", "옥상", "지하"], open: false, closeBy: "all", tie: "again", abst: true },
        br: [{ k: "0", ch: [T(b("v1-0"), "창고로 가기로 했어요.")] }, { k: "1", ch: [T(b("v1-1"), "옥상으로 가기로 했어요.")] }, { k: "2", ch: [T(b("v1-2"), "지하로 가기로 했어요.")] }] }] },
    },
    {
      name: "투표 · 공개 · 1분 · 동점 GM", kind: "act",
      data: { blocks: [{ id: b("v2"), t: "vote", v: { q: "문을 열까요?", opts: ["연다", "안 연다"], open: true, closeBy: "first", close: 1, tie: "gm" },
        br: [{ k: "0", ch: [T(b("v2-0"), "문을 열었어요.")] }, { k: "1", ch: [T(b("v2-1"), "문을 그대로 뒀어요.")] }] }] },
    },
    {
      name: "투표 · 캐릭터 뽑기", kind: "act",
      data: { blocks: [{ id: b("v3"), t: "vote", v: { q: "누가 망을 볼까요?", cand: "chars", closeBy: "all" },
        br: [{ k: "picked", ch: [T(b("v3-p"), "망을 보게 됐어요.", { to: "presser" })] }] }] },
    },
    {
      name: "퍼즐 · 기회 3번 · 힌트", kind: "act",
      data: { blocks: [{ id: b("z1"), t: "puzzle", v: { q: "문에 새겨진 숫자 셋은?", ans: ["365", "삼백육십오"], tries: 3, hint: "1년은 며칠일까요?", hintWhen: "after", hintN: 1 },
        br: [{ k: "ok", ch: [T(b("z1-o"), "자물쇠가 풀렸어요.")] }, { k: "fail", ch: [T(b("z1-f"), "자물쇠가 단단히 잠겼어요.")] }] }] },
    },
    { name: "퍼즐 · 기회 무제한", kind: "act", data: { blocks: [{ id: b("z2"), t: "puzzle", v: { q: "암호는?", ans: ["열려라 참깨"], tries: 0 }, br: [{ k: "ok", ch: [T(b("z2-o"), "정답이에요.")] }] }] } },
    {
      name: "제한시간 · 30초 · 끝나면", kind: "act",
      data: { blocks: [
        { id: b("w1"), t: "timer", v: { label: "탈출", min: 30, minU: "s", show: true, lock: true }, br: [{ k: "after", ch: [T(b("w1-a"), "천장이 무너졌어요!")] }] },
        T(b("w1-n"), "30초 안에 나가야 해요."),
      ] },
    },
    {
      name: "제한시간 · 2분 · 플래그로 멈춤", kind: "act",
      data: { blocks: [
        { id: b("w2"), t: "timer", v: { label: "해독", min: 2, minU: "m", show: true, lock: false, stop: "flag", stopFlag: f.fw }, br: [{ k: "after", ch: [T(b("w2-a"), "해독에 실패했어요.")] }] },
        T(b("w2-n"), "연습 플래그를 켜면 멈춰요."),
      ] },
    },
    { name: "제한시간 · 숨김 10초", kind: "act", data: { blocks: [{ id: b("w3"), t: "timer", v: { label: "숨은 시계", min: 10, minU: "s", show: false, lock: false }, br: [{ k: "after", ch: [T(b("w3-a"), "어디선가 종이 울렸어요.")] }] }] } },
    { name: "시간 · 다음 일차", kind: "act", data: { blocks: [{ id: b("d1"), t: "time", v: { mode: "day", msg: "" } }] } },
    { name: "시간 · 다음 일차(문구)", kind: "act", data: { blocks: [{ id: b("d2"), t: "time", v: { mode: "day", msg: "{일차}의 아침이 밝았어요." } }] } },
    { name: "시간 · 시간대(아직)", kind: "act", data: { blocks: [{ id: b("d3"), t: "time", v: { mode: "next", sleep: true } }] } },
    { name: "엔딩 · 누른 사람", kind: "act", data: { blocks: [{ id: b("n2"), t: "ending", v: { name: ending, body: "혼자 먼저 나왔어요.", to: "presser" } }] } },
    { name: "엔딩 · 세계 전체", kind: "act", data: { blocks: [{ id: b("n3"), t: "ending", v: { name: ending, to: "world" } }] } },
    {
      name: "잠깐 멈춤 · 3초", kind: "act",
      data: { blocks: [T(b("s1"), "발소리가 다가와요…"), { id: b("s2"), t: "pause", v: { sec: 3, dots: true } }, T(b("s3"), "문이 벌컥 열렸어요!")] },
    },
    {
      name: "흐름 · 제한시간 안 퍼즐", kind: "act",
      data: { blocks: [
        { id: b("y1"), t: "timer", v: { label: "폭탄", min: 45, minU: "s", show: true, lock: true, stop: "flag", stopFlag: f.fw }, br: [{ k: "after", ch: [T(b("y1-a"), "펑! 늦었어요.")] }] },
        { id: b("y2"), t: "puzzle", v: { q: "자를 선의 색은?", ans: ["빨강", "빨간색"], tries: 2 }, br: [{ k: "ok", ch: [{ id: b("y2-f"), t: "flag", v: { name: f.fw, on: true } }, T(b("y2-o"), "멈췄어요!")] }, { k: "fail", ch: [T(b("y2-x"), "잘못 잘랐어요…")] }] },
      ] },
    },
    {
      name: "브금 · 세계 브금으로", kind: "act",
      data: { blocks: [{ id: b("m3"), t: "bgm", v: { mode: "world", scope: "room", fade: "now" } }, { id: b("m4"), t: "bgm", v: { mode: "world", scope: "world", fade: "now" } }] },
    },
  ];
}
