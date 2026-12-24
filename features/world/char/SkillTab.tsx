"use client";
/** 캐릭터 보기의 스킬 탭(W7-⑤ · 시안 World-Char) — 주인이 적은 글 · GM이 붙인 효과의 겉 · 그림 · (GM 쪽) [스킬 효과 붙이기] */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { UT as T } from "@/lib/world/textBond";
import { CT } from "@/lib/world/textChar";
import type { CharView } from "@/lib/world/types";
import world from "../world.module.css";
import styles from "./char.module.css";
import { SkillPicButtons, SkillPicView } from "./SkillPic";
import { SkillSetDialog } from "./SkillSetDialog";
import { SkillRow } from "./parts";

export function SkillSetButton({ c }: { c: CharView }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)} data-testid="skill-set-open">
        {c.skillRaw ? T.set.edit : T.set.open}
      </Button>
      {open ? <SkillSetDialog c={c} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

export function SkillTab({ c }: { c: CharView }) {
  const s = c.skillSet;
  const rows = s ? ([[T.rows.eff, s.eff], [T.rows.when, s.when], [T.rows.cnt, s.cnt], [T.rows.cost, s.cost]] as const).filter(([, x]) => x) : [];
  return (
    <>
      <SkillRow v={c} />
      {s ? (
        <section className={styles.skill} aria-label={s.n} data-testid="skill-view">
          {/* GM이 이름을 다듬었으면 다듬은 이름으로 */}
          <b>{s.n}</b>
          <dl className={styles.skillRows}>
            {rows.map(([k, x]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{x}</dd>
              </div>
            ))}
          </dl>
          <SkillPicView name={s.n} file={s.pic} />
          {c.can.edit ? <SkillPicButtons id={c.id} name={s.n} file={s.pic} /> : null}
        </section>
      ) : c.skill ? (
        <p className={world.small}>{CT.skillWait}</p>
      ) : null}
      {c.can.skill ? (
        <div className={world.btns}>
          <SkillSetButton c={c} />
        </div>
      ) : null}
    </>
  );
}
