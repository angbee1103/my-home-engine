/**
 * 제작 · 키우기의 글(W7-① · 시안 World-Sys `sxCraftV` · `sxGrowV` · World-Set "제작 · 키우기" · World-Cards · D11-W7-1 5장).
 * 시안에 없어 이 묶음이 정한 글은 〈 〉로 D11-W7-1에 적었어요. 조사는 lib/text/josa.ts 하나로만 · 숫자는 limits에서.
 */
import { josa, withJosa } from "@/lib/text/josa";
import type { CraftFault } from "./crafts";

const num = (n: number) => n.toLocaleString("ko-KR");
const MIN = 60_000;
/** 남은 시간(시안 HM) — "1시간 20분" · "30분" · 1분이 안 되면 "1분 안" */
export function spanText(ms: number): string {
  if (ms <= 0) return "곧";
  if (ms < MIN) return "1분 안";
  // 가장 가까운 분으로 — 기기 시계가 몇 초 느려도 "1시간 1분"처럼 안 보이게
  const m = Math.round(ms / MIN);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const r = m % 60;
  return [d ? `${num(d)}일` : "", h ? `${h}시간` : "", r && !d ? `${r}분` : ""].filter((x) => x).join(" ") || "1분";
}
const items = (list: readonly { n: string; c: number }[]) => list.map((x) => `${x.n} ×${num(x.c)}`).join(" · ");

/** 판정의 셈(세계 설정 › 결과 보여 주기 = 계산까지일 때) */
export type RollSay = { stat: string; v: number; die: string; dice: number; bonus: number; total: number; dc: number };
const calc = (r: RollSay, ok: boolean): string => `${r.stat ? `${r.stat} ${num(r.v)} + ` : ""}${r.die} (${num(r.dice)})${r.bonus ? ` ${r.bonus < 0 ? "−" : "+"} 보너스 ${num(Math.abs(r.bonus))}` : ""} = ${num(r.total)} ${ok ? "≥" : "<"} ${num(r.dc)}`;

export const KT = {
  /* 시스템 탭의 목록 */
  sys: {
    title: "시스템",
    list: "시스템 목록",
    back: "시스템 목록으로",
    name: { quest: "퀘스트", craft: "제작", farm: "키우기", base: "거점", storage: "공동 창고", letter: "편지", bond: "유대 · 스킬", pet: "펫", growth: "성장" },
    desc: { quest: "받은 퀘스트의 진행을 보고 완료해요.", craft: "재료로 아이템을 만들어요.", farm: "작물과 가축을 돌봐요(심기 · 돌보기 · 거두기).", base: "베이스캠프에 시설을 짓고 레벨을 올려요.", storage: "모두 같이 쓰는 보관함에 물건을 넣고 꺼내요.", letter: "다른 캐릭터에게 편지를 쓰고, 온 편지를 읽어요.", pet: "함께하는 펫에게 먹이를 주고 버프 받을 사람을 골라요.", bond: "내 스킬을 쓰고 서로의 유대를 봐요.", growth: "스탯과 남은 훈련 횟수, 훈련한 기록을 봐요." },
    badge: { quest: (n: number) => `초대 ${num(n)}`, craft: (n: number) => `완성 ${num(n)}`, farm: (n: number) => `수확 ${num(n)}`, letter: (n: number) => `새 편지 ${num(n)}` },
    /** 탭 버튼의 딱지를 읽어 주는 말 */
    all: (n: number) => `확인할 것 ${num(n)}개`,
  },

  /* 레시피 배우기 */
  learn: (recipe: string) => `${withJosa(recipe, "을/를")} 배웠어요`,
  gain: (recipe: string) => `레시피 "${recipe}"`,
  gm: {
    off: "제작 시스템이 꺼져 있어서 레시피를 주지 않고 건너뛰었어요",
    gone: "목록에 없는 레시피라 건너뛰었어요",
    had: (who: string, r: string) => `${who} — 레시피 "${r}"${josa(r, "을/를")} 이미 알아서 건너뛰었어요`,
  },

  /* 대화방 줄(방 모두) */
  line: {
    made: (who: string, what: string, c: number, grade: string) => `${withJosa(who, "이/가")} ${withJosa(c > 1 ? `${what} ${num(c)}개` : what, "을/를")} 만들었어요${grade ? ` · ${grade}` : ""}`,
    start: (who: string, r: string, ms: number) => `${withJosa(who, "이/가")} ${r} 제작을 시작했어요. (${spanText(ms)} 걸림)`,
    fail: (who: string, r: string, kept: boolean, out: string) => `${who}의 제작이 실패했어요 · ${kept ? "재료는 그대로예요" : "재료가 모두 사라졌어요"} (${r})${out ? ` · ${withJosa(out, "이/가")} 나왔어요` : ""}`,
    plant: (who: string, f: string, ani: boolean) => (ani ? `${withJosa(who, "이/가")} 가축 칸에 ${withJosa(f, "을/를")} 넣었어요.` : `${withJosa(who, "이/가")} ${withJosa(f, "을/를")} 심었어요.`),
    reap: (who: string, f: string, got: readonly { n: string; c: number }[], miss: boolean) =>
      got.length ? `${withJosa(who, "이/가")} ${withJosa(f, "을/를")} 거뒀어요 · ${items(got)}${miss ? " (판정 실패 · 절반)" : ""}` : `${withJosa(who, "이/가")} ${withJosa(f, "을/를")} 거뒀지만 얻은 것이 없어요${miss ? " (판정 실패)" : ""}`,
    /* 그 사람(과 GM 쪽)에게만 */
    took: (who: string, what: string, c: number) => `${withJosa(who, "이/가")} ${withJosa(c > 1 ? `${what} ${num(c)}개` : what, "을/를")} 받았어요.`,
    care: (who: string, f: string, care: string) => `${withJosa(who, "이/가")} ${f} 칸에서 ${withJosa(care, "을/를")} 했어요.`,
    clear: (who: string, f: string) => `${withJosa(who, "이/가")} ${f} 칸을 비웠어요.`,
  },

  /* 누른 사람에게만 남는 결과 글 */
  res: {
    ok: (r: RollSay | null, grade: string, how: "prob" | "score" | null, luck: boolean, say: string) => [r ? `${calc(r, !luck)} → ` : "", "성공", luck ? " (성공률 효과)" : "", grade ? ` · ${grade}${how ? ` (${how === "prob" ? "확률표" : "점수 구간"})` : ""}` : "", say ? `. ${say}` : "."].join(""),
    ng: (r: RollSay | null, kept: boolean, say: string) => `${r ? `${calc(r, false)} → ` : ""}실패.${say ? ` ${say}` : ""} ${kept ? "재료를 지켰어요(재료 보존 효과)." : "재료가 모두 사라졌어요."}`,
    wait: (ms: number) => ` 완성까지 ${spanText(ms)} — "만드는 중" 탭에서 받아요.`,
    reap: (r: RollSay | null, ok: boolean, luck: boolean) => (r ? `${calc(r, ok && !luck)} → ${ok ? `성공${luck ? " (성공률 효과)" : ""}` : "실패"}` : ""),
  },

  /* 제작창 */
  craft: {
    title: "제작",
    pick: "누구의 제작",
    tabList: "제작창의 탭",
    tabs: { can: (n: number) => `만들 수 있음 ${num(n)}`, all: (n: number) => `전체 ${num(n)}`, job: (n: number) => `만드는 중 ${num(n)}` },
    find: "레시피 · 재료 이름으로 찾기",
    found: (q: string, n: number) => `"${q}" 찾은 레시피 ${num(n)}`,
    foundNone: (q: string) => `"${q}"${josa(q, "이/가")} 들어간 레시피가 없어요.`,
    noneCan: "지금 가진 재료로 만들 수 있는 게 없어요 — \"전체\" 탭에서 모자란 재료를 봐요.",
    noneAll: "아는 레시피가 없어요.",
    noneJob: "만드는 중인 것이 없어요.",
    foot: "배워야 아는 레시피는 조사 · MPC · 퀘스트 · 레시피 아이템으로 배우면 여기에 생겨요.",
    ready: "재료 있음",
    row: { mats: "재료", out: "결과", at: "만드는 곳", roll: "판정", grade: "등급", time: "걸리는 시간", from: "배운 곳" },
    at: { any: "어디서나", fac: (f: string, lv: number) => `${f} ${lv}레벨 이상 (베이스캠프)` },
    roll: (stat: string, die: string, dc: number) => `${stat ? `${stat} + ` : ""}${die} ≥ ${num(dc)} · 실패하면 재료가 모두 사라짐`,
    prob: (n: string, p: number, item: string) => `${n} ${num(p)}%${item ? ` — ${item}` : ""}`,
    score: (n: string, p: number, item: string) => `${n} 성공수치${p ? ` +${num(p)}` : ""} 이상${item ? ` — ${item}` : ""}`,
    now: "바로",
    mins: (m: number) => `실제 ${spanText(m * MIN)}`,
    from: { start: "기본", learn: "배워서 앎" },
    make: "만들기",
    start: "만들기 시작",
    made: "만들었어요",
    began: "제작을 시작했어요",
    failed: "제작이 실패했어요",
    done: "완성",
    doing: "만드는 중",
    doneSub: "완성 · 받을 수 있어요",
    leftSub: (ms: number) => `완성까지 ${spanText(ms)}`,
    take: "받기",
    took: "완성품을 받았어요",
    actOne: "행동 횟수(제작)를 한 번 써요.",
    why: {
      mats: (list: readonly { n: string; have: number; need: number }[]) => `재료가 모자라요: ${list.map((m) => `${m.n} ${num(m.have)}/${num(m.need)}`).join(", ")}`,
      fac: (f: string, lv: number) => `${f} ${lv}레벨이 있는 베이스캠프에서만 만들어요`,
      act: "행동 횟수(제작)가 없어요",
      full: "만드는 중인 것이 너무 많아요 — 완성된 것부터 받아 주세요",
      gone: "아직 만들 수 없는 레시피예요",
    },
  },

  /* 키우기창 */
  farm: {
    title: "키우기",
    pick: "누구의 칸",
    tabList: "키우기창의 탭",
    tabs: { crop: (a: number, b: number) => `작물 ${num(a)}/${num(b)}`, ani: (a: number, b: number) => `가축 ${num(a)}/${num(b)}` },
    empty: (i: number) => `${i}번 칸 · 비어 있어요`,
    emptySub: { crop: "씨앗 심기", ani: "새끼 넣기" },
    slot: (i: number, n: string) => `${i}번 칸 · ${n}`,
    noSlots: { crop: "작물 칸이 없어요.", ani: "이 세계에는 가축 칸이 없어요." },
    what: { crop: "심을 것", ani: "넣을 것" },
    seed: (n: string, seed: string, have: number) => `${n} (${seed} ${num(have)}개)`,
    plant: { crop: "심기", ani: "넣기" },
    planted: { crop: "심었어요", ani: "넣었어요" },
    noSeed: { crop: "심을 씨앗이 없어요", ani: "넣을 새끼(병아리 등)가 없어요 — 퀘스트 · 상점에서 얻어요" },
    facSeed: (f: string) => `${f}에서 키우는 거라 그 시설이 있는 베이스캠프에서만 돼요`,
    row: { stage: "단계", at: "키우는 곳", care: "돌봄 행동", roll: "수확 판정", out: "수확물 · 수확 후", span: "다 자랄 때까지" },
    at: { any: "어디서나", fac: (f: string) => `${f} (베이스캠프)` },
    care: (n: string, h: number, b: "chk" | "amt", v: number, done: number) => `${n} · ${spanText(h * 60 * MIN)}마다 · ${b === "chk" ? "수확 판정" : "수확량"} +${num(v)}${done ? ` · 지금 ${num(done)}번` : ""}`,
    careGo: (n: string, ms: number) => (ms > 0 ? `${n} (${spanText(ms)} 뒤)` : n),
    careNo: "돌보기",
    cared: (n: string) => `${withJosa(n, "을/를")} 했어요`,
    rollNone: "없음",
    roll: (stat: string, die: string, dc: number, half: boolean) => `${stat ? `${stat} + ` : ""}${die} ≥ ${num(dc)} · 실패하면 ${half ? "절반" : "못 얻음"}`,
    out: (n: string, a: number, b: number) => `${n} ${a === b ? num(a) : `${num(a)}~${num(b)}`}개`,
    outOne: "가운데 하나",
    after: { gone: "사라짐", regrow: (n: number) => (n > 0 ? `다시 자람 (앞으로 ${num(n)}번)` : "이번이 마지막"), prod: (h: number) => `${spanText(h * 60 * MIN)}마다 생산` },
    grow: (stage: string, ms: number) => `${stage} · 다음 단계까지 ${spanText(ms)}`,
    grown: "다 자람",
    next: (ms: number) => `다음 생산까지 ${spanText(ms)}`,
    ready: "거둘 수 있어요",
    left: (ms: number) => `다 자랄 때까지 ${spanText(ms)}`,
    bar: "자란 정도",
    reap: "거두기",
    reaped: "거뒀어요",
    clear: "비우기",
    clearAsk: "이 칸을 비울까요? 되돌릴 수 없고, 씨앗은 돌아오지 않아요.",
    clearGo: "비우기",
    clearStop: "그만두기",
    cleared: "칸을 비웠어요",
    foot: { crop: (n: number) => `작물 칸 = 기본 ${num(n)}칸(세계 설정). 실제 시간으로 자라고, 두어도 시들지 않아요.`, ani: (n: number) => `가축 칸 = 기본 ${num(n)}칸(세계 설정).` },
    actOne: "심기 · 돌보기는 행동 횟수(키우기)를 한 번씩 써요. 거두기는 안 써요.",
    noAct: "행동 횟수(키우기)가 없어요",
  },
  noChar: "이 세계에 승인된 내 캐릭터가 없어요",
  away: "그 방에 든 캐릭터일 때만 할 수 있어요",
  loading: "불러오는 중…",
  fail: "불러오지 못했어요",
  retry: "다시",
  actFail: "하지 못했어요 · 다시 해 주세요",

  /* 세계 설정 › 시스템 › 제작 · 키우기(시안 World-Set 글 그대로) */
  set: {
    craftOff: "시스템 › 켜기에서 \"제작\"이 꺼져 있어요. 켜야 제작창이 보여요.",
    farmOff: "시스템 › 켜기에서 \"키우기\"가 꺼져 있어요. 켜야 키우기창이 보여요.",
    grade: "제작 등급",
    gradeOn: { off: "없음", on: "있음" },
    offNote: "등급이 없으면 레시피 결과는 아이템 하나, 아이템의 \"등급마다 효과 따로\"도 없어요.",
    count: "등급 수",
    countUnit: "단계",
    name: (i: number) => `${i}번 등급 이름`,
    namePh: "이름",
    how: "등급을 정하는 법",
    howName: { prob: "확률표", score: "점수 구간" },
    howNote: {
      prob: "성공하면 이 확률로 등급이 나와요. 특성(요리사 등)의 \"등급 확률\"이 좋은 쪽으로 옮겨요.",
      score: "굴림 합이 성공수치보다 얼마나 높은지로 등급이 정해져요. 한 세계 안에서는 한 가지 방법만 써요.",
    },
    nth: (n: string, i: number) => n.trim() || `${i}번`,
    first: (n: string) => `${n} (성공하면) — 성공수치 이상`,
    sum: (n: number) => `합 ${n}%${n === 100 ? "" : " — 100%가 되게 맞춰 주세요"}`,
    pct: "%",
    plus: "성공수치 +",
    perNote: "여기는 세계 기본이에요. 레시피마다 \"성공 · 실패만\"이나 \"이 레시피만 따로(등급 수 · 이름 · 확률)\"로 바꿀 수 있어요 — 목록 관리 › 레시피.",
    err: {
      names: "이름이 빈 제작 등급이 있어요",
      sum: "제작 등급 확률의 합이 100%가 아니에요",
      steps: "등급 점수 구간은 위로 갈수록 커야 해요",
    } satisfies Record<CraftFault, string>,
    errAny: "제작 설정의 값이 맞지 않아요",
    crop: "작물 칸 (기본)",
    ani: "가축 칸 (기본)",
    slot: "칸",
    farmNote: "캐릭터마다 데리고 다니는 칸이에요. 키우는 시설(텃밭 등)을 지은 베이스캠프에는 이만큼의 칸이 따로 더 생기고, 시설 효과로 더 늘어요.",
    farmErr: "키우기 칸 수가 맞지 않아요",
    say: (on: boolean, names: readonly string[], how: "prob" | "score") => (on ? `${names.join(" · ")} · ${how === "prob" ? "확률표" : "점수 구간"}` : "등급 없음"),
    farmSay: (c: number, a: number) => `작물 ${c}칸 · 가축 ${a}칸`,
    later: "레시피 · 키울 것 목록은 목록 관리에서 만들어요(준비 중).",
  },

};
