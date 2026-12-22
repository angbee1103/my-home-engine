"use client";
/**
 * 퀘스트의 조각(W6-② · 시안 World-Sys `sxQuestV` · World-Play 게시판 창) — 퀘스트창 · 게시판 창 · MPC 창이 같이 써요.
 * 진행도 · 받을 수 있나 · 주는 곳인가는 늘 서버가 셈한 것을 그대로 그려요(화면은 무엇을 누를지만 보내요 — Y95).
 */
import { useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/common/Button";
import { useToast } from "@/components/common/toast/ToastProvider";
import { Icon } from "@/components/icons/Icon";
import type { Result } from "@/lib/data/types";
import { w_quest_done, w_quest_take } from "@/lib/world/data";
import { whyText } from "@/lib/world/text";
import { QT } from "@/lib/world/textQuest";
import type { QuestDone, QuestFace } from "@/lib/world/types";
import styles from "./quest.module.css";

const T = QT.pane;
/** 퀘스트가 바뀌면 새로 받는 문 — 세 창 · 가방(잠금 · 보상) · 진입 줄(조건 "퀘스트 상태" · 초대의 딱지) */
const DOORS: readonly unknown[] = ["w_quests", "w_board", "w_mpc", "w_bag", "w_entries"];

/** 퀘스트의 일 하나 — 됐으면 알림을 띄우고 창들을 새로 · 안 됐으면 까닭. onDone = 대화방의 줄을 새로 */
export function useQuestAct(onDone?: () => void) {
  const client = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async (job: () => Promise<Result<QuestDone>>, said: string): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    const r = await job().catch(() => null);
    const ok = r?.ok === true && r.data?.settled !== true;
    if (ok) toast.show(said);
    else toast.show(whyText(r && !r.ok ? r.reason : undefined, T.actFail));
    onDone?.();
    await client.invalidateQueries({ predicate: (x) => x.queryKey[0] === "door" && DOORS.includes(x.queryKey[2]) });
    setBusy(false);
    return ok;
  };
  return { busy, run };
}

/** 완수 조건의 진행도(막대 · 줄마다 "지금 / 필요") */
export function Goals({ q }: { q: QuestFace }) {
  const need = q.goals.reduce((a, g) => a + g.need, 0);
  const pct = Math.round((100 * q.goals.reduce((a, g) => a + g.have, 0)) / Math.max(1, need));
  return (
    <>
      {q.st === "got" ? (
        <div className={styles.bar} role="meter" aria-label={T.bar} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <i style={{ width: `${pct}%` }} />
        </div>
      ) : null}
      <dl className={styles.kv}>
        <div>
          <dt>{T.goals}</dt>
          <dd>
            {q.goals.map((g) => (
              <span key={g.t} className={styles.goal} data-ok={g.have >= g.need ? "1" : undefined} data-testid="quest-goal">
                <span>{g.t}</span>
                {q.st === "got" ? (
                  <em>
                    {g.have}/{g.need}
                  </em>
                ) : null}
              </span>
            ))}
          </dd>
        </div>
        <div>
          <dt>{T.rew}</dt>
          <dd data-testid="quest-rew">{q.rew.length ? q.rew.join(" · ") : T.rewNone}</dd>
        </div>
      </dl>
    </>
  );
}

/** 퀘스트 한 줄 — 머리를 누르면 펼쳐요. children = 펼친 칸의 아래(창마다 다른 버튼) */
export function QuestItem({ q, open, onOpen, children }: { q: QuestFace; open: boolean; onOpen: () => void; children?: ReactNode }) {
  const sub = q.st === "done" ? T.done : q.st === "got" ? q.goals.map((g) => `${g.have}/${g.need}`).join(" · ") + (q.via === "invite" ? ` · ${T.invited}` : "") : q.goals.map((g) => g.t).join(" · ");
  return (
    <li className={styles.it} data-k="qit" data-ready={q.ready ? "1" : undefined} data-st={q.st} data-testid="quest">
      <button type="button" className={styles.head} aria-expanded={open} onClick={onOpen} data-testid="quest-head">
        <span>
          <b>{q.n}</b>
          <small>{sub}</small>
        </span>
        <span className={styles.mark}>
          {q.ready ? T.ready : null}
          <Icon name={open ? "chevronUp" : "chevronDown"} size={14} />
        </span>
      </button>
      {open ? (
        <>
          {q.d ? <p>{q.d}</p> : null}
          <Goals q={q} />
          {children}
        </>
      ) : null}
    </li>
  );
}

/** 게시판 창 · MPC 창의 퀘스트 목록 — [받기] · [완료하기] */
export function QuestWindow({ room, char, can, quests, none, onDone }: { room: string; char: string | null; can: boolean; quests: readonly QuestFace[]; none: string; onDone?: () => void }) {
  const [open, setOpen] = useState<string | null>(quests[0]?.id ?? null);
  const act = useQuestAct(onDone);
  if (!quests.length) return <p className={styles.why}>{none}</p>;
  const off = act.busy || !can || !char;
  return (
    <ul className={styles.list} data-testid="quest-list">
      {quests.map((q) => (
        <QuestItem key={q.id} q={q} open={open === q.id} onOpen={() => setOpen(open === q.id ? null : q.id)}>
          <div className={styles.acts}>
            {q.st === "open" ? (
              <Button data-k="btn pri" tone="solid" disabled={off} onClick={() => void act.run(() => w_quest_take(room, char!, q.id), T.took(q.n))} data-testid="quest-take">
                {T.take}
              </Button>
            ) : (
              <Button data-k="btn pri" tone="solid" disabled={off || !q.ready || !q.here} onClick={() => void act.run(() => w_quest_done(room, char!, q.id), T.finished(q.n))} data-testid="quest-done">
                {T.finish}
              </Button>
            )}
          </div>
        </QuestItem>
      ))}
    </ul>
  );
}
