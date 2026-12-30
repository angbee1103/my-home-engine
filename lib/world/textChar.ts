/**
 * 캐릭터 화면 글(W1-③) — 시안 10-7/8 · 10-5/6 · 11-1 캐릭터 규칙의 글 그대로. 시안에 없어 이 묶음이 정한 글은 D11-W1-3 5장에 적었어요.
 * 조사는 lib/text/josa.ts 하나로만. 숫자는 limits에서.
 */
import type { StepWhy } from "./char";
import type { CharState, CharStep, TraitMode } from "./keys";
import { CHAR_LIMITS as L, RULE_LIMITS as R } from "./limits";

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
  auto: "바꾸면 자동 임시 저장",
  saving: "저장하는 중…",
  saved: "임시 저장됨",
  saveFailed: "임시 저장 실패 · 잠시 후 자동 재시도",
  saveNote: `이 세계에 하나만 임시 저장. 다 만들거나 "처음부터 다시"를 누르면 삭제.`,
  redoNote: "고치던 내용도 자동 임시 저장. 이름 · 스탯도 변경 가능(승인 전).",
  whyShort: (t: string) => `이유: ${t}`,
  why: (t: string) => `GM이 거절 — 이유: ${t}`,
  pic: "사진",
  picHint: "사진이 없으면 이름 첫 글자로 표시. [맞추기]로 보이는 곳과 크기 조절. 투명한 부분은 바탕이 비침.",
  picAlt: (n: string) => `${n} 사진`,
  picBig: (n: string) => `${n} 사진 원본 보기`,
  name: "이름",
  namePh: "캐릭터 이름",
  pfNote: "GM이 이 세계에 추가한 칸. 비워 두기 가능.",
  statLeft: "남은 점수",
  statHead: (total: number) => `총점 ${total} · 한 스탯 ${R.stat.min}~${R.stat.max}`,
  statNote: "주스탯은 만든 뒤 변경 불가.",
  traitLeft: "남은 포인트",
  traitHead: (n: number) => `특성 포인트 ${n} · 모두 ${R.trait.min}에서 시작 (${R.trait.min}~${R.trait.max})`,
  scoreOf: (n: string) => `${n} 점수`,
  typeNote: "숫자를 눌러 직접 입력 가능. 남은 것보다 많이 적으면 남은 만큼만 적용.",
  less: (n: string) => `${n} 1 내리기`,
  more: (n: string) => `${n} 1 올리기`,
  skillN: "스킬 이름",
  skillNPh: "예: 응급처치",
  skillD: "스킬로 하고 싶은 것",
  skillDPh: "예: 다친 사람을 빠르게 붕대로 감아 줘요",
  skillNote: "캐릭터마다 고유 스킬이 있는 세계. 이름과 하고 싶은 것 입력 필요. 효과는 GM이 나중에 붙이며, 스킬 추가 지급도 가능.",
  preview: "승인 후 다른 사람에게 보이는 모습",
  previewAuto: "다른 사람에게 보이는 모습",
  okAppr: "GM 승인이 필요한 세계. 만들면 GM 확인 후 입장 가능.",
  okAuto: "바로 참여하는 세계.",
  okGm: "GM과 공동 GM의 캐릭터는 승인 없이 바로 참여.",
  okLock: "만든 뒤 이름과 스탯은 변경 불가. 사진과 프로필 칸은 언제든 수정 가능.",
  okSkill: "스킬 효과는 GM이 나중에 붙임. 그 전에는 스킬 사용 불가.",
  okTrait: "특성 포인트가 없는 세계 — 특성은 모두 1에서 시작.",
  restart: "처음부터 다시",
  restartAsk: "처음부터 다시 만들기",
  restartBody: "임시 저장된 내용 모두 삭제.",
  restarted: "임시 저장 삭제 완료",
  prev: "이전",
  next: "다음",
  submit: { need: "만들고 승인 신청", auto: "만들고 참여하기", redo: "다시 신청하기" },
  stepWhy: (i: number, t: string) => `${i}단계: ${t}`,
  whyText: (w: NonNullable<StepWhy>): string => {
    switch (w.k) {
      case "name":
        return "캐릭터 이름 입력 필요";
      case "taken":
        return "이 세계에 같은 이름의 캐릭터 있음";
      case "skill_n":
        return "스킬 이름 입력 필요";
      case "skill_d":
        return "스킬로 하고 싶은 것 입력 필요";
      case "left":
        return `점수 ${w.n} 남음 — 모두 분배 필요`;
      case "over":
        return `점수 ${w.n} 초과`;
      case "trait_left":
        return `특성 포인트 ${w.n} 남음 — 모두 분배 필요`;
    }
  },
  madeWait: (n: string) => `${n} 생성 완료 · GM 승인 대기 중`,
  madeOk: (n: string) => `${n} 참여 완료`,
  fieldBad: { name: "이름 확인 필요", pic: "사진 다시 선택 필요", profile: "프로필 칸 확인 필요", stats: "주스탯 점수 확인 필요", traits: "특성 포인트 확인 필요", skill: "스킬 칸 확인 필요" } as Record<string, string>,
  rulesMoved: "그사이 GM이 캐릭터 규칙 변경 · 다시 확인 필요",

  /* 입장 주의사항 창 */
  warnTitle: "입장 주의사항",
  warnLead: (n: string) => `"${n}" 첫 입장 전 GM이 남긴 주의사항.`,
  warnTick: "모두 읽음",
  warnGo: "계속",

  /* 보기 */
  tabs: { pf: "프로필", stat: "스탯", skill: "스킬" },
  owner: (n: string | null) => (n === null ? "나간 캐릭터" : `주인 · ${n}`),
  noPf: "작성한 프로필 없음.",
  noSkill: "작성한 스킬 없음.",
  stat: "주스탯",
  trait: "특성",
  traitRest: `나머지 특성은 모두 ${R.trait.min} (${R.trait.min}~${R.trait.max})`,
  skillWait: "GM이 스킬 효과를 붙이기 전 — 그때까지 스킬 사용 불가.",
  waitMine: "GM 확인 중. 승인되면 알림 도착. 승인 전에는 다른 사람에게 표시 안 됨.",
  waitGm: (who: string) => `${who} 님의 참여 신청. 스탯 총점 · 특성 포인트는 세계 설정대로 확인 완료.`,
  redoMine: "고쳐서 다시 신청하면 이름 · 스탯도 변경 가능(승인 전).",
  redoGm: (t: string) => `거절 — 이유: ${t} · 주인이 고쳐서 다시 신청 가능.`,
  lockMine: "이름과 스탯은 변경 불가. 사진 · 프로필 칸은 언제든 수정 가능.",
  edit: "프로필 수정",
  editSave: "저장",
  edited: "프로필 수정 완료",
  picFit: "맞추기",
  picDrop: "사진 지우기",
  picChange: "사진 바꾸기",
  picAdd: "사진 넣기",
  picDone: { pick: "사진 변경 완료", fit: "사진 맞추기 완료", drop: "사진 삭제 — 이름 첫 글자로 표시" },

  /* 신청 · 승인 */
  cancel: "신청 취소",
  cancelAsk: "참여 신청 취소",
  cancelBody: (n: string) => `만든 캐릭터 "${n}" 삭제.`,
  cancelOk: "신청 취소하기",
  canceled: "참여 신청 취소 완료 · 캐릭터 삭제",
  approve: "승인",
  approveAsk: (n: string) => `"${n}" 승인`,
  approveBody: "승인하면 바로 이 세계에 참여하고, 세계 안을 읽는 사람에게 캐릭터 공개.",
  approved: (n: string) => `${n} 승인 완료`,
  reject: "거절",
  rejectTitle: "참여 거절",
  rejectLead: (n: string) => `"${n}" 거절. 이유는 캐릭터 주인에게 표시. 주인은 고쳐서 다시 신청하거나 취소 가능.`,
  rejectWhy: "거절하는 이유",
  rejectPh: "예: 이 세계에는 마법이 없어요. 배경을 바꿔 주세요",
  rejectGo: "거절하기",
  rejected: (n: string) => `${n} 거절 완료`,
  see: "보기",
  seeOf: (n: string) => `${n} 보기`,
  rejectOf: (n: string) => `${n} 거절`,
  approveOf: (n: string) => `${n} 승인`,

  /* 소개 칸(10-5) */
  mineTab: "내 캐릭터",
  mineNone: "이 세계에 내 캐릭터 없음.",
  draftLine: (n: string) => (n ? `만드는 중 · ${n}` : "만드는 중인 캐릭터 있음"),
  join: "참여하기",
  joinInvited: "수락하고 참여하기",
  resume: "이어서 만들기",
  addMore: "캐릭터 더 만들기",
  perFull: (n: number) => `한 사람당 캐릭터 ${n}명까지 가능한 세계`,
  perLine: (n: number, max: number) => (max ? `내 캐릭터 ${n} / ${max}명` : `내 캐릭터 ${n}명`),
  needAppr: "GM 승인이 필요한 세계 — 만들면 GM 확인 후 입장 가능.",
  waiting: "승인 대기 중. 승인 전에는 입장 불가.",
  rejectedNote: "GM이 참여 신청 거절.",
  apply: { wait: "승인 기다림", rejected: "거절됨", draft: "만드는 중" },
  names: (l: string[]) => l.join(" · "),
  noChar: "캐릭터 없음",
  leave: "세계에서 나가기",
  leaveTitle: (n: string) => `"${n}"에서 나가기`,
  leaveLines: (names: string, invite: boolean): string[] => [
    `내 캐릭터 ${names} 모두 삭제. 되돌리기 불가.`,
    "가방 · 돈 · 장비 · 페어 · 유대도 함께 삭제.",
    `지금까지 쓴 대화는 다른 사람의 기록이라 남고, 이름 옆에 "나간 캐릭터"로 표시.`,
    invite ? "초대한 사람만 참여하는 세계 — 다시 들어오려면 초대 필요." : "다시 참여하면 새 캐릭터 생성 필요.",
  ],
  leaveWorldOnly: "다시 들어오려면 초대 필요.",
  leaveTick: "캐릭터가 삭제되는 것을 확인함",
  leaveGo: "나가기",
  left: (n: string) => `"${n}"에서 퇴장 완료`,

  /* GM 탭 */
  gmHead: "캐릭터 승인",
  gmNone: "승인 대기 중인 캐릭터 없음.",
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
      open: "스킬 공개", openOn: "세계 안을 보는 모두에게 표시", openOff: "캐릭터 주인과 GM에게만 표시 · 대화방에서 쓴 스킬은 모두에게 표시",
      say: "스킬 출력 대사", sayPh: "예: (닉네임)이 (스킬)로 세상을 엽니다.", sayHint: "스킬을 쓰면 대화방에 이 글이 먼저 나와요. (닉네임)과 (스킬) 자리에 이름이 들어가고, 뒤의 조사(이/가 · 으로/로)는 이름에 맞게 바뀌어요. 비우면 처음 글이 나와요.",
      sayWho: "(닉네임) 넣기", saySkill: "(스킬) 넣기", saySee: "이렇게 나와요", sayWhoEx: "하늘", saySkillEx: "응급처치", sayNone: "처음 글", live: "진행 중: 특성 포인트 · 승인 · 스킬 단계는 새로 만드는 캐릭터부터 바뀌어요.", noTraits: "특성이 하나도 없어서 특성 단계는 안 생겨요.",
    },
    pf: {
      fixed: ["사진 · 고정", "이름 · 고정"], note: `사람마다 적는 칸이에요. 최대 ${R.pf.max}개 · 한 줄은 ${L.line}자, 여러 줄은 ${L.text}자까지.`, add: "프로필 칸 더하기", lock: "진행 중에는 프로필 칸을 더하기만 돼요. 이미 채운 사람이 있어서 지울 수 없어요.", name: "칸 이름",
      one: "한 줄", multi: "여러 줄", err: "비었거나 겹친 칸 이름이 있어요.",
    },
    later: "행동 횟수 · 사망 규칙은 그 기능을 만드는 묶음에서 열려요.",
    up: (n: string) => `${n} 위로`, down: (n: string) => `${n} 아래로`, drop: (n: string) => `${n} 지우기`, del: "지우기", point: "점", unnamed: (i: number) => `${i}번째`,
  },
} as const;
