"use client";

/**
 * 캐릭터 만들기 · 고쳐서 다시 신청(시안 10-7 PC · 10-8 폰) — 단계를 차례로 끝내고, 바꾸면 저절로 임시 저장돼요(본인만 봐요 — GM도 못 봐요).
 *
 * - 저장은 한 번에 하나씩 차례로 보내요(늦게 닿은 옛 글이 새 글을 덮지 않게). 신청은 마지막 저장이 끝난 뒤에 보내요
 *   (신청이 끝난 뒤에 늦은 저장이 닿아 "만들던 것"이 되살아나지 않게).
 * - 값이 맞는지는 서버가 지금 규칙으로 다시 봐요. 그사이 GM이 규칙을 바꿨으면 알려 주고 새 규칙으로 다시 열어요.
 */
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useAutosave } from "@/components/common/useAutosave";
import { AskDialog, type AskSpec } from "@/features/admin/members/AskDialog";
import { useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { useNarrow } from "@/lib/shell/useNarrow";
import { useDocTitle } from "@/lib/shell/title";
import { emptyDraft, firstBad, stepsOf, whyStep } from "@/lib/world/char";
import { w_char_desk, w_char_draft_drop, w_char_draft_save, w_char_make } from "@/lib/world/data";
import { WT, whyText } from "@/lib/world/text";
import { CT } from "@/lib/world/textChar";
import type { CharDesk, CharDraft } from "@/lib/world/types";
import { introHref } from "../ToList";
import { reasonOf } from "../useAct";
import world from "../world.module.css";
import { NoticeDialog } from "./NoticeDialog";
import { StepBody } from "./MakeSteps";
import { CharGate, Face, Frame, ProfileRows, SkillRow, StatRows } from "./parts";
import styles from "./char.module.css";

type Place = { boardId: string; worldId: string; redo: string | null };

export function MakePlace({ boardId, worldId, redo }: Place) {
  const q = useDoor("w_char_desk", [worldId, redo], () => w_char_desk(worldId, redo), true, true);
  const [gen, setGen] = useState(0);
  const [first, setFirst] = useState<CharDesk | null>(null);
  // 이 화면을 연 뒤에 새로 받은 것만 써요 — 전에 열었을 때 받아 둔 옛 "만들던 것"으로 시작해서 덮어쓰지 않게
  if (!first && q.isFetchedAfterMount && q.data?.ok) setFirst(q.data.data);
  if (q.isFetchedAfterMount && q.data && !q.data.ok && !first) return <CharGate fail={q.data} />;
  if (!first) return null;
  return (
    <Make
      key={gen}
      desk={first}
      place={{ boardId, worldId, redo }}
      onFresh={async () => {
        const r = await q.refetch();
        if (r.data?.ok) setFirst(r.data.data);
        setGen((n) => n + 1);
      }}
    />
  );
}

type Saving = "idle" | "busy" | "saved" | "failed";

function Make({ desk, place, onFresh }: { desk: CharDesk; place: Place; onFresh: () => Promise<void> }) {
  const { world: w, rules, redo } = desk;
  const { boardId, worldId } = place;
  const router = useRouter();
  const toast = useToast();
  const refresh = useRefreshDoors();
  const narrow = useNarrow();
  const steps = useMemo(() => stepsOf(rules), [rules]);
  const [d, setD] = useState<CharDraft>(() => desk.draft ?? emptyDraft(rules));
  const [taken, setTaken] = useState<string | null>(null);
  const [saving, setSaving] = useState<Saving>(desk.saved_at ? "saved" : "idle");
  const [busy, setBusy] = useState(false);
  const [warned, setWarned] = useState(!(desk.first && w.notice));
  const [ask, setAsk] = useState<AskSpec | null>(null);
  useDocTitle(`${redo ? CT.redo : CT.make} · ${w.name}`);

  const latest = useRef(d);
  useEffect(() => {
    latest.current = d;
  });
  /** 저장 줄서기 — 앞 저장이 끝난 뒤에 그때의 모습을 보내요 */
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const push = useCallback((): Promise<{ ok: boolean; taken: boolean }> => {
    const run = line.current.then(async () => {
      const sent = latest.current;
      setSaving("busy");
      const r = await w_char_draft_save(worldId, redo?.id ?? null, sent).catch(() => null);
      setSaving(r?.ok ? "saved" : "failed");
      if (r?.ok) setTaken(r.data.taken ? sent.name : null);
      return { ok: !!r?.ok, taken: !!r?.ok && r.data.taken };
    });
    line.current = run.catch(() => undefined);
    return run;
  }, [worldId, redo?.id]);
  const save = useCallback(async () => (await push()).ok, [push]);
  const snapshot = JSON.stringify(d);
  const auto = useAutosave(snapshot, save, busy || !!desk.stop || !warned);

  const set = (o: Partial<CharDraft>) => setD((prev) => ({ ...prev, ...o }));
  const dup = taken !== null && taken === d.name;
  const at = Math.min(d.step, steps.length - 1);
  const step = steps[at]!;
  const bad = firstBad(d, rules, dup);
  const why = whyStep(step, d, rules, dup);
  const last = step === "ok";

  const go = (to: number) => {
    set({ step: to });
    window.scrollTo({ top: 0 }); // 새 단계는 맨 위부터
  };
  /** 다음 — 이름 단계에서는 바로 저장해서 같은 이름이 있는지 먼저 알아봐요 */
  const next = async () => {
    if (why || busy) return;
    if (step === "pf") {
      setBusy(true);
      const r = await push();
      setBusy(false);
      if (r.taken) return; // 칸 아래에 "같은 이름이 있어요"가 떠요
    }
    go(at + 1);
  };

  const submit = async () => {
    if (busy || bad >= 0) return;
    setBusy(true);
    await line.current;
    const { step: _step, ...raw } = d;
    void _step;
    const r = await w_char_make(worldId, redo?.id ?? null, raw).catch(() => null);
    if (r?.ok) {
      auto.stop();
      // 주소의 ? 뒤만 바뀌어서(같은 화면 자리) 알림은 바로 띄워요
      toast.show(r.data.state === "wait" ? CT.madeWait(d.name.trim()) : CT.madeOk(d.name.trim()));
      void refresh();
      router.replace(ROUTES.worldChar(boardId, worldId, { char: r.data.id }));
      return;
    }
    setBusy(false);
    const field = r && r.error === "invalid" ? r.fields?.[0] : undefined;
    if (field === "name_taken") {
      setTaken(d.name);
      go(0);
      toast.show(CT.whyText({ k: "taken" }));
      return;
    }
    if (field && field !== "pic" && field !== "name") {
      // 화면의 검사는 통과했는데 서버가 틀리다고 하면 그사이 규칙이 바뀐 거예요
      auto.stop();
      toast.show(CT.rulesMoved);
      await onFresh();
      return;
    }
    toast.show(field ? (CT.fieldBad[field] ?? WT.failed) : whyText(r ? reasonOf(r) : undefined, WT.failed));
    if (r && r.error === "blocked") await onFresh();
  };

  const restart = () =>
    setAsk({
      title: CT.restartAsk,
      body: <p>{CT.restartBody}</p>,
      ok: CT.restart,
      danger: true,
      testId: "char-restart-ask",
      run: async () => {
        auto.stop();
        await line.current;
        const r = await w_char_draft_drop(worldId, redo?.id ?? null).catch(() => null);
        toast.show(r?.ok ? CT.restarted : WT.failed);
        await onFresh();
        return true;
      },
    });

  const card = { profile: d.profile, stats: d.stats, traits: d.traits, skill: rules.skill ? d.skill : null };
  const preview = (
    <aside className={styles.preview} aria-label={WT.set.preview} data-testid="char-preview">
      <h2>{w.instant ? CT.previewAuto : CT.preview}</h2>
      <div className={styles.card}>
        <div className={styles.cardHead}>
          <Face name={d.name} pic={d.pic} small />
          <b>{d.name.trim() || CT.namePh}</b>
        </div>
        <ProfileRows v={card} rules={rules} />
        <StatRows v={card} rules={rules} />
        {rules.skill ? (
          <>
            <h3>{CT.steps.skill}</h3>
            <SkillRow v={card} />
          </>
        ) : null}
      </div>
    </aside>
  );

  return (
    <Frame title={redo ? CT.redo : CT.make} boardId={boardId} w={w} testId="char-make">
      {desk.stop ? (
        <div className={styles.stop} role="status" data-testid="char-stop">
          <p>{whyText(desk.stop, WT.failed)}</p>
        </div>
      ) : (
        <div className={styles.cols}>
          <div className={styles.main}>
            <p className={world.small} aria-live="polite" data-testid="char-saved">
              {saving === "busy" ? CT.saving : saving === "failed" ? CT.saveFailed : saving === "saved" ? CT.saved : CT.auto} · {redo ? CT.redoNote : CT.saveNote}
            </p>
            {redo ? <p className={`${styles.say} ${styles.warn}`}>{CT.why(redo.why)}</p> : null}
            <nav className={styles.steps} aria-label={CT.stepList}>
              {steps.map((s, i) => {
                const ok = s !== "ok" && whyStep(s, d, rules, dup) === null;
                const open = steps.slice(0, i).every((x) => whyStep(x, d, rules, dup) === null);
                return (
                  <button key={s} type="button" aria-current={i === at ? "step" : undefined} data-ok={ok ? "1" : undefined} disabled={!open} onClick={() => go(i)} data-testid={`char-step-${s}`}>
                    {i + 1} {CT.steps[s]}
                    {ok ? <Icon14 /> : null}
                  </button>
                );
              })}
            </nav>
            <div className={styles.body} key={step}>
              <StepBody step={step} d={d} desk={desk} taken={dup} set={set} />
              {last && narrow ? preview : null}
            </div>
            <footer className={styles.foot}>
              {why && !(why.k === "taken") ? <p className={world.err}>{CT.whyText(why)}</p> : null}
              {last && bad >= 0 ? <p className={world.err}>{CT.stepWhy(bad + 1, CT.whyText(whyStep(steps[bad]!, d, rules, dup)!))}</p> : null}
              <div className={world.btns}>
                <Button onClick={restart} data-testid="char-restart">
                  {CT.restart}
                </Button>
                <span className={world.space} />
                {at > 0 ? <Button onClick={() => go(at - 1)}>{CT.prev}</Button> : null}
                {last ? (
                  <Button tone="solid" disabled={bad >= 0 || busy} onClick={() => void submit()} data-testid="char-submit">
                    {redo ? CT.submit.redo : w.instant ? CT.submit.auto : CT.submit.need}
                  </Button>
                ) : (
                  <Button tone="solid" disabled={!!why || busy} onClick={() => void next()} data-testid="char-next">
                    {CT.next}
                  </Button>
                )}
              </div>
            </footer>
          </div>
          {narrow ? null : preview}
        </div>
      )}
      <AskDialog spec={ask} onClose={() => setAsk(null)} />
      {warned ? null : <NoticeDialog name={w.name} text={w.notice!} onGo={() => setWarned(true)} onStop={() => router.replace(introHref(boardId, worldId))} />}
    </Frame>
  );
}

/** 끝난 단계의 표시 */
const Icon14 = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d="M2.5 7.5l3 3 6-7" />
  </svg>
);
