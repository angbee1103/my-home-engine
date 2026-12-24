/**
 * 캐릭터 화면 글(W1-③) — 시안 10-7/8 · 10-5/6 · 11-1 캐릭터 규칙의 글 그대로. 시안에 없어 이 묶음이 정한 글은 D11-W1-3 5장에 적었어요.
 * 조사는 lib/text/josa.ts 하나로만. 숫자는 limits에서.
 */
import { josa, withJosa } from "@/lib/text/josa";
import type { StepWhy } from "./char";
import type { CharState, CharStep, TraitMode } from "./keys";
import { CHAR_LIMITS as L, RULE_LIMITS as R } from "./limits";

const q = (n: string, j: Parameters<typeof withJosa>[1]) => `"${n}"${josa(n, j)}`;
export const CHAR_STATE_NAME: Record<CharState, string> = { wait: "GM 승인 기다림", rejected: "거절됨 · 고쳐서 다시 신청", ok: "승인됨" };
export const TRAIT_MODE_NAME: Record<TraitMode, string> = { none: "없음 (전부 1)", give: "플레이어가 나눔" };

export const CT = {
  /* 머리줄 */
  make: "캐릭터 만들기",
  redo: "고쳐서 다시 신청",
  view: "캐릭터 보기",
  back: "세계 소개",

  /* 만들기 */
  steps: { pf: "프로필", stat: "주스탯", trait: "특성", skill: "스킬", ok: "확인" } as Record<CharStep, string>,
  stepList: "만들기 단계",
  auto: "바꾸면 저절로 임시 저장돼요",
  saving: "저장하는 중…",
  saved: "임시 저장됨",
  saveFailed: "임시 저장을 못 했어요 · 조금 뒤 다시 해 볼게요",
  saveNote: `이 세계에 하나만 임시 저장돼요. 다 만들거나 "처음부터 다시"를 누르면 지워져요.`,
  redoNote: "고치던 내용도 저절로 임시 저장돼요. 이름 · 스탯도 바꿀 수 있어요(아직 승인 전이라서).",
  whyShort: (t: string) => `이유: ${t}`,
  why: (t: string) => `GM이 거절했어요 — 이유: ${t}`,
  pic: "사진",
  picHint: "사진이 없으면 이름 첫 글자로 보여요. [맞추기]로 보이는 곳과 크기를 정해요. 투명한 부분은 바탕이 비쳐요.",
  picAlt: (n: string) => `${n} 사진`,
  picBig: (n: string) => `${n} 사진 원본 보기`,
  name: "이름",
  namePh: "캐릭터 이름",
  pfNote: "GM이 이 세계에 더한 칸이에요. 비워 둬도 돼요.",
  statLeft: "남은 점수",
  statHead: (total: number) => `총점 ${total} · 한 스탯 ${R.stat.min}~${R.stat.max}`,
  statNote: "주스탯은 만든 뒤에 바꿀 수 없어요.",
  traitLeft: "남은 포인트",
  traitHead: (n: number) => `특성 포인트 ${n} · 모두 ${R.trait.min}에서 시작 (${R.trait.min}~${R.trait.max})`,
  scoreOf: (n: string) => `${n} 점수`,
  typeNote: "숫자를 눌러 바로 적을 수도 있어요. 남은 것보다 많이 적으면 남은 만큼만 들어가요.",
  less: (n: string) => `${n} 1 내리기`,
  more: (n: string) => `${n} 1 올리기`,
  skillN: "스킬 이름",
  skillNPh: "예: 응급처치",
  skillD: "스킬로 하고 싶은 것",
  skillDPh: "예: 다친 사람을 빠르게 붕대로 감아 줘요",
  skillNote: "이 세계는 캐릭터마다 고유 스킬이 있어요. 이름과 하고 싶은 것을 적어 주세요. 효과는 GM이 나중에 붙이고, 스킬을 더 줄 수도 있어요.",
  preview: "승인되면 다른 사람에게 이렇게 보여요",
  previewAuto: "다른 사람에게 이렇게 보여요",
  okAppr: "이 세계는 GM 승인이 필요해요. 만들면 GM이 확인한 뒤 들어갈 수 있어요.",
  okAuto: "이 세계는 바로 참여해요.",
  okGm: "GM과 공동 GM의 캐릭터는 승인 없이 바로 참여해요.",
  okLock: "만든 뒤에는 이름과 스탯을 바꿀 수 없어요. 사진과 프로필 칸은 언제든 고칠 수 있어요.",
  okSkill: "스킬 효과는 GM이 나중에 붙여요. 붙이기 전에는 스킬을 쓸 수 없어요.",
  okTrait: "이 세계는 특성 포인트가 없어서 특성은 모두 1에서 시작해요.",
  restart: "처음부터 다시",
  restartAsk: "처음부터 다시 만들까요?",
  restartBody: "임시 저장된 내용이 모두 지워져요.",
  restarted: "임시 저장을 지웠어요",
  prev: "이전",
  next: "다음",
  submit: { need: "만들고 승인 신청", auto: "만들고 참여하기", redo: "다시 신청하기" },
  stepWhy: (i: number, t: string) => `${i}단계: ${t}`,
  whyText: (w: NonNullable<StepWhy>): string => {
    switch (w.k) {
      case "name":
        return "캐릭터 이름을 써 주세요";
      case "taken":
        return "이 세계에 같은 이름의 캐릭터가 있어요";
      case "skill_n":
        return "스킬 이름을 써 주세요";
      case "skill_d":
        return "스킬로 하고 싶은 것을 써 주세요";
      case "left":
        return `점수가 ${w.n} 남았어요 — 다 나눠야 해요`;
      case "over":
        return `점수가 ${w.n} 넘었어요`;
      case "trait_left":
        return `특성 포인트가 ${w.n} 남았어요 — 다 나눠야 해요`;
    }
  },
  madeWait: (n: string) => `${withJosa(n, "을/를")} 만들었어요 · GM 승인을 기다려요`,
  madeOk: (n: string) => `${withJosa(n, "으로/로")} 참여했어요`,
  fieldBad: { name: "이름을 다시 봐 주세요", pic: "사진을 다시 골라 주세요", profile: "프로필 칸을 다시 봐 주세요", stats: "주스탯 점수를 다시 봐 주세요", traits: "특성 포인트를 다시 봐 주세요", skill: "스킬 칸을 다시 봐 주세요" } as Record<string, string>,
  rulesMoved: "그사이 GM이 캐릭터 규칙을 바꿨어요 · 다시 확인해 주세요",

  /* 입장 주의사항 창 */
  warnTitle: "입장 주의사항",
  warnLead: (n: string) => `"${n}"에 처음 들어가기 전에 GM이 남긴 주의사항이에요.`,
  warnTick: "다 읽었어요",
  warnGo: "계속",

  /* 보기 */
  tabs: { pf: "프로필", stat: "스탯", skill: "스킬" },
  owner: (n: string | null) => (n === null ? "나간 캐릭터" : `주인 · ${n}`),
  noPf: "아직 적은 프로필이 없어요.",
  noSkill: "적은 스킬이 없어요.",
  stat: "주스탯",
  trait: "특성",
  traitRest: `나머지 특성은 모두 ${R.trait.min}이에요 (${R.trait.min}~${R.trait.max})`,
  skillWait: "GM이 스킬 효과를 붙이기 전이에요 — 그때까지 스킬은 쓸 수 없어요.",
  waitMine: "GM이 확인하고 있어요. 승인되면 알림이 와요. 승인 전에는 다른 사람에게 안 보여요.",
  waitGm: (who: string) => `${who} 님이 참여를 신청했어요. 스탯 총점 · 특성 포인트는 세계 설정대로인지 확인돼 있어요.`,
  redoMine: "고쳐서 다시 신청하면 이름 · 스탯도 바꿀 수 있어요(아직 승인 전이라서).",
  redoGm: (t: string) => `거절했어요 — 이유: ${t} · 주인이 고쳐서 다시 신청할 수 있어요.`,
  lockMine: "이름과 스탯은 바꿀 수 없어요. 사진 · 프로필 칸은 언제든 고쳐요.",
  edit: "프로필 고치기",
  editSave: "저장",
  edited: "프로필을 고쳤어요",
  picFit: "맞추기",
  picDrop: "사진 지우기",
  picChange: "사진 바꾸기",
  picAdd: "사진 넣기",
  picDone: { pick: "사진을 바꿨어요", fit: "사진을 맞췄어요", drop: "사진을 지웠어요 — 이름 첫 글자로 보여요" },

  /* 신청 · 승인 */
  cancel: "신청 취소",
  cancelAsk: "참여 신청을 취소할까요?",
  cancelBody: (n: string) => `만든 캐릭터 ${q(n, "이/가")} 지워져요.`,
  cancelOk: "신청 취소하기",
  canceled: "참여 신청을 취소했어요 · 캐릭터가 지워졌어요",
  approve: "승인",
  approveAsk: (n: string) => `${q(n, "을/를")} 승인할까요?`,
  approveBody: "승인하면 바로 이 세계에 참여하고, 세계 안을 읽는 사람에게 캐릭터가 보여요.",
  approved: (n: string) => `${withJosa(n, "을/를")} 승인했어요`,
  reject: "거절",
  rejectTitle: "참여 거절",
  rejectLead: (n: string) => `${q(n, "을/를")} 거절해요. 이유는 캐릭터 주인에게 보여요. 주인은 고쳐서 다시 신청하거나 신청을 취소할 수 있어요.`,
  rejectWhy: "거절하는 이유",
  rejectPh: "예: 이 세계에는 마법이 없어요. 배경을 바꿔 주세요",
  rejectGo: "거절하기",
  rejected: (n: string) => `${withJosa(n, "을/를")} 거절했어요`,
  see: "보기",
  seeOf: (n: string) => `${n} 보기`,
  rejectOf: (n: string) => `${n} 거절`,
  approveOf: (n: string) => `${n} 승인`,

  /* 소개 칸(10-5) */
  mineTab: "내 캐릭터",
  mineNone: "아직 이 세계에 내 캐릭터가 없어요.",
  draftLine: (n: string) => (n ? `만드는 중 · ${n}` : "만드는 중인 캐릭터가 있어요"),
  join: "참여하기",
  joinInvited: "수락하고 참여하기",
  resume: "이어서 만들기",
  addMore: "캐릭터 더 만들기",
  perFull: (n: number) => `이 세계는 한 사람당 캐릭터 ${n}명까지예요`,
  perLine: (n: number, max: number) => (max ? `내 캐릭터 ${n} / ${max}명` : `내 캐릭터 ${n}명`),
  needAppr: "이 세계는 GM 승인이 필요해요 — 만들면 GM이 확인한 뒤 들어갈 수 있어요.",
  waiting: "승인을 기다리고 있어요. 승인 전에는 들어갈 수 없어요.",
  rejectedNote: "GM이 참여 신청을 거절했어요.",
  apply: { wait: "승인 기다림", rejected: "거절됨", draft: "만드는 중" },
  names: (l: string[]) => l.join(" · "),
  noChar: "캐릭터 없음",
  leave: "세계에서 나가기",
  leaveTitle: (n: string) => `정말 "${n}"에서 나갈까요?`,
  leaveLines: (names: string, invite: boolean): string[] => [
    `내 캐릭터 ${withJosa(names, "이/가")} 모두 지워져요. 되돌릴 수 없어요.`,
    "가방 · 돈 · 장비 · 페어 · 유대도 같이 사라져요.",
    `지금까지 쓴 대화는 다른 사람의 기록이라 남고, 이름 옆에 "나간 캐릭터"로 보여요.`,
    invite ? "초대한 사람만 참여하는 세계라, 다시 들어오려면 초대를 받아야 해요." : "다시 참여하면 새 캐릭터를 만들어야 해요.",
  ],
  leaveWorldOnly: "다시 들어오려면 초대를 받아야 해요.",
  leaveTick: "캐릭터가 지워지는 걸 알아요",
  leaveGo: "나가기",
  left: (n: string) => `"${n}"에서 나갔어요`,

  /* GM 탭 */
  gmHead: "캐릭터 승인",
  gmNone: "승인을 기다리는 캐릭터가 없어요.",
  gmTab: (n: number) => ` · 승인 ${n}`,

  /* 세계 설정 › 캐릭터 규칙 */
  set: {
    stat: { note: `범위는 ${R.stat.min}~${R.stat.max}으로 고정이에요. 최대 ${R.stats.max}개.`, add: "주스탯 더하기", lock: "진행 중 — 캐릭터가 있어서 주스탯을 더하거나 지울 수 없어요. 이름 · 설명 · 순서는 고칠 수 있어요.", name: "주스탯 이름", desc: "설명", err: "비었거나 겹친 주스탯 이름이 있어요." },
    trait: {
      note: `범위는 ${R.trait.min}~${R.trait.max}. 최대 ${R.traits.max}개. 효과 = 특성 점수 × 1점당 값(소수도 돼요). 늘 켜져 있는 효과만 골라요.`, add: "특성 더하기", lock: "진행 중에는 특성을 더하기만 돼요. 이미 있는 특성은 지울 수 없어요.",
      none: "특성이 없어요. 없으면 캐릭터 만들기에서 특성 단계가 빠져요.", name: "특성 이름", desc: "설명", err: "비었거나 겹친 특성 이름이 있어요.",
    },
    make: {
      total: "주스탯 총점", totalNote: (n: number) => `주스탯 ${n}개 · 하나에 최소 ${R.stat.min}, 최대 ${R.stat.max} → ${n * R.stat.min} ~ ${n * R.stat.max}점`, totalLock: "진행 중 — 이미 만든 캐릭터와 점수가 달라져서 못 바꿔요.", totalErr: "총점이 주스탯 수와 안 맞아요.", fit: (n: number) => `${n}점으로 맞추기`,
      traits: "특성 시작 포인트", give: "나눌 포인트", approve: "GM 승인", approveName: { auto: "바로 참여", need: "GM 승인 필요" }, skill: "스킬",
      skillOn: "캐릭터를 만들 때 스킬 단계가 생겨요. 효과는 GM이 나중에 붙여요.", skillOff: "스킬 단계와 보기 탭이 없어요.",
      say: "스킬 출력 대사", sayPh: "예: (닉네임)이 (스킬)로 세상을 엽니다.", sayHint: "스킬을 쓰면 대화방에 이 글이 먼저 나와요. (닉네임)과 (스킬) 자리에 이름이 들어가고, 뒤의 조사(이/가 · 으로/로)는 이름에 맞게 바뀌어요. 비우면 처음 글이 나와요.",
      sayWho: "(닉네임) 넣기", saySkill: "(스킬) 넣기", saySee: "이렇게 나와요", sayWhoEx: "하늘", saySkillEx: "응급처치", sayNone: "처음 글", live: "진행 중: 특성 포인트 · 승인 · 스킬은 새로 만드는 캐릭터부터 바뀌어요.", noTraits: "특성이 하나도 없어서 특성 단계는 안 생겨요.",
    },
    pf: {
      fixed: ["사진 · 고정", "이름 · 고정"], note: `사람마다 적는 칸이에요. 최대 ${R.pf.max}개 · 한 줄은 ${L.line}자, 여러 줄은 ${L.text}자까지.`, add: "프로필 칸 더하기", lock: "진행 중에는 프로필 칸을 더하기만 돼요. 이미 채운 사람이 있어서 지울 수 없어요.", name: "칸 이름",
      one: "한 줄", multi: "여러 줄", err: "비었거나 겹친 칸 이름이 있어요.",
    },
    later: "행동 횟수 · 사망 규칙은 그 기능을 만드는 묶음에서 열려요.",
    up: (n: string) => `${n} 위로`, down: (n: string) => `${n} 아래로`, drop: (n: string) => `${n} 지우기`, del: "지우기", point: "점", unnamed: (i: number) => `${i}번째`,
  },
} as const;
