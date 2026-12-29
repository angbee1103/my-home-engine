"use client";
/** 캐릭터 보기의 스킬 탭(W7-⑤ · 시안 World-Char) — 주인이 신청 때 적은 글 · GM이 붙인 스킬들(여럿 — 확정 2026-12-24) · 그림과 대사 · 설명(주인) · (GM 쪽) 붙이기 · 고치기 · 떼기 */
import { useState } from "react";
import { AskDialog, type AskSpec } from "@/features/admin/members/AskDialog";
import { Button } from "@/components/common/Button";
import { w_skill_del } from "@/lib/world/data";
import { UT as T } from "@/lib/world/textBond";
import { CT } from "@/lib/world/textChar";
import type { CharView, SkillFace, SkillRaw } from "@/lib/world/types";
import { useAct } from "../useAct";
import world from "../world.module.css";
import styles from "./char.module.css";
import { SkillPicButtons, SkillPicView } from "./SkillPic";
import { SkillSetDialog } from "./SkillSetDialog";
import { SkillTextButton } from "./SkillText";
import { SkillRow } from "./parts";

/** 새로 붙이기 */
export function SkillSetButton({ c }: { c: CharView }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)} data-testid="skill-set-open">
        {c.skillRaws.length ? T.set.more : T.set.open}
      </Button>
      {open ? <SkillSetDialog c={c} raw={null} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
/** (GM 쪽) 고치기 · 떼기 */
function GmButtons({ c, raw }: { c: CharView; raw: SkillRaw }) {
  const act = useAct();
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState<AskSpec | null>(null);
  const off = () =>
    setAsk({
      title: T.set.offAsk(raw.n),
      body: <p>{T.set.offBody}</p>,
      ok: T.set.off,
      danger: true,
      testId: "skill-off-ask",
      run: async () => {
        await act(() => w_skill_del(c.id, raw.id!), T.set.offDone(raw.n));
        return true;
      },
    });
  return (
    <>
      <Button onClick={() => setOpen(true)} data-testid="skill-edit">
        {T.set.edit}
      </Button>
      <Button onClick={off} data-testid="skill-off">
        {T.set.off}
      </Button>
      {open ? <SkillSetDialog c={c} raw={raw} onClose={() => setOpen(false)} /> : null}
      <AskDialog spec={ask} onClose={() => setAsk(null)} />
    </>
  );
}

function One({ c, id, n, s }: { c: CharView; id: string; n: string; s: SkillFace | undefined }) {
  const raw = c.can.skill ? c.skillRaws.find((r) => r.id === id) : undefined;
  const rows = s ? ([[T.textRows.say, s.say], [T.textRows.desc, s.desc], [T.rows.eff, s.eff], [T.rows.when, s.when], [T.rows.cnt, s.cnt], [T.rows.cost, s.cost]] as const).filter(([, x]) => x) : [];
  return (
    <section className={styles.skill} aria-label={n} data-testid="skill-view">
      {/* GM이 이름을 다듬었으면 다듬은 이름으로 */}
      <b>{n}</b>
      {s ? (
        <dl className={styles.skillRows}>
          {rows.map(([k, x]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{x}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className={world.small}>{T.set.dead}</p>
      )}
      {s ? <SkillPicView name={n} file={s.pic} fit={s.fit} /> : null}
      <div className={styles.skillBtns}>
        {s && c.can.edit ? (
          <>
            <SkillTextButton id={c.id} k={s} />
            <SkillPicButtons id={c.id} skill={id} name={n} file={s.pic} fit={s.fit} />
          </>
        ) : null}
        {raw ? <GmButtons c={c} raw={raw} /> : null}
      </div>
    </section>
  );
}

export function SkillTab({ c }: { c: CharView }) {
  // GM 쪽에는 지금 쓸 수 있는 효과가 없는 스킬도(고치거나 떼게)
  const list = c.can.skill ? c.skillRaws.map((r) => ({ id: r.id!, n: r.n, s: c.skills.find((s) => s.id === r.id) })) : c.skills.map((s) => ({ id: s.id, n: s.n, s }));
  return (
    <>
      {c.skill || !list.length ? <SkillRow v={c} /> : null}
      {list.map((x) => (
        <One key={x.id} c={c} {...x} />
      ))}
      {!c.skills.length && c.skill ? <p className={world.small}>{CT.skillWait}</p> : null}
      {c.can.skill ? (
        <div className={world.btns}>
          <SkillSetButton c={c} />
        </div>
      ) : null}
    </>
  );
}
