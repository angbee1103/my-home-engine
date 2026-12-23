/**
 * 편지 · 통신 · 성장의 연습 재료(W7-③ · D11-W7-3 7장) — [장소 연습실 열기]가 다른 연습 것과 같이 놓아요(labPlaces.ts). 이름은 지어낸 것이에요.
 * - 편지 진입 셋: 바로(물건 · 개수 주사위) · 한 시간 뒤 · 다음 아침 9시에 / 퀘스트 하나: 완료하면 다음 날 아침에 편지(보낸 MPC를 따로 고름)
 * - 훈련 진입 둘: 판정 없이 · 판정이 있고 실패하면 안 오름(다른 장소에 하나씩 — 성장창의 "훈련하는 곳"에 떠요)
 * - 무전기 · 배터리: 세계 설정 › 통신에서 "아이템이 있을 때" · "보낼 때마다 아이템"을 골라 써 봐요(처음 값은 언제나 · 제한 없음)
 */
type Raw = Record<string, unknown>;
type Ids = { item: (k: "candy" | "band" | "handy" | "cell") => string; mpc: (k: "gran" | "medic") => string; board: string; stat: string; look: string };
const up = (id: string, stat: string) => ({ id, t: "effect", v: { list: [{ k: "stat", pick: stat, tg: "me", parts: [{ sign: 1, kind: "num", v: 1 }], min: null, max: null, unit: "n", dur: "perm", cond: "none" }], who: "presser" } });

export const LAB_CELLS = 5;
/** p = 블록 번호 앞에 붙는 글(세계마다 다르게) */
export function labLetterEntries(x: Ids, p: string): { key: string; place: "market" | "rest" | "yard"; name: string; kind: "act"; data: Raw }[] {
  const b = (k: string) => `${p}${k}`;
  return [
    { key: "mail-now", place: "market", name: "할머니께 안부를 전한다", kind: "act", data: { blocks: [{ id: b("ln"), t: "letter", v: { from: x.mpc("gran"), body: "안부 고맙구나. 사탕 몇 알 넣었으니 나눠 먹으렴.", item: x.item("candy"), icnt: "1d3", wait: 0, to: "presser" } }] } },
    { key: "mail-hour", place: "market", name: "의사에게 약을 부탁한다", kind: "act", data: { blocks: [{ id: b("lh-t"), t: "text", v: { body: [{ t: "의사가 고개를 끄덕였다. 준비되면 편지로 알려 준다고 한다." }], to: "presser" } }, { id: b("lh"), t: "letter", v: { from: x.mpc("medic"), body: "부탁한 붕대 보냅니다. 덧나지 않게 잘 갈아 주세요.", item: x.item("band"), icnt: 1, wait: 1, to: "presser" } }] } },
    { key: "mail-morning", place: "yard", name: "아침 소식을 부탁한다", kind: "act", data: { blocks: [{ id: b("lm"), t: "letter", v: { from: x.mpc("gran"), body: "일어났니? 오늘은 바람이 차니 단단히 입으렴.", by: "at", at: "09:00", to: "room" } }] } },
    { key: "radio-kit", place: "market", name: "무전기와 배터리를 챙긴다", kind: "act", data: { blocks: [{ id: b("rk"), t: "gain", v: { kind: "item", name: x.item("handy"), cnt: 1, to: "presser" } }, { id: b("rk-c"), t: "gain", v: { kind: "item", name: x.item("cell"), cnt: LAB_CELLS, to: "presser" } }] } },
    { key: "train-run", place: "rest", name: "쉼터 앞을 달린다", kind: "act", data: { act: "train", actN: 1, blocks: [{ id: b("tr-t"), t: "text", v: { body: [{ t: "숨이 턱까지 찼다." }], to: "presser" } }, up(b("tr"), x.stat)] } },
    {
      key: "train-aim", place: "market", name: "눈썰미를 기른다", kind: "act",
      data: { act: "train", actN: 1, blocks: [{ id: b("tm"), t: "roll", v: { kind: "search", stat: x.look, dc: 8, who: "presser" }, br: [{ k: "ok", ch: [up(b("tm-u"), x.look)] }, { k: "fail", ch: [{ id: b("tm-n"), t: "text", v: { body: [{ t: "눈이 침침하다. 오늘은 여기까지." }], to: "presser" } }] }] }] },
    },
  ];
}
export const labLetterQuest = (x: Pick<Ids, "item" | "mpc" | "board">): { name: string; data: Raw } => ({
  name: "사탕 한 알의 답장",
  data: { d: "익명의 쪽지 — 단것이 그립다고 적혀 있다.", from: "board", board: x.board, goals: [{ k: "give", x: x.item("candy"), c: 1 }], rewC: 5, letter: true, letT: "덕분에 하루가 달콤했어요. 고마워요.", lfrom: x.mpc("gran"), rep: "again" },
});
