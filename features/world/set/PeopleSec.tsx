"use client";
/**
 * 세계 설정 › 사람(11-1) — GM(넘기기 · 공동 GM: 확인 뒤 바로 돼요 · GM만) / 참여 · 구경(저장을 눌러야 돼요).
 * 홈 멤버 고르기는 GM에게만 열려요(공동 GM은 이름만 봐요).
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { AskDialog, type AskSpec } from "@/features/admin/members/AskDialog";
import { w_cogm_set, w_gm_offer } from "@/lib/world/data";
import { SYS_PIC, WORLD_JOIN, WORLD_SPEC } from "@/lib/world/keys";
import { WORLD_LIMITS as L } from "@/lib/world/limits";
import { JOIN_NAME, SPEC_NAME, SYS_PIC_NAME, WORLD_WHY, WT } from "@/lib/world/text";
import type { WorldDetail } from "@/lib/world/types";
import { Toggle } from "@/features/admin/home/parts";
import { CountField } from "../Field";
import { PickMemberDialog } from "../PickMemberDialog";
import { useAct } from "../useAct";
import styles from "../world.module.css";
import { Face } from "../char/parts";
import { readSysPic } from "@/lib/world/input";
import { sysFaceOf } from "./fields";
import { PicPicker, Segs, Step } from "./parts";
import set from "./set.module.css";
import type { WorldDraft } from "./useWorldDraft";

const S = WT.set;

export function GmSub({ d }: { d: WorldDetail }) {
  const act = useAct();
  const [pick, setPick] = useState<"gm" | "cogm" | null>(null);
  const [ask, setAsk] = useState<AskSpec | null>(null);
  const g = d.gm_side!;
  const isGm = d.seat === "gm";
  const full = g.cogms.length >= L.coGm;
  return (
    <>
      <h3>{S.gmNow}</h3>
      <div className={set.who}>
        <b>{d.gm ?? WT.tag.noGm}</b>
        {isGm && !g.offer ? (
          <Button onClick={() => setPick("gm")} data-testid="gm-give">
            {S.give}
          </Button>
        ) : null}
      </div>
      {g.offer ? (
        <div className={set.wait} data-testid="gm-waiting">
          <p>{S.waiting(g.offer.nickname)}</p>
          {isGm ? <Button onClick={() => act(() => w_gm_offer(d.id, null), S.giveCanceled)}>{S.giveCancel}</Button> : null}
        </div>
      ) : isGm ? (
        <p className={styles.small}>{S.giveHint}</p>
      ) : null}
      <h3>
        {S.cogm} <small>{S.cogmCount(g.cogms.length)}</small>
      </h3>
      {g.cogms.length ? null : <p className={styles.small}>{S.cogmNone}</p>}
      {g.cogms.map((m) => (
        <div key={m.id} className={set.who} data-testid="cogm-row">
          <b>{m.nickname}</b>
          {isGm ? (
            <Button
              aria-label={S.cogmDrop(m.nickname)}
              onClick={() =>
                setAsk({ title: S.cogmDropAsk(m.nickname), ok: S.drop, testId: "cogm-drop", run: async () => (await act(() => w_cogm_set(d.id, m.id, false), S.cogmDropped(m.nickname)), true) })
              }
            >
              {S.drop}
            </Button>
          ) : null}
        </div>
      ))}
      {isGm ? (
        full ? (
          <p className={styles.small}>{WORLD_WHY.cogm_full}</p>
        ) : (
          <Button onClick={() => setPick("cogm")} data-testid="cogm-add">
            {S.cogmAdd}
          </Button>
        )
      ) : null}
      <p className={styles.small}>{S.cogmNote}</p>
      <PickMemberDialog
        worldId={pick ? d.id : null}
        title={pick === "gm" ? S.giveTitle : S.cogmTitle}
        note={pick === "gm" ? S.giveHint : S.cogmNote}
        skipCogm={pick === "cogm"}
        onClose={() => setPick(null)}
        onPick={(m) => (pick === "gm" ? act(() => w_gm_offer(d.id, m.id), S.giveSent(m.nickname)) : act(() => w_cogm_set(d.id, m.id, true), S.cogmAdded(m.nickname)))}
      />
      <AskDialog spec={ask} onClose={() => setAsk(null)} />
    </>
  );
}

export function JoinSub({ dr, d }: { dr: WorldDraft; d: WorldDetail }) {
  const { now: f, set: put, errors } = dr;
  const people = d.gm_side?.people ?? d.n;
  // 지금 한 사람이 가장 많이 가진 캐릭터 수 밑으로는 못 줄여요(그 수가 고를 수 있는 끝을 넘으면 제한을 못 켜요 — 서버가 까닭을 말해 줘요)
  const most = d.gm_side?.most ?? 0;
  const least = Math.min(L.perChar.max, Math.max(1, most));
  const [picking, setPicking] = useState<"pick" | "fit" | null>(null);
  const face = sysFaceOf(f);
  return (
    <>
      <h3>{S.field.join}</h3>
      <Segs label={S.field.join} items={WORLD_JOIN.map((j) => [j, JOIN_NAME[j]] as const)} value={f.join} onPick={(join) => put({ join })} testId="set-join" />
      <p className={styles.small}>{S.joinNote[f.join]}</p>
      <h3>{WT.info.people}</h3>
      <Step label={S.field.max} value={f.max} min={Math.max(L.people.min, people)} max={L.people.max} onChange={(max) => put({ max })} testId="set-max" />
      <p className={styles.small}>{S.maxHint(people)}</p>
      <Toggle on={f.per_char > 0} label={S.perTgl} sub={f.per_char ? S.perOn : S.perOff} onChange={(on) => put({ per_char: on ? least : 0 })} testId="set-per" />
      {f.per_char ? <Step label={S.perOne} value={f.per_char} min={Math.min(least, f.per_char)} max={L.perChar.max} onChange={(per_char) => put({ per_char })} testId="set-per-n" /> : null}
      {most > 1 ? <p className={styles.small}>{S.perMost(most)}</p> : null}
      <h3>{S.field.spec}</h3>
      <Segs label={S.field.spec} items={WORLD_SPEC.map((x) => [x, SPEC_NAME[x]] as const)} value={f.spec} onPick={(spec) => put({ spec })} testId="set-spec" />
      <p className={styles.small}>
        {S.specNote[f.spec]} {S.specHint}
      </p>
      <h3>{S.sysCard}</h3>
      <CountField label={S.field.sys_name} value={f.sys_name} max={L.sysName} err={errors.sys_name} onChange={(sys_name) => put({ sys_name })} testId="set-sys" />
      <Segs
        label={S.field.sys_pic}
        items={SYS_PIC.map((x) => [x, SYS_PIC_NAME[x]] as const)}
        value={f.sys_pic.t}
        off={(x) => x === "pic" && !f.pic}
        onPick={(x) => (x === "file" ? setPicking("pick") : x !== f.sys_pic.t && put({ sys_pic: { t: x } }))}
        testId="set-sys-pic"
      />
      {face ? (
        <div className={set.picRow} data-testid="set-sys-face">
          <Face name={f.sys_name} pic={face} />
          <Button onClick={() => setPicking("fit")} data-testid="set-sys-fit">
            {S.fit}
          </Button>
          {f.sys_pic.t === "file" ? <Button onClick={() => setPicking("pick")}>{S.change}</Button> : null}
        </div>
      ) : null}
      <p className={styles.small}>{S.sysPicHint}</p>
      <PicPicker
        open={picking !== null}
        title={picking === "fit" ? S.fitTitle(S.field.sys_pic) : S.field.sys_pic}
        value={picking === "fit" && face ? { img: { file: face.file }, crop: face.crop } : null}
        onClose={() => setPicking(null)}
        onPick={(v, crop) => "file" in v && put({ sys_pic: readSysPic(f.sys_pic.t === "pic" && picking === "fit" && v.file === face?.file ? { t: "pic", crop } : { t: "file", file: v.file, crop })! })}
      />
    </>
  );
}
