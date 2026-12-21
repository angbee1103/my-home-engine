/** 세계 목록 · 소개 칸의 "무엇을 보여 줄까"(시안 10-5의 tabOf · tagsOf · acts) — 화면과 따로 떼어 시험해요 */
import { memberish } from "@/lib/auth/can";
import type { Viewer } from "@/lib/auth/types";
import type { BoardView } from "@/lib/config/keys";
import { gmSide, watchWorld, worldCan, type WorldAnswer, type WorldTarget } from "./can";
import { STATUS_NAME, WT } from "./text";
import { CT } from "./textChar";
import { PT } from "./textPlay";
import type { WorldCard, WorldDetail } from "./types";

export const LIST_TABS = ["mine", "look", "done"] as const;
export type ListTab = (typeof LIST_TABS)[number];
export const isListTab = (x: string | null): x is ListTab => (LIST_TABS as readonly string[]).includes(x ?? "");

/** 이 세계가 놓이는 탭: 완결은 늘 완결 · 이어진 세계(참여를 신청해 둔 세계도)는 내 세계 · 그 밖은 둘러보기 */
export const tabOf = (w: Pick<WorldCard, "status" | "seat" | "apply">): ListTab => (w.status === "done" ? "done" : w.seat || w.apply === "wait" || w.apply === "rejected" ? "mine" : "look");

/** 찾기: 이름 · 한 줄 소개 · GM */
export function matches(w: Pick<WorldCard, "name" | "one" | "gm">, q: string): boolean {
  const k = q.trim().toLowerCase();
  return !k || [w.name, w.one, w.gm ?? ""].some((x) => x.toLowerCase().includes(k));
}

export type Tag = { t: string; tone: "" | "ok" | "gm" | "me" };
const target = (w: WorldCard, view: BoardView): WorldTarget => ({ status: w.status, seat: w.seat, spec: w.spec, join: w.join, board_view: view });

/** 구경할 수 있나(게시판을 못 보는 사람에게는 boardView를 "co"로 — 좁은 쪽) */
export const canWatch = (v: Viewer, w: WorldCard, view: BoardView): boolean => watchWorld(v, target(w, view));

export function tagsOf(v: Viewer, w: WorldCard, view: BoardView): Tag[] {
  const out: Tag[] = [{ t: STATUS_NAME[w.status], tone: w.status === "live" ? "ok" : w.status === "prep" ? "gm" : "" }];
  if (w.seat) out.push({ t: WT.tag[w.seat], tone: w.seat === "gm" || w.seat === "cogm" ? "gm" : "me" });
  if (w.apply) out.push({ t: CT.apply[w.apply], tone: "me" });
  else if (w.seat) {
    /* 자리 태그로 충분해요 */
  } else if (w.status !== "done") {
    if (w.join === "invite") out.push({ t: WT.tag.inviteOnly, tone: "" });
    else if (v.role === "world_only") out.push({ t: WT.tag.needInvite, tone: "" });
    else if (w.n >= w.max) out.push({ t: WT.tag.full, tone: "" });
    else if (memberish(v)) out.push({ t: WT.tag.open, tone: "me" });
  }
  if (!w.gm) out.push({ t: WT.tag.noGm, tone: "" });
  if (!w.seat && !canWatch(v, w, view)) out.push({ t: WT.tag.noWatch, tone: "" });
  return out;
}

/** 소개 칸 아래의 안내 — 버튼은 joinActs(참여) · enterAct(들어가기 · 구경하기 · 읽기) */
export function notesOf(v: Viewer, w: WorldCard, view: BoardView): { t: string; warn?: boolean }[] {
  const out: { t: string; warn?: boolean }[] = [];
  if (w.status === "rest") out.push({ t: w.gm ? WT.note.rest : WT.note.noGm });
  if (w.seat === "gm" || w.seat === "cogm") {
    if (w.status === "prep") out.push({ t: WT.note.prep });
    return out;
  }
  if (w.seat === "invited" && w.apply !== "wait" && w.apply !== "rejected") out.push({ t: WT.inviteGot });
  const watch = canWatch(v, w, view);
  if (w.status === "done") {
    if (!watch) out.push({ t: WT.note.noWatch });
    return out;
  }
  if (v.role === "world_only" && !w.seat) out.push({ t: WT.note.worldOnly });
  else if (!memberish(v) && !w.seat) out.push({ t: WT.note.guest });
  else {
    if (w.join === "invite" && !w.seat) out.push({ t: WT.note.inviteOnly });
    if (!watch && !w.seat) out.push({ t: WT.note.noWatch });
    if (w.seat !== "in" && w.n >= w.max) out.push({ t: WT.note.full(w.n, w.max), warn: true });
  }
  return out;
}

/** 소개 칸의 [들어가기] — 들어갈 수 없으면 null. watch = 구경(입장 주의사항을 이 기기에서 한 번 읽게 해요 — 참여자는 캐릭터를 만들 때 읽었어요) */
export function enterAct(v: Viewer, w: WorldCard, view: BoardView): { label: string; watch: boolean } | null {
  if (worldCan(v, "world.enter", target(w, view)).result !== "ok") return null;
  if (gmSide(w.seat)) return { label: w.status === "done" ? PT.read : PT.enterGm, watch: false };
  const inside = w.seat === "in";
  return { label: w.status === "done" ? PT.read : inside ? PT.enter : PT.watch, watch: !inside };
}

/** 캐릭터를 만들 수 있나 + 어떤 말로 부를까(시안 10-5 acts) */
export type JoinActs = {
  make: WorldAnswer;
  /** 첫 캐릭터 · 만들던 것 이어서 · 하나 더 */
  label: string;
  /** 이미 캐릭터가 있어서 "더 만들기"인가(내 캐릭터 탭에 놓여요) */
  more: boolean;
  leave: boolean;
};
export function joinActs(v: Viewer, d: WorldDetail, view: BoardView): JoinActs {
  const t: WorldTarget = { ...target(d, view), max: d.max, n: d.n, per_char: d.per_char, mine: d.mine.length, joined: d.joined };
  const more = d.mine.length > 0 || gmSide(d.seat);
  let make = worldCan(v, "world.join", t);
  // 한 사람당 한 명인 세계에서는 "더 만들기"가 아예 안 보여요(시안 — 다 찬 까닭은 여러 명까지인 세계에만)
  if (make.result === "blocked" && make.reason === "char_full" && d.per_char === 1) make = { result: "hidden" };
  return { make, label: d.draft ? CT.resume : more ? (d.mine.length ? CT.addMore : CT.make) : d.seat === "invited" ? CT.joinInvited : CT.join, more, leave: worldCan(v, "world.leave", t).result === "ok" };
}
