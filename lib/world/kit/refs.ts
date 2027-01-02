/** 블록이 가리키는 것의 번호(W4-② ~ W9-②) — 판에 그 정의를 같이 실으려고. 서버와 시험 플레이가 같이 써요 */
import { combatSetOf } from "../battleSet";
import { readEnemy, type EnemyDef } from "../enemies";
import { walk, type Block } from "../engine/blocks";
import { readTracker, type TrackerDef } from "../trackers";
import type { Raw } from "./raw";

/** 블록이 보여 주는 엔딩 번호(판에 그 엔딩의 이름 · 카드 글을 같이 실으려고 — W4-③) */
export function endingRefs(list: readonly Block[]): string[] {
  const out = new Set<string>();
  walk(list, (b) => {
    if (b.t === "ending" && b.v.name) out.add(b.v.name);
  });
  return [...out];
}

/** [이동] 블록이 가리키는 장소(판에 그 장소를 같이 실으려고 — W5-①) */
export function placeRefs(list: readonly Block[]): string[] {
  const out = new Set<string>();
  walk(list, (b) => {
    if (b.t === "move" && b.v.place) out.add(b.v.place);
    // 효과 "장소 열기"가 가리키는 곳(W5-② — 그 장소의 해금 플래그를 알아야 켜요)
    if (b.t === "effect") for (const e of b.v.list) if ((e as { k?: unknown }).k === "place_open" && typeof (e as { pick?: unknown }).pick === "string") out.add((e as { pick: string }).pick);
  });
  return [...out];
}

/** 블록이 주고 빼는 아이템 번호(얻기 · 잃기 · 편지에 넣은 것 — 판에 그 아이템의 정의를 같이 실으려고) */
export function itemRefs(list: readonly Block[]): string[] {
  const out = new Set<string>();
  walk(list, (b) => {
    if ((b.t === "gain" || b.t === "lose") && b.v.kind === "item" && b.v.name) out.add(b.v.name);
    if (b.t === "letter" && b.v.item) out.add(b.v.item);
  });
  return [...out];
}

/** 블록이 가르치는 레시피 번호([얻기 · 레시피] · 효과 "레시피 배우기" — W7-①) · 주는 펫([얻기 · 펫] · 효과 "펫 얻기" — W7-④) */
export function recipeRefs(list: readonly Block[]): string[] {
  const out = new Set<string>();
  walk(list, (b) => {
    if (b.t === "draw" && b.v.table) out.add(b.v.table); // 뽑기 표(W7-⑤)
    if (b.t === "gain" && (b.v.kind === "recipe" || b.v.kind === "pet" || b.v.kind === "explore" || b.v.kind === "handout") && b.v.name) out.add(b.v.name); // 탐색 표(W9-②-나) · 핸드아웃(W10-①-가)
    if (b.t === "effect") for (const e of b.v.list) if (["learn_recipe", "pet_get", "handout_get"].includes((e as { k: string }).k) && typeof (e as { pick?: unknown }).pick === "string") out.add((e as { pick: string }).pick);
  });
  return [...out];
}
/** 효과 "정보 얻기"가 가리키는 [얻기 · 정보] 블록(W10-①-가) — 목록 항목이 아니라 진입 속의 블록이라 앞에 표시를 붙여서 넘겨요 */
export const INFO_REF = "info:";
export function infoRefs(list: readonly Block[]): string[] {
  const out = new Set<string>();
  walk(list, (b) => {
    if (b.t === "effect") for (const e of b.v.list) if ((e as { k?: unknown }).k === "info_get" && typeof (e as { pick?: unknown }).pick === "string") out.add(INFO_REF + (e as { pick: string }).pick);
  });
  return [...out];
}
/** [퀘스트] 블록이 가리키는 퀘스트 번호(판에 그 퀘스트의 정의를 같이 실으려고 — W6-②) */
export function questRefs(list: readonly Block[], mode?: "give" | "done"): string[] {
  const out = new Set<string>();
  walk(list, (b) => {
    if (b.t === "quest" && b.v.quest && (!mode || b.v.mode === mode)) out.add(b.v.quest);
  });
  return [...out];
}

/** 블록이 부르는 적 번호(판에 그 적을 같이 실으려고) */
export function battleRefs(list: readonly Block[]): string[] {
  const out = new Set<string>();
  walk(list, (b) => { if (b.t === "battle") for (const f of b.v.foes) if (f.n) out.add(f.n); });
  return [...out];
}
/** 적이 나올 수 있는 판이면(블록 · 추적자) "전멸하면 깨어날 장소"도 실어요 */
export function wakeRefs(rules: unknown, foes: readonly string[]): string[] {
  const c = combatSetOf(rules);
  return c.wipe === "faint" && c.wipeTo && foes.length ? [c.wipeTo] : [];
}
export const trackersOf = (rows: readonly Raw[]): TrackerDef[] => rows.map((r) => readTracker(r.id as string, r.name as string, r.data));
export const enemiesOf = (rows: readonly Raw[]): Map<string, EnemyDef> => new Map(rows.map((r) => [r.id as string, readEnemy(r.id as string, r.name as string, r.data)]));
