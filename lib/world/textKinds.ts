/** 목록 관리의 글 가운데 물건 · 전투 · 사람 · 거점 · 기록 목록의 것(W9-②-나 · 시안 11-3 `KD`). 시스템 글은 명사형으로 끝나요. 같이 쓰는 글은 textList.ts */
import { withJosa } from "@/lib/text/josa";

const num = (n: number) => n.toLocaleString("ko-KR");
export const LK = {
  tab: {
    out: "결과 · 등급", mats: "재료", how: "만들기", table: "뽑기 표", guide: "쓰는 법", rows: "항목", cost: "비용 · 천장", text: "지문", weak: "약점 · 보상", come: "나타남", deal: "대처", can: "할 수 있는 것", talk: "대사", love: "호감도 · 선물",
    edu: "교육", shop: "상점", goal: "완수 조건", rew: "보상", rep: "반복 · 포기 · 초대", pay: "비용 · 판정", stage: "단계", grow: "성장 · 얻기", farm: "단계", care: "돌봄 · 수확", lv: "레벨마다", card: "엔딩 카드",
  },
  f: {
    /* 레시피 */
    gm: "등급", res: "성공하면", resW: "결과 아이템 (등급에서 비운 칸)", resN: "만드는 개수", g: (n: string) => `${n}이면`, own: "이 레시피의 등급 (아래로 갈수록 좋은 등급)", ownN: "등급 이름", ownP: "확률 %", ownS: "성공수치 +", ownI: "결과 아이템", gN: "만드는 개수 (등급 모두)", fail: "실패하면 나오는 것",
    mats: "재료", mat: "재료", cnt: "개수", know: "알게 되는 때", where: "만드는 곳", fac: "시설", facLv: "시설 레벨 (이상)", stat: "판정 스탯", succ: "성공수치", time: "걸리는 시간", mins: "몇 분", okT: "성공 문구", ngT: "실패 문구",
    /* 탐색 표 · 뽑기 표 */
    byTz: "시간대별 표", rows: "나오는 것", tzPick: "고칠 시간대", itemOrCat: "아이템 · 분류", min: "최소", max: "최대", ratio: "비율", autoW: "희귀도로 가중치 자동", w: "가중치", cost: "비용", costN: "값", costI: "비용 아이템", costIN: "비용 개수", ceil: "천장", ceilN: "몇 번 안에", ceilR: "이 희귀도 이상", fx: "연출",
    /* 적 · 추적자 */
    pic: "그림", hp: "체력", atk: "공격력", atkN: "라운드당 공격", inT: "나타날 때", atkT: "공격할 때 (여러 줄 중 무작위)", line: "지문", dieT: "쓰러질 때", hitE: "맞을 때 추가 효과", meetE: "마주칠 때 효과", meet1: "처음 볼 때만", spE: "특수 행동 (라운드마다 확률)",
    weak: "약점", by: "이걸로 때리면", mul: "피해 ×", drops: "처치하면 나오는 것 (줄마다 따로 굴림)", what: "무엇", pct: "확률 %", rewB: "보상 유대 (같이 싸운 캐릭터끼리)",
    inTk: "나타날 때 문구", when: "나타나는 때", chance: "확률", places: "나타나는 곳 (비우면 모든 위험 지역)", condsTk: "나타나는 조건 (모두 맞아야)", deal: "대처", foe: "싸울 때 쓰는 적", rs: "도주 판정 스탯", dice: "스탯 없이 주사위만", rv: "도주 성공수치", failRun: "도주에 실패하면", fDmg: "피해", fAil: "상태이상", fPl: "끌려가는 곳",
    chase: "쫓아오기", chN: "다음 몇 번", chU: "세는 단위",
    /* MPC */
    d: "소개", pm: "그림", pic0: "기본 그림", faces: "표정 (대사 탭 · 글 블록에서 선택)", faceN: "표정 이름", place: "있는 곳", condsM: "나타나는 조건 (모두 맞을 때만)", cShop: "상점", cGift: "선물", cEdu: "교육 · 훈련", cQuest: "퀘스트", lines: "대사", lineW: "언제", lineF: "표정", lineT: "대사",
    loveOn: "호감도", stages: "호감도 단계", stageN: "단계 이름", stageA: "필요한 호감도", likes: "좋아하는 선물", hates: "싫어하는 선물", up: "호감도 +", dn: "호감도 −", other: "그 밖의 선물", edu: "이 MPC가 여는 교육 · 훈련", eduS: "받을 수 있는 호감도", sell: "파는 물건", buy: "사는 물건", price: "가격 (비우면 기본)", stock: "재고", adj: "호감도 단계마다 가격", adjS: "단계", adjV: "± %",
    /* 퀘스트 · 교육 */
    qd: "설명", from: "주는 곳", mpc: "MPC", board: "게시판", condsQ: "받는 조건 (모두 맞아야)", goals: "완수 조건 (모두 채우면 완수)", goalK: "종류", goalX: "무엇", goalC: "수", goalT: "보일 글 (선택)", rewI: "아이템", rewC: "화폐", rewL: "호감도", rewQ: "유대 (같이 한 캐릭터끼리)", rewE: "효과", letter: "나중에 편지", letT: "편지 글", lfrom: "편지를 보낸 사람",
    rep: "받는 횟수", retake: "포기한 뒤 다시 받기", invite: "초대 허용", say: "문구", up1: "오르는 스탯", amt: "오르는 양", condsT: "기본 조건 (어느 MPC에게 받든 모두 맞아야)", item0: "아이템", itemN: "아이템 개수", chk: "판정", day: "하루 횟수",
    /* 유대 · 펫 · 키울 것 · 시설 · 엔딩 */
    at: "필요한 유대", bd: "설명", role: "전투 역할", buff: "버프 효과", petStages: "성장 단계", petN: "단계", petA: "필요한 성장 점수", petH: "그 단계의 도움", byS: "단계마다 효과 따로", petPick: "고칠 단계", atkS: "이 단계의 공격력", buffS: "이 단계의 버프 효과", feeds: "먹이", feedHp: "체력 +", feedGrow: "성장 점수 +", withN: "함께 조사 · 전투 · 탐색하면 성장 점수 +", get: "얻는 법", ss: "소환 스탯", sv: "소환 성공수치",
    hunger: "배고픔", every: "몇 시간마다", hunN: "깎이는 체력", fk: "종류", seed: "시작 아이템 (씨앗 · 새끼)", whereF: "키우는 곳", farmStages: "단계 (실제 시간)", name: "이름", hours: "시간", then: "그때 글", care: "돌봄 행동", careN: "돌봄 이름", careH: "간격", careB: "돌보면", careV: "더하는 양", hchk: "수확 판정", ymode: "수확물이 나오는 법",
    yield: "수확물", item: "아이템", failY: "판정에 실패하면", after: "수확 후", regN: "다시 자라는 횟수", prodH: "생산 간격",
    maxLv: "최대 레벨", condsF: "짓는 조건 (모두 맞아야)", who: "짓는 사람", pay: "비용 내는 곳", camps: "지을 수 있는 곳 (비우면 모든 베이스캠프)", levels: "레벨마다", lvPick: "고칠 레벨", coin: "비용 화폐", items: "비용 아이템", effF: "효과 (지어 두면 항상)", cardPic: "카드 그림", body: "카드 글",
  },
  o: {
    gm: [["world", "세계 기본"], ["none", "성공 · 실패만"], ["own", "이 레시피만 따로"]],
    know: [["start", "처음부터 앎"], ["learn", "배워야 앎"]], where: [["any", "어디서나"], ["fac", "특정 시설"]], time: [["now", "바로"], ["min", "실제 시간 (완성 알림)"]],
    cost: [["coin", "화폐"], ["item", "아이템"], ["reward", "블록 보상으로만"]],
    when: [["enter", "그 장소에 들어올 때"], ["pturn", "머무는 동안 턴마다"]], deal: [["run", "도주만"], ["fight", "싸울 수도 있음"]], fail: [["dmg", "피해"], ["ail", "상태이상"], ["drag", "다른 장소로 끌려감"]], unit: [["turn", "턴"], ["move", "장소 옮기기"]],
    pm: [["none", "없음"], ["one", "기본 1장"], ["many", "+ 표정 여러 장"]], stock: [["inf", "무제한"], ["n", "N개"], ["day", "하루마다 N개"]],
    from: [["mpc", "MPC"], ["board", "게시판"], ["block", "블록"]], goal: [["give", "건네기"], ["kill", "처치"], ["place", "장소 가기"], ["flag", "플래그"], ["roll", "판정 성공"]], rep: [["once", "한 번"], ["again", "반복"], ["daily", "하루마다"]],
    chk: [["no", "없음 (내면 바로 오름)"], ["yes", "있음"]], role: [["atk", "직접 공격"], ["buff", "버프만"], ["none", "전투 제외"]], get: [["reward", "보상 (블록 · 퀘스트)"], ["summon", "소환 판정"]], hunger: [["none", "없음"], ["turn", "턴마다"], ["hour", "실제 N시간마다"], ["day", "일차마다"]],
    fk: [["crop", "작물 (작물 칸)"], ["ani", "가축 (가축 칸)"]], careB: [["chk", "수확 판정 +"], ["amt", "수확량 +"]], ymode: [["all", "모두 나옴"], ["one", "하나만 나옴 (가중치대로)"]], failY: [["none", "없음"], ["half", "절반"]], after: [["gone", "사라짐"], ["regrow", "다시 자람"], ["prod", "N시간마다 생산"]],
    who: [["all", "누구나"], ["gm", "GM 승인"]], pay: [["inv", "내 가방"], ["box", "공동 창고"], ["both", "둘 다"]],
  },
  u: { ea: "개", min: "분", hour: "시간", time: "번", pt: "점", pct: "%", over: "점 이상" },
  none: { fail: "없음 (재료만 사라짐)", place: "어디서나", eduS: "호감도 안 봄", item: "없음", from: "퀘스트를 준 MPC", places: "장소 없음 — 장소 먼저 필요", camps: "베이스캠프 없음 — 장소 먼저 필요", face: "기본 그림", flee: "세계 설정대로" },
  /** 한 일 바로 뒤의 대사(lib/world/mpcs.ts REACTS) */
  react: { buy: "물건을 샀을 때", sell: "물건을 팔았을 때", like: "좋아하는 선물을 받았을 때", hate: "싫어하는 선물을 받았을 때", gift: "그 밖의 선물을 받았을 때", edu: "교육 · 훈련을 받았을 때" },
  add: { grade: "+ 등급 더하기", mat: "+ 재료 더하기", row: "+ 줄 더하기", line: "+ 지문 더하기", weak: "+ 약점 더하기", drop: "+ 보상 더하기", face: "+ 표정 더하기", say: "+ 대사 더하기", stage: "+ 단계 더하기", more: "+ 더하기", edu: "+ 교육 더하기", sell: "+ 파는 물건 더하기", buy: "+ 사는 물건 더하기", goal: "+ 완수 조건 더하기", love: "+ 호감도 더하기", feed: "+ 먹이 더하기", yield: "+ 수확물 더하기" },
  ph: {
    recipe: "예: 만두 빚기", okT: "예: 김이 모락모락", ngT: "예: 반죽이 다 터졌다", explore: "예: 숲 가장자리", gacha: "예: 행운 상자", enemy: "예: 그림자 환자", inT: "예: 복도 끝에서 무언가 기어 온다", dieT: "예: 검은 물이 되어 흩어진다", tracker: "예: 3층의 그것", inTk: "예: 천장에서 긁는 소리가 난다", mpc: "예: 상인 할머니",
    quest: "예: 약 배달", goalT: "예: 창고의 불 켜기", letT: "예: 약 고마웠어요. 다음에 또 들러요.", training: "예: 체력 단련", say: "예: 땀을 흠뻑 흘렸다", bond: "예: 공명", bd: "예: 협동 스킬을 쓸 수 있는 사이", pet: "예: 길고양이", farm: "예: 버섯 상자", careN: "예: 물 주기", facility: "예: 부엌", ending: "예: 탈출",
  },
  note: {
    gmWorld: "세계 설정 › 시스템별 설정 › 제작의 등급과 확률 사용. 특성(요리사 등)은 좋은 쪽으로 이동.", gmOff: "제작 등급을 끈 세계 — \"결과 아이템\" 하나만 사용. 세계 설정 › 제작에서 등급 켜기 가능.", gmSame: "같은 아이템을 골라도 가능. \"등급마다 효과 따로\"인 아이템은 나온 등급대로 효과 적용.",
    gmW2: "등급 칸을 비우면 \"결과 아이템\" 사용.",
    ownProb: "등급은 2 ~ 5개, 확률 합은 100 (세계 설정 › 제작이 확률표).", ownScore: "등급은 2 ~ 5개, 굴림이 성공수치보다 +N 이상이면 그 등급. 아래로 갈수록 커야 함 (세계 설정 › 제작이 점수 구간).", ownG: "\"등급마다 효과 따로\"인 아이템은 사용 불가 — 등급마다 다른 아이템 선택.",
    noneG: (g: string) => `"등급마다 효과 따로"인 아이템은 첫 등급(${g}) 효과 적용.`, matGone: "실패하면 재료 모두 소모.", learn: "\"레시피 배우기\" 효과(아이템 · 퀘스트 보상 · 블록)로 배움.",
    ratio: "비율은 합이 100이 아니어도 가능. 서로의 비율로 선택 (예: 5 : 3 : 2).", cat: "\"분류 전체\" 줄은 그 분류의 아이템 중 하나. 분류 안에서는 희귀도 가중치대로.", byTz: "방의 지금 시간대에 맞는 표 사용. 켜면 지금 표가 시간대마다 복사.", tzOff: "시간대를 끈 세계 — 기본 표 사용. 시간대마다의 표는 그대로 보관.",
    guide: [
      "① 이 표는 무엇이 얼마나 나오는지만 결정. 판정 · 중간 전투 · 행동 횟수는 블록 편집기에서 구성.",
      "② 진입에 [얻기] 블록을 넣고 \"무엇을 = 탐색 표\"로 이 표 선택. \"뽑는 횟수\"만큼 뽑기.",
      "③ 한 번 뽑을 때마다 비율대로 한 줄, 개수는 최소 ~ 최대 사이에서 무작위.",
      "④ 판정에 따라 다르게 주려면 [판정] 블록의 성공 · 실패 갈래에 [얻기]를 따로. 대성공 갈래에서는 \"희귀한 것이 더 잘 나오게\" 사용 가능.",
      "⑤ 중간에 전투를 넣으려면 [확률] 블록 아래에 [전투]. 행동 횟수는 진입의 \"행동 횟수 소모\"에서 설정.",
      "⑥ 대화창에는 나온 것만 표시. 표의 이름과 비율은 참여자에게 비공개. 가방이 가득 차면 \"받을 것\"에 보관.",
    ],
    autoW: "아이템 희귀도의 가중치 사용 (아이템 › 분류 · 희귀도).", autoCat: "\"분류 전체\" 줄은 그 분류의 아이템을 하나씩 넣은 것처럼 계산.", ceil: "N번 안에 고른 희귀도 이상 보장", fx: "뽑을 때 상자가 열리는 움직임", rewardOnly: "[뽑기] 블록으로만 뽑기 가능.",
    meet1: "캐릭터마다 처음 마주칠 때 한 번", spE: "라운드마다 줄마다 따로 확률 굴림.", weak: "약점은 때릴 때 쓴 스탯이나 무기 분류로 판단. 겹치면 큰 쪽 하나만 적용.",
    tkAsk: "블록 편집기의 [전투] 블록에서 적 자리에 불러내기도 가능.", chase: "도망친 뒤에도 다음 몇 번은 다시 굴림",
    mpcCond: "조건이 없으면 늘 있음. 조건이 안 맞으면 그 장소의 MPC 진입이 안 보임.", mpcTalk: "대화는 늘 가능. 상점 · 교육을 여는 때는 블록으로 결정 ([상점 열기] · [교육 열기]).", cShop: "파는 물건 · 사는 물건", cGift: "좋아하는 것 · 싫어하는 것", cEdu: "화폐나 아이템을 내고 스탯 올리기", cQuest: "이 MPC가 주는 퀘스트",
    lines: "\"평소\"와 지금 호감도 단계 · 시간대의 대사를 섞어서 말함(창을 열면 단계 · 시간대 대사부터). 처음 만났을 때의 말은 \"평소\" 대신 가장 낮은 단계에. 사고팔기 · 선물 · 교육의 대사는 그 일이 끝난 바로 뒤에 창에 표시.", loveOn: "대화 · 선물 · 퀘스트 완료로 오름. 캐릭터마다 따로.", loveOff: "MPC 호감도를 끈 세계 — 세계 설정 › 상점에서 켜기 가능.", face: "비운 표정은 기본 그림 사용.",
    edu: "교육마다의 스탯 · 비용 · 판정 · 하루 횟수는 목록 \"교육 · 훈련\"에서 설정. 호감도와 기본 조건이 모두 맞아야 받기 가능.", shop: "가격을 비우면 아이템의 기본 가격 사용. 아이템을 따로 넣은 줄이 분류 전체보다 우선. 팔 수 없는 아이템은 제외.",
    board: "게시판은 왼쪽 목록 위 [게시판]에서 추가. 여는 곳은 [게시판 열기] 블록.", quest: "조건이 안 맞으면 퀘스트는 보이되 막히고 까닭 표시.", goalT: "플래그 이름은 참여자에게 비공개 — \"보일 글\"이 대신 표시.", letter: "완수한 다음 날 편지 도착", retake: "포기는 늘 가능", invite: "받은 캐릭터가 다른 캐릭터를 초대. 초대받은 사람도 완수하면 보상 받기.",
    edu1: "MPC마다 다른 호감도 조건은 MPC › 교육에서 설정.", eduAct: "할 때마다 행동 횟수 \"훈련\"도 하나 소모.", bond: "협동 스킬의 \"쓸 수 있는 유대\"에 이 수치 사용.",
    petGrow: "성장 점수는 0에서 시작 — 먹이의 \"성장 점수 +\"와 함께하는 조사 · 전투 · 탐색으로 오름. 적은 점수에 닿으면 그 단계로 성장 (첫 단계는 0).",
    pet: "캐릭터당 한 마리. 버프를 받을 사람은 플레이어가 같은 방 캐릭터 중에서 선택 (기본은 주인).", byS: "성장 단계마다 공격력 · 버프 효과를 다르게. 켜면 기본 탭의 값이 단계마다 복사.", byS1: "성장 점수가 그 단계에 닿으면 그 단계의 값 사용. 첫 단계에 못 미치면 기본 탭의 값.", byS0: "성장 단계 하나 이상 필요.", byS2: "전투 역할이 \"전투 제외\"라 단계마다 넣을 효과 없음.",
    hunger: "체력이 0이 되면 펫이 떠남. 먹이로 회복.",
    grow: "방치해도 시들지 않음. 마지막 단계가 되면 수확 알림.", yOne: "수확할 때마다 가중치대로 한 줄 선택. 개수는 최소 ~ 최대 사이에서 무작위.", care: "물 주기 · 먹이 주기 같은 행동", hchk: "스탯으로 판정",
    fac: "안 맞으면 시설은 보이되 [짓기]가 막히고 까닭 표시.", lv: "이 시설의 창을 여는 진입(종류 \"시설\")은 시설을 짓기 전까지 저절로 잠김. 레벨 2 이상이 필요한 것은 그쪽 조건에 \"시설 레벨\" 추가.", payOff: "공동 창고를 끈 세계 — 늘 내 가방에서 냄.",
    ending: "블록의 [엔딩]으로 표시. 안 본 엔딩은 참여자에게 이름도 그림도 비공개.", stageGone: "호감도 단계 확인 필요",
    sysOff: (n: string) => `${withJosa(n, "을/를")} 끈 세계 — 적어 두면 켰을 때 적용.`,
  },
  sys: { shop: "상점 시스템", growth: "성장 시스템", quest: "퀘스트 시스템", bond: "유대 시스템", letter: "편지 시스템", base: "거점 시스템", ailment: "상태이상 시스템", battle: "전투 시스템" },
  why: { sum: (n: number) => `확률의 합이 100이 아님 (지금 ${num(n)}%)`, steps: "아래로 갈수록 커야 함", byG: (n: string) => `"${n}" — 등급마다 효과가 다른 아이템은 사용 불가`, res: "결과 아이템 하나 이상 필요", feed: (i: number) => `${num(i)}번째 줄 — 체력이나 성장 중 하나는 필요`, bond: (n: number) => `유대 단계는 ${num(n)}개까지` },
  lv: (i: number) => `${num(i)}레벨`,
  stageOf: (i: number, n: string) => `${num(i)} · ${n || "이름 없음"}`,
  /* 조건 줄 */
  cond: {
    add: "+ 조건 더하기", none: "조건 없음 — 늘 맞음", what: "무엇", name: "이름", st: "상태", cmp: "비교", val: "값", at: "어느 베이스캠프", here: "이 방의 장소", room: "같은 방의 누구와든 (유대)", love: (n: string) => `${n} (호감도)`, anyPet: "아무 펫이나", off: "꺼진 시스템 — 늘 안 맞음", line: "조건",
    kinds: { flag: "플래그", day: "일차", tz: "시간대", place: "방이 있는 장소", room: "대화방 인원", fac: "시설 레벨", item: "아이템 보유", coin: "화폐", stat: "스탯", bar: "상태스탯", bond: "유대 · 호감도", quest: "퀘스트 상태", end: "본 엔딩", trait: "특성", pet: "펫" },
    states: { on: "켜짐", off: "꺼짐", none: "안 받음", got: "받음", done: "완료", has: "있음", no: "없음" }, cmps: { ge: "이상", eq: "같음", le: "이하" }, dayU: "일차", person: "명",
  },
  parts: { add: "+ 조각 더하기", plus: "더하기", minus: "빼기", sign: "더하기 · 빼기", how: "수치의 꼴", num: "숫자", dice: "주사위", v: "숫자", n: "몇 개", m: "몇 면", del: "이 조각 빼기" },
  pv: {
    where: { recipe: "시스템창 › 제작", explore: "블록 [얻기 · 탐색 표]", gacha: "시스템창 › 뽑기", enemy: "전투 카드", tracker: "추적자 등장", mpc: "대화 · 상점", quest: "시스템창 › 퀘스트", training: "MPC › 교육", bond_stage: "유대", pet: "시스템창 › 펫", farm: "시스템창 › 키우기", facility: "거점", ending: "도감 › 엔딩" },
    x: (n: string, c: unknown) => `${n} ×${String(c)}`, ok: "성공하면", ng: "실패하면", ngNone: "재료만 사라짐", ngSome: (n: string) => `${n} (재료는 사라짐)`, mats: "재료", roll: "판정", rollOf: (s: string, v: unknown) => `${s ? `${s} · ` : ""}성공수치 ${String(v)}`, time: "시간", now: "바로", mins: (n: unknown) => `${String(n)}분`,
    byRar: "희귀도대로", one: " · 그중 하나", cost: "비용", reward: "블록 보상으로만", ceil: "천장", ceilOf: (n: unknown, r: string) => `${String(n)}번 안에 ${r} 이상`, hp: "체력", atk: "공격", atkOf: (a: string, n: unknown) => `${a} × ${String(n)}번`, hit: "맞으면", weak: "약점", drops: "처치하면", noIn: "(나타날 때 지문 없음)", foes: "적",
    come: "나타나는 때", deal: "대처", run: (s: string, v: unknown) => `도주만 · ${s ? `${s} ` : ""}${String(v)}`, fight: (n: string) => `도주 또는 전투 (${n})`, fail: "도주에 실패하면", places: "나타나는 곳", anyDanger: "모든 위험 지역", noSay: "(문구 없음)", noTalk: "(평소 대사 없음)", place: "있는 곳", conds: "나타나는 조건", love: (l: string) => `호감도 ${l}`, eduOf: (n: string) => `교육 · ${n}`, over: (n: string) => `호감도 "${n}" 이상`, perItem: "아이템마다 기본 가격", left: (k: string, n: unknown) => (k === "n" ? ` (${String(n)}개)` : k === "day" ? ` (하루 ${String(n)}개)` : ""), more: (n: number) => `그 밖에 ${num(n)}줄`, moreK: "…",
    take: "받는 조건", goal: "완수 조건", rew: "보상", invite: "초대 가능", loveUp: (n: string, v: unknown) => `${n} 호감도 +${String(v)}`, bondUp: (v: unknown) => `유대 +${String(v)}`, up: "오르는 것", chk: "판정", day: "하루", dayOf: (n: unknown) => `${String(n)}번 · 행동 횟수 "훈련" 1`, base: "기본 조건", at: "필요한 유대", atOf: (n: unknown) => `${String(n)} 이상`,
    battle: "전투", role: { atk: (a: string) => `직접 공격 ${a}`, buff: (e: string) => `버프 · ${e}`, none: "전투 제외" }, grow: "성장", stage: (n: string) => `${n} 단계`, feeds: "먹이", hunger: "배고픔", seed: "심는 것", young: "들이는 것", crop: "작물 칸", ani: "가축 칸", stages: "단계", hour: (n: string, h: unknown) => `${n} ${String(h)}시간`, harvest: "수확", harvest1: "수확 (하나만)", range: (n: string, a: unknown, b: unknown) => `${n} ${a === b ? String(a) : `${String(a)} ~ ${String(b)}`}`,
    build: "짓는 조건", max: (n: unknown) => `최대 ${String(n)}레벨`, lvOf: (c: string, e: string) => `비용 ${c} · ${e}`, seen: "본 엔딩", draw: "한 번 뽑아 보기", drawTz: (n: string) => `한 번 뽑아 보기 · ${n}`, got: (n: string, c: number) => `[얻기] 찾은 것 — ${n} ${num(c)}개`, gotNone: "나오는 것 없음", ofCat: (n: string) => `${n} 분류 중 하나`, sim: "미리보기에서만 뽑는 흉내",
  },
  cfg: {
    quest: "게시판", bond_stage: "유대 설정", boardN: "게시판 이름", m: "보일 퀘스트", ms: { gm: "GM이 건 것만", rand: "무작위로 바뀜" }, c: "보이는 수", h: "바뀌는 시간", addBoard: "+ 게시판 더하기", newBoard: (n: number) => `새 게시판 ${num(n)}`, rand: (c: unknown, h: unknown) => `무작위 ${String(c)}개 · ${String(h)}시간마다`,
    boardSay: "어느 퀘스트를 걸지는 퀘스트마다 \"주는 곳 = 게시판\"에서 결정. \"무작위로 바뀜\"은 건 퀘스트 가운데 정한 수만큼 정한 시간마다 바뀌어 표시. 퀘스트가 걸린 게시판은 빼기 불가 — [빼기]를 누르면 걸린 퀘스트 표시.", noBoard: "게시판 없음",
    bondN: "유대 이름", bondPh: "예: 각인", max: "범위 (0 ~ N)", upChk: "같이 판정하면", upBat: "같이 전투하면", upHeal: "회복해 주면", bondSay: "상대마다 따로 쌓임. 블록의 [효과](유대 ±)로도 변경 가능.", range: "범위", ups: "오르는 양", upsOf: (a: unknown, b: unknown, c: unknown) => `판정 +${String(a)} · 전투 +${String(b)} · 회복 +${String(c)}`,
  },
} as const;
