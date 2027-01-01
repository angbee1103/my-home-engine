"use client";
/** 블록마다 붙는 단추(↑ ↓ · 아래에 넣기 · 복사 · 지우기)와 끄는 손잡이 · 끄는 동안 따라다니는 이름표 — 순서 목록과 흐름도가 같이 써요 */
import type { RefObject } from "react";
import { Icon } from "@/components/icons/Icon";
import type { IconName } from "@/components/icons/paths";
import { locate, type EBlock } from "@/lib/world/blockEdit/form";
import { forkSay } from "@/lib/world/blockEdit/say";
import { BE, BLOCK_NAME } from "@/lib/world/textBlocks";
import css from "./blockView.module.css";
import type { Over } from "./useBlockDrag";

export type Act = "up" | "down" | "after" | "copy" | "del";
const TOOLS: readonly (readonly [Act, IconName, string])[] = [["up", "arrowUp", BE.up], ["down", "arrowDown", BE.down], ["after", "plus", BE.after], ["copy", "copy", BE.copy], ["del", "trash", BE.del]];

export function BlockTools({ b, first, last, act }: { b: EBlock; first: boolean; last: boolean; act: (b: EBlock, how: Act) => void }) {
  const n = BLOCK_NAME[b.t][0];
  return (
    <span className={css.tools} data-tool="1">
      {TOOLS.map(([k, icon, l]) => (
        <button key={k} type="button" className={css.tool} aria-label={`${n} ${l}`} title={l} disabled={(k === "up" && first) || (k === "down" && last)} onClick={() => act(b, k)} data-how={k} data-testid={`row-${k}`}>
          <Icon name={icon} size={17} />
        </button>
      ))}
    </span>
  );
}
/** 손가락은 여기를 잡고 끌어요(키보드는 ↑ ↓로) */
export const Grip = () => <span className={css.grip} title={BE.drag} aria-hidden="true" data-grip="1" data-testid="block-grip"><Icon name="grip" size={18} /></span>;

export function Ghost({ at, list, id, over }: { at: RefObject<HTMLDivElement | null>; list: readonly EBlock[]; id: string; over: Over | null }) {
  const b = id ? locate(list, id)?.b : null;
  return b ? (
    <div ref={at} className={css.ghost} aria-hidden="true" data-testid="block-ghost">
      <b>{BLOCK_NAME[b.t][0]}</b>
      <span>{over ? dropSay(list, over) : BE.drop.none}</span>
    </div>
  ) : null;
}
/** 어디에 놓이나 — 바로 위 블록의 이름이나 갈래의 이름으로 */
function dropSay(list: readonly EBlock[], { s, i }: Over): string {
  const box = s.in ? locate(list, s.in)?.b : null;
  const ch = box ? (box.br.find((x) => x.k === s.k)?.ch ?? []) : list;
  if (i > 0 && ch[i - 1]) return BE.drop.after(BLOCK_NAME[ch[i - 1]!.t][0]);
  return box ? BE.drop.in(forkSay(box, s.k)) : BE.drop.top;
}
