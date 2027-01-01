"use client";
/**
 * 캐릭터 한 명(시안 10-7/8) — 사진 · 탭 프로필 / 스탯 / 스킬. 주인은 사진 · 프로필을 고치고(승인된 뒤), GM 쪽은 기다리는 신청을 승인 · 거절해요.
 * 주소로 연 화면(ViewScreen)과 대화 화면에서 뜨는 창(CharPop)이 같이 써요. 사진을 누르면 원본이에요.
 */
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ButtonLink } from "@/components/common/Button";
import { OriginalViewer } from "@/components/common/media/OriginalViewer";
import { toastAfterNav } from "@/components/shell/navToast";
import { AskDialog, type AskSpec } from "@/features/admin/members/AskDialog";
import { ROUTES } from "@/lib/routes";
import { w_char_cancel, w_char_edit } from "@/lib/world/data";
import { WT, whyText } from "@/lib/world/text";
import { UT } from "@/lib/world/textBond";
import { CHAR_STATE_NAME, CT } from "@/lib/world/textChar";
import { TL } from "@/lib/world/textTool";
import type { CharView } from "@/lib/world/types";
import { introHref } from "../ToList";
import { useAct } from "../useAct";
import world from "../world.module.css";
import { PfFields } from "./MakeSteps";
import { CharPicButtons, Face, FaceButton, ProfileRows, StatRows } from "./parts";
import { SkillSetButton, SkillTab } from "./SkillTab";
import styles from "./char.module.css";
import { useDecide } from "./useDecide";

type Tab = "pf" | "stat" | "skill";

/** pop = 창 안이에요(테두리 · 이름 제목은 창이 그려요) · onDirty = 고치는 글이 있나(창이 실수로 안 닫히게) */
export function CharPanel({ c, pop, onDirty }: { c: CharView; pop?: boolean; onDirty?: (on: boolean) => void }) {
  const router = useRouter();
  const act = useAct();
  const decide = useDecide();
  const [tab, setTab] = useState<Tab>("pf");
  const [edit, setText] = useState<Record<string, string> | null>(null);
  const setEdit = (x: Record<string, string> | null) => {
    setText(x);
    onDirty?.(x !== null);
  };
  const [big, setBig] = useState(false);
  const [ask, setAsk] = useState<AskSpec | null>(null);
  const [busy, setBusy] = useState(false);
  const tabs = (["pf", "stat", "skill"] as const).filter((t) => t !== "skill" || (c.skillTab && (c.rules.skill || c.skill || c.skills.length > 0)));
  const gone = c.owner === null;
  const notes: { t: string; warn?: boolean }[] = [];
  if (c.state === "wait") notes.push({ t: c.mine ? CT.waitMine : CT.waitGm(c.owner ?? "") });
  if (c.state === "rejected") notes.push({ t: c.mine ? CT.why(c.why ?? "") : CT.redoGm(c.why ?? ""), warn: true }, ...(c.mine ? [{ t: CT.redoMine }] : []));
  if (c.state === "ok" && c.mine && c.can.edit) notes.push({ t: CT.lockMine });
  // 스킬 효과(W7-⑤) — 승인을 기다리면 붙여야 승인 · 바로 참여한 캐릭터면 아직 못 쓴다는 한 줄
  const need = c.state === "wait" && c.can.need;
  if (c.gm && need) notes.push({ t: UT.set.need, warn: true });
  if (c.gm && c.state === "ok" && c.can.skill && c.skill && !c.skills.length) notes.push({ t: UT.set.late, warn: true });
  if (c.can.stop) notes.push({ t: whyText(c.can.stop, WT.failed) });

  const cancel = () =>
    setAsk({
      title: CT.cancelAsk,
      body: <p>{CT.cancelBody(c.name)}</p>,
      ok: CT.cancelOk,
      danger: true,
      testId: "char-cancel-ask",
      run: async () => {
        const r = await w_char_cancel(c.id).catch(() => null);
        if (r?.ok) {
          toastAfterNav(CT.canceled);
          router.replace(introHref(c.world.board, c.world.id));
        } else await act(async () => r ?? { ok: false, error: "notfound" }, CT.canceled);
        return true;
      },
    });
  const saveEdit = async () => {
    if (!edit || busy) return;
    setBusy(true);
    if (await act(() => w_char_edit(c.id, { profile: edit }), CT.edited)) setEdit(null);
    setBusy(false);
  };
  const one = { id: c.id, name: c.name, asked: c.asked };

  return (
    <>
      <div className={styles.view} data-pop={pop ? "1" : undefined}>
        <div className={styles.viewHead}>
          {c.pic ? <FaceButton name={c.name} pic={c.pic} label={CT.picBig(c.name)} onOpen={() => setBig(true)} /> : <Face name={c.name} pic={null} />}
          <div className={styles.who}>
            {pop ? null : <h2>{c.name}</h2>}
            <p className={world.small}>{CT.owner(c.owner)}</p>
            {c.state === "ok" && !c.mine && !c.gm ? null : gone ? null : (
              <span className={styles.state} data-state={c.state} data-testid="char-state">
                {CHAR_STATE_NAME[c.state]}
              </span>
            )}
            {c.can.edit ? (
              <CharPicButtons pic={c.pic} onPick={(pic, how) => void act(() => w_char_edit(c.id, { pic }), CT.picDone[how])} />
            ) : null}
          </div>
        </div>
        {notes.map((n) => (
          <p key={n.t} className={`${styles.say} ${n.warn ? styles.warn : ""}`}>
            {n.t}
          </p>
        ))}
        {c.state !== "ok" && (c.mine || c.gm) ? (
          <div className={world.btns}>
            {c.mine ? (
              <Button onClick={cancel} data-testid="char-cancel">
                {CT.cancel}
              </Button>
            ) : null}
            {c.mine && c.state === "rejected" ? (
              <ButtonLink href={ROUTES.worldChar(c.world.board, c.world.id, { redo: c.id })} tone="solid">
                {CT.redo}
              </ButtonLink>
            ) : null}
            {c.gm && c.state === "wait" ? (
              <>
                <Button disabled={!c.can.decide} onClick={() => decide.reject(one)} data-testid="char-reject-open">
                  {CT.reject}
                </Button>
                {c.can.skill ? <SkillSetButton c={c} /> : null}
                <Button tone="solid" disabled={!c.can.decide || need} onClick={() => decide.approve(one)} data-testid="char-approve">
                  {CT.approve}
                </Button>
              </>
            ) : null}
          </div>
        ) : null}
        {c.gm && c.state === "ok" && c.world.status === "live" ? (
          <div className={world.btns}>
            <ButtonLink href={ROUTES.worldTool(c.world.board, c.world.id, { s: "chr", c: c.id })}>{TL.openChar}</ButtonLink>
          </div>
        ) : null}
        {gone ? null : (
          <>
            <div className={world.tabs} role="group" aria-label={CT.view}>
              {tabs.map((t) => (
                <button key={t} type="button" aria-pressed={t === tab} onClick={() => setTab(t)} data-testid={`char-tab-${t}`}>
                  {CT.tabs[t]}
                </button>
              ))}
            </div>
            {tab === "pf" ? (
              edit ? (
                <div>
                  <PfFields rules={c.rules} value={edit} onChange={setEdit} />
                  <div className={world.btns}>
                    <Button onClick={() => setEdit(null)}>{WT.cancel}</Button>
                    <Button tone="solid" disabled={busy} onClick={() => void saveEdit()} data-testid="char-edit-save">
                      {CT.editSave}
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <ProfileRows v={c} rules={c.rules} />
                  {c.can.edit && c.rules.pf.length ? (
                    <div className={world.btns}>
                      <Button onClick={() => setEdit(c.profile)} data-testid="char-edit">
                        {CT.edit}
                      </Button>
                    </div>
                  ) : null}
                </>
              )
            ) : tab === "stat" ? (
              <StatRows v={c} rules={c.rules} />
            ) : (
              <SkillTab c={c} />
            )}
          </>
        )}
      </div>
      <AskDialog spec={ask} onClose={() => setAsk(null)} />
      {decide.dialogs}
      {c.pic ? <OriginalViewer open={big} onClose={() => setBig(false)} images={[{ img: { file: c.pic.file }, label: CT.picAlt(c.name) }]} big /> : null}
    </>
  );
}
