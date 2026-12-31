"use client";
/** 블록 고르기 창(시안 10-1) — 네 묶음 27종. 끈 시스템의 블록은 흐리게 + 까닭(고를 수는 없어요 — 켜고 나서) */
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { BLOCKS, type Cat } from "@/lib/world/blockEdit/spec";
import { BLOCK_KINDS, type BlockKind } from "@/lib/world/engine/blocks";
import type { ListCtx } from "@/lib/world/lists/spec";
import { BE, BLOCK_NAME, CAT_NAME } from "@/lib/world/textBlocks";
import { SYS_NAME } from "@/lib/world/textFlow";
import world from "../world.module.css";
import css from "./blockEdit.module.css";

export function BlockPick({ where, c, paste, onPick, onClose }: { where: string; c: ListCtx; /** 복사하거나 집은 블록이 있으면 */ paste: (() => void) | null; onPick: (t: BlockKind) => void; onClose: () => void }) {
  return (
    <Dialog open onClose={onClose} title={BE.pick.title} wide testId="block-pick">
      <p className={world.small}>{where}</p>
      {paste ? <Button onClick={paste} data-testid="pick-paste">{BE.pasteHere}</Button> : null}
      {(Object.keys(CAT_NAME) as Cat[]).map((k) => (
        <section key={k} className={css.pickCat}>
          <h3><i className={css.cat} data-cat={k} aria-hidden="true" /> {CAT_NAME[k]}</h3>
          <div className={css.pickGrid}>
            {BLOCK_KINDS.filter((t) => BLOCKS[t].cat === k).map((t) => {
              const s = BLOCKS[t];
              const off = s.sys && !c.sys[s.sys] ? SYS_NAME[s.sys][0] : "";
              return (
                <button key={t} type="button" className={css.pickOne} disabled={!!off} onClick={() => onPick(t)} data-testid={`pick-${t}`}>
                  <b>{BLOCK_NAME[t][0]}{s.br ? <em>{BE.pick.br}</em> : null}</b>
                  <span>{off ? BE.pick.off(off) : BLOCK_NAME[t][1]}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </Dialog>
  );
}
