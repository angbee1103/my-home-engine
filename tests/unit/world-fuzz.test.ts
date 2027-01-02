import { describe, expect, it } from "vitest";
import { BLOCKS_LATER, BLOCKS_ON, BLOCK_KINDS, readBlocks, walk, type BlockKind } from "@/lib/world/engine/blocks";
import { MAKERS, countBlocks, makeFlow, smaller, type RawBlock } from "../world/fuzz/gen";
import { Broken, NO_PRESSER, runSeed, shrink, type RunOut } from "../world/fuzz/sim";

/**
 * 블록 무작위 조합 시험(28 문서 8-3 · D11-review-4 2장) — 씨앗마다 블록 흐름을 무작위로 만들어 메모리 엔진에서 끝까지 돌려요.
 *
 * - 빠른 판: 올릴 때마다(`npm run check`) FAST개. 긴 판: `npm run test:fuzz`(수천 개 — 묶음 끝 · 엔진을 고친 뒤).
 * - 떨어지면 **씨앗 · 깨진 것 · 가장 짧게 줄인 흐름**을 적어요 → 그 흐름을 블록 연습실이나 고정 시험으로 옮겨 다시 안 생기게 해요.
 * - 같은 씨앗을 다시 돌리려면: FUZZ_SEED=씨앗 FUZZ_N=1 npx vitest run tests/unit/world-fuzz.test.ts
 */
const FAST = 2400;
const N = Number(process.env.FUZZ_N ?? FAST);
const FROM = Number(process.env.FUZZ_SEED ?? 1);

/**
 * 사람만으로는 못 끝내는 기다림 가운데 **설계대로인 것**(D11-review-4 4장): 누른 캐릭터가 없는 흐름(GM이 시스템으로 누름 · 제한시간의 "끝나면" 갈래인데 시작한 캐릭터가 방에 없음)이
 * 사람의 답을 기다리는데 그 방에 행동할 수 있는 캐릭터가 하나도 없을 때 — GM의 [강제로 끝내기]가 길이에요(GM 화면의 "진행 중 · ○○").
 * 누른 캐릭터가 있는 흐름은 그 캐릭터가 늘 답할 수 있어야 해요 — 그런 흐름의 막다른 기다림이 나오면 떨어져요.
 */
const deadEndOk = (what: string) => what.endsWith(NO_PRESSER);

type Fail = { seed: number; code: string; msg: string; min: RawBlock[] };
function play(seed: number): RunOut | Fail {
  const flow = makeFlow(seed, { time: seed % 3 === 0 });
  const o = { mutate: seed % 2 === 0 };
  try {
    return runSeed(seed, flow.data, o);
  } catch (e) {
    if (!(e instanceof Broken)) throw e;
    const { blocks, ...rest } = flow.data;
    return { seed, code: e.code, msg: e.message, min: shrink(seed, blocks, rest, o, e.code, smaller) };
  }
}
const show = (f: Fail) => `씨앗 ${f.seed} · ${f.msg}\n  가장 짧게 줄인 흐름(블록 ${countBlocks(f.min)}개): ${JSON.stringify(f.min)}`;

describe("블록 무작위 조합", () => {
  it("만드는 쪽: 블록 27종 모두 만드는 법이 있어요 · 같은 씨앗이면 같은 흐름", () => {
    expect(Object.keys(MAKERS).sort()).toEqual([...BLOCK_KINDS].sort());
    expect(JSON.stringify(makeFlow(77))).toBe(JSON.stringify(makeFlow(77)));
    // 만든 날것이 읽는 문을 그대로 지나요(블록이 떨어져 나가지 않음)
    for (let s = 1; s <= 40; s++) {
      const f = makeFlow(s);
      expect(countBlocks(f.data.blocks), `씨앗 ${s}`).toBe(f.n);
      let n = 0;
      walk(readBlocks(f.data.blocks), () => void n++);
      expect(n, `씨앗 ${s} — 읽는 문을 지난 블록 수`).toBe(f.n);
    }
  });

  it(`씨앗 ${FROM} ~ ${FROM + N - 1}: 언젠가는 끝나요 · 잠금이 풀려요 · 오류가 없어요 · 판의 모양이 맞아요 · 겉에 비밀이 없어요`, () => {
    const fails: Fail[] = [];
    const kinds = new Map<BlockKind, number>();
    const seen = new Set<string>();
    const dead = new Map<string, number[]>();
    let steps = 0;
    for (let seed = FROM; seed < FROM + N; seed++) {
      const got = play(seed);
      walk(readBlocks(makeFlow(seed, { time: seed % 3 === 0 }).data.blocks), (b) => void kinds.set(b.t, (kinds.get(b.t) ?? 0) + 1));
      if ("code" in got) {
        fails.push(got);
        if (fails.length >= 5) break;
        continue;
      }
      steps += got.steps;
      for (const k of got.sim.seen) seen.add(k);
      for (const d of got.sim.deadEnds) dead.set(d, [...(dead.get(d) ?? []), seed]);
    }
    expect(fails.map(show).join("\n\n"), "떨어진 씨앗").toBe("");
    // 사람만으로는 못 끝내는 기다림 — 설계대로인 것만
    const odd = [...dead].filter(([k]) => !deadEndOk(k)).map(([k, s]) => `${k} (씨앗 ${s.slice(0, 5).join(" · ")})`);
    expect(odd, "막다른 기다림").toEqual([]);
    if (N < FAST) return;
    // 빠짐 검사(28 문서 8-3 "빠지는 블록 · 조합이 없는지") — 도는 블록 전부 · 지나가는 블록 전부가 흐름에 나왔고, 기다림과 카드의 끝 모양을 모두 밟았어요
    for (const k of [...BLOCKS_ON, ...BLOCKS_LATER]) expect(kinds.get(k) ?? 0, `블록 ${k}`).toBeGreaterThan(0);
    const must = [
      "wait:choice:presser", "wait:choice:major", "wait:roll:each", "wait:roll:picked", "wait:roll:coop", "wait:pick", "wait:vote", "wait:vote:gm", "wait:puzzle", "timer:on",
      "choice:done", "choice:time", "choice:void", "judge:done", "judge:void", "item:done", "item:void", "vote:done", "vote:void", "puzzle:ok", "puzzle:fail", "puzzle:void", "timer:stop", "timer:end", "timer:void",
      // [이동](W5-①): 떼어 보낼 사람 기다림 · 그 카드의 끝 모양 · 방째 · 갈라짐
      "wait:send", "send:done", "send:void", "move:room", "move:split",
      // 지역(W5-②): 지역을 고르면 처음 장소로
      "move:area",
      // 시간대 · 행동 횟수(W5-③-가 — 세 씨앗에 하나는 진입에 시간대 칸 · 행동 횟수 소모를 붙여요)
      "dex:info", "dex:handout", "dex:enemy", "dex:tracker", "tz", "act", "act:lost", "act:back", "act:zero",
      // 상점 · 호감도 · 선물(W6-①): MPC 카드 · 호감도가 바뀜
      "mpc:card", "favor",
      // 퀘스트 · 게시판(W6-②): 받음 · 완료 카드 · 게시판 카드 · 진행도가 채워짐
      "quest:got", "quest:done", "board:card", "q:got", "q:done", "q:prog",
      // 레시피(W7-①): 배운 레시피
      "know",
      // 시설(W7-②): 시설 진입의 끝에 시설 카드
      "base:card",
      // 편지(W7-③): 바로 · 나중에 · 물건 · 퀘스트 보상
      "letter:now", "letter:way", "letter:item", "letter:quest", "gauge:zero", "pet", "pet:gone", "pet:kept",
      // 유대 · 뽑기(W7-⑤): 오른 유대 · 협동 스킬이 열릴 만큼 · 뽑기 결과와 열린 카드 · 쌓인 천장
      "bond", "bond:coop", "gacha:done", "gacha:open", "pity",
      // 탐색 표(W9-②-나): 나온 것이 있음
      "explore:got",
      // 효과 규칙(W7-⑥): 흐름 끝에 줄어든 턴 · 기다리는 동안의 턴 효과 · 다음 2번 · 한 번 남은 것 · 일차로 끝나는 것
      "fx:turn", "fx:turn:wait", "fx:next2", "fx:next", "fx:story",
      // 전투(W8-①): 라운드 · 멈춤 · 세 가지 끝 · 카드의 끝 모양 · 쏘기와 타격 · 최대와 빗나감 · 크리티컬 · 사망 · 도주 · 회복 · 안 냄 · 마주침 · 라운드마다 턴
      "wait:battle", "battle:round", "battle:next", "battle:paused", "battle:win", "battle:lose", "battle:flee", "battle:done", "battle:over", "battle:void", "battle:shot", "battle:strike", "battle:best", "battle:miss", "battle:crit", "battle:dead", "battle:fled", "battle:heal", "battle:late", "battle:meet", "battle:turn",
      // 추적자 · 드롭(W8-②-가): 저절로 나타남 · 도주 판정의 두 끝 · 중단 · 따라붙음 · 쉬는 굴림 · 드롭
      "hunt:come", "wait:hunt", "hunt:flee", "hunt:lose", "hunt:done", "hunt:void", "hunt:chase", "hunt:rest", "battle:drop",
      // 상태이상 · 스킬 · 펫 · 부활(W8-①-나)
      "ail", "ail:stack", "ail:tick", "battle:skill", "battle:pet", "battle:petHit", "battle:counter", "battle:cover", "battle:dodge", "battle:revive", "battle:foeAil", "battle:foeStun",
      // 협동 스킬(W8-③-가): 나감 · 불발 · 세 명 이상
      "battle:coop", "battle:coopNo", "battle:coop3",
      // 변이 · 광기 · 도달 문구(W8-②-나): 변이함 · 증상의 세 기간 · 문구 · 신청 카드의 끝 모양 · 변이 전투와 그 세 끝
      "mut", "mad:turn", "mad:hour", "mad:cure", "reach", "wait:mutask", "mutask:done", "mutask:none", "mutask:cancel", "mutask:void", "mut:battle", "mut:win", "mut:lose", "mut:flee",
      // 대련(W8-③-나): 신청 카드의 끝 모양 · 두 가지 체력 · 이기고 비김 · 끝난 까닭 · 걸린 것 · 쏘기와 스킬과 반격
      // 부활 버튼(8단계 뒤 검토): 기다리는 흐름이 있는 방에서 · 제한시간만 도는 방에서 / 비용이 물건인 스킬: 전투에서 · 대련에서
      "revive:wait", "revive:idle", "battle:skillItem", "spar:skillItem",
      "wait:sparask", "sparask:on", "sparask:no", "sparask:cancel", "sparask:void", "sparask:end", "spar:real", "spar:virt", "spar:win", "spar:draw", "spar:next", "spar:paused", "spar:yield", "spar:none", "spar:turns", "spar:faint", "spar:both", "spar:dead", "spar:mut", "spar:take", "spar:back", "spar:shot", "spar:skill", "spar:counter",
    ];
    expect(must.filter((k) => !seen.has(k)), "못 밟은 기다림 · 끝 모양").toEqual([]);
    expect(steps).toBeGreaterThan(N * 3);
  }, Math.max(20_000, N * 5));

  it("같은 씨앗이면 같은 결과(줄 · 걸음 수)", () => {
    const a = play(FROM + 3);
    const b = play(FROM + 3);
    if ("code" in a || "code" in b) return; // 위 시험이 알려요
    expect(JSON.stringify(a.sim.log)).toBe(JSON.stringify(b.sim.log));
    expect(a.steps).toBe(b.steps);
  });
});
