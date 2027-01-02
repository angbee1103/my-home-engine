/** 판(Board)을 싣고 적을 때 서버와 시험 플레이가 같이 하는 셈(W9-⑤-나) */
import { takeAil } from "../engine/ail";
import { takeDex } from "../engine/dex";
import { reap } from "../engine/death";
import { takeSay } from "../engine/lively";
import type { Board } from "../engine/run";
import type { Kit } from "../engine/types";
import { fitPut } from "../fit";
import { FLOW } from "../limits";
import { AT } from "../textAil";
import { LV } from "../textPet";
import type { Raw } from "./raw";

/** 엔딩 목록 항목의 줄 → 이름 · 카드 글 · 그림(목록 관리 › 엔딩의 내용 묶음 `{ body, pic }` — D6b 5-5 · W4-③) */
export const endingsOf = (rows: readonly Raw[]): Board["endings"] =>
  new Map(rows.map((r) => { const d = r.data as Raw | null; return [r.id as string, { n: r.name as string, card: typeof d?.body === "string" ? d.body.slice(0, FLOW.ending.card) : "", pic: typeof d?.pic === "string" ? d.pic : null, ...fitPut(d?.pic_fit) }]; }));

/** 판을 적기 직전 — 쌓아 둔 게이지 · 상태이상의 줄을 내놓고, 그사이 체력이 0이 된 사람을 사망으로. 이 방에 든 캐릭터 것만(다른 방으로 간 사람 것은 거기서 다음에) */
export function lastLines(b: Board, kit: Kit): void {
  // 생존 게이지의 줄(W7-④ — 0이 됨 · 0인 동안의 효과): 그 캐릭터의 주인과 GM 쪽에게만
  for (const c of b.chars) {
    const got = b.sheets.get(c.id)?.gsay ? takeSay(b.sheets.get(c.id)!) : null;
    if (!got) continue;
    b.sheets.set(c.id, got.s);
    b.out.lines.push({ id: kit.id(), room: b.room, kind: "sys", scope: "chars", to: [c.id], by: null, name: "", text: LV.zeroLine(c.name, got.text) });
  }
  // 상태이상의 줄(W8-①-나) — 막대가 모두에게 보여서 방 전체에
  for (const c of b.chars) {
    const got = b.sheets.get(c.id)?.asay ? takeAil(b.sheets.get(c.id)!) : null;
    if (!got) continue;
    b.sheets.set(c.id, got.s);
    b.out.lines.push({ id: kit.id(), room: b.room, kind: "sys", scope: "room", to: [], by: null, name: "", text: AT.line(c.name, got.text) });
  }
  // 턴이 끝나며(게이지 · 걸린 효과) 체력이 0이 된 사람도 그 자리에서 사망(W8-①)
  reap(b, kit);
  // 도감에 적을 것(W10-①-가) — 한 벌들에서 꺼내고, 아직 안 보여 준 카드(아이템 · 보상으로 얻은 것)를 여기서
  const got = takeDex(b.sheets, kit, new Set(b.chars.map((c) => c.id)));
  b.out.dex.push(...got.out);
  // 핸드아웃을 받은 사람의 주인에게 알림(비밀이면 그 사람만 알아요)
  const handed = [...new Set(got.out.filter((x) => x.k === "handout").map((x) => x.char))];
  if (handed.length) b.out.notes.push({ kind: "w_hand", to: "room", chars: handed });
  for (const l of got.lines) b.out.lines.push({ id: kit.id(), room: b.room, kind: l.kind, scope: l.to.length ? "chars" : "room", to: l.to, by: null, name: "", text: l.text, card: l.card });
}
