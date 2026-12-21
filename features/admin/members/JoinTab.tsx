"use client";

/**
 * 제어판 › 멤버 › [가입 방식] 탭(시안 12-5 p_m_join · D2 2-2 · D4 8장).
 *
 * - 가입 받기(신청 받고 승인 · 초대 코드로만 · 받지 않음) · 가입 질문 · 연령 안내 = [저장] 줄로(memberDraft).
 * - 초대 코드: [+ 코드 만들기](끝나는 날 · 쓸 수 있는 횟수 → 바로) · 줄마다 [복사] · [지우기](확인 창 · 되돌릴 수 없어요).
 *   "초대 코드로만"이 아니어도 코드를 만들어 둘 수 있어요(시안 그대로 · 한 줄 안내).
 * 누가: 주인 · "가입 방식"을 맡은 공동 작성자(join.config · invite.manage).
 */

import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { EmptyState } from "@/components/common/EmptyState";
import { useToast } from "@/components/common/toast/ToastProvider";
import { Card, Segs, TextRow, Toggle } from "@/features/admin/home/parts";
import { isOk } from "@/lib/auth/can";
import { AGE_TEXT_MAX, INVITE_CODE, JOIN_Q_MAX } from "@/lib/config/limits";
import { invite_create, invite_delete } from "@/lib/data";
import type { InviteItem, JoinMode } from "@/lib/data/types";
import { useCan } from "@/lib/data/useDoor";
import { ADMIN_MEMBERS } from "@/lib/text/adminMembers";
import { shortDate } from "@/lib/text/date";
import { cleanName } from "@/lib/text/names";
import { AskDialog, type AskSpec } from "./AskDialog";
import { useMemberDraft } from "./memberDraft";
import home from "@/features/admin/home/home.module.css";
import styles from "./members.module.css";

const T = ADMIN_MEMBERS.join;
type Days = (typeof INVITE_CODE.expiryDays)[number];
type Uses = (typeof INVITE_CODE.uses)[number];
const key = (v: number | null) => (v === null ? "none" : String(v));

function inviteLine(i: InviteItem, now = Date.now()): string {
  const past = i.expires_at !== null && Date.parse(i.expires_at) <= now;
  return [i.made_at ? T.made(shortDate(i.made_at)) : null, T.usesLeft(i.uses_left), T.until(i.expires_at ? shortDate(i.expires_at) : null, past)].filter(Boolean).join(" · ");
}

export function JoinTab() {
  const ask = useCan();
  const toast = useToast();
  const md = useMemberDraft();
  const [dlg, setDlg] = useState<AskSpec | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [days, setDays] = useState<Days>(INVITE_CODE.defaultExpiryDays);
  const [uses, setUses] = useState<Uses>(INVITE_CODE.defaultUses);
  const [busy, setBusy] = useState(false);
  const j = md.join;
  if (!md.canJoin || !j) return null;
  // "가입 승인"을 공동 작성자에게도 맡겼나(안내 글 "주인이나 공동 작성자가") — 맡기기 값은 주인만 받아서, 공동 작성자는 자기가 맡았는지로
  const coToo = md.delegates ? md.delegates.approve : isOk(ask("join.approve", {}));
  const invites = md.joinServer?.invites ?? [];
  const mode = j.mode; // 고치는 중인 값으로 안내해요(저장 전에도 바로)

  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.show(T.copied(code));
    } catch {
      toast.show(ADMIN_MEMBERS.list.copyFailed);
    }
  };
  const del = (code: string) =>
    setDlg({
      title: T.delTitle(code),
      body: T.delBody,
      ok: T.del,
      danger: true,
      testId: "invite-del-ask",
      run: async () => {
        const r = await invite_delete(code);
        await md.reload();
        toast.show(r.ok ? T.delDone : ADMIN_MEMBERS.failed);
        return true;
      },
    });
  const make = async () => {
    setBusy(true);
    const r = await invite_create({ days, uses });
    setBusy(false);
    if (!r.ok) {
      toast.show(ADMIN_MEMBERS.failed);
      return;
    }
    await md.reload();
    setNewOpen(false);
    toast.show(T.newDone(r.data.code));
  };

  return (
    <div className={home.g2} data-testid="join-tab">
      <Card title={T.card}>
        <div className={home.row}>
          <Segs<JoinMode>
            label={T.modeLab}
            items={(["open", "invite", "closed"] as const).map((m) => [m, T.modes[m]])}
            value={j.mode}
            onPick={(m) => md.setJoin({ mode: m })}
            testId="join-mode"
          />
          <p className={home.hint}>{j.mode === "open" ? T.modeTxt.open(coToo) : T.modeTxt[j.mode]}</p>
        </div>
        <TextRow label={T.q} value={j.join_q} max={JOIN_Q_MAX} onChange={(v) => md.setJoin({ join_q: v })} testId="join-q" />
        <Toggle on={j.age_on} onChange={(v) => md.setJoin({ age_on: v })} label={T.age} sub={T.ageSub} testId="join-age" />
        {j.age_on ? (
          <div style={{ marginTop: 6 }}>
            <TextRow label={T.ageText} value={j.age_text} max={AGE_TEXT_MAX} onChange={(v) => md.setJoin({ age_text: v })} err={cleanName(j.age_text) ? null : T.ageErr} testId="join-age-text" last />
          </div>
        ) : null}
        <p className={home.hint} style={{ marginTop: 12 }}>{T.takes}</p>
      </Card>

      <Card title={T.invCard} testId="invite-card">
        {mode !== "invite" ? <p className={home.hint} style={{ marginBottom: 10 }}>{mode === "closed" ? T.invClosed : T.invOff}</p> : null}
        {!invites.length ? (
          <EmptyState text={T.invEmpty} />
        ) : (
          <ul className={styles.invs}>
            {invites.map((i) => (
              <li key={i.code} className={styles.inv} data-testid={`invite-${i.code}`}>
                <div className={styles.invInfo}>
                  <code className={styles.code}>{i.code}</code>
                  <small className={styles.sub}>{inviteLine(i)}</small>
                </div>
                <div className={styles.invActs}>
                  <Button className={home.btnSm} onClick={() => void copy(i.code)} aria-label={T.copyOf(i.code)}>
                    {T.copy}
                  </Button>
                  <Button className={home.btnSm} tone="danger" onClick={() => del(i.code)} aria-label={T.delOf(i.code)}>
                    {T.del}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <Button style={{ marginTop: 12 }} onClick={() => setNewOpen(true)} disabled={!isOk(ask("invite.manage"))} data-testid="invite-new">
          {T.newBtn}
        </Button>
      </Card>

      <Dialog
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title={T.newTitle}
        testId="invite-new-dialog"
        footer={
          <>
            <Button onClick={() => setNewOpen(false)}>{ADMIN_MEMBERS.cancel}</Button>
            <Button tone="solid" onClick={() => void make()} disabled={busy} data-testid="invite-new-ok">
              {T.newOk}
            </Button>
          </>
        }
      >
        <div className={home.row}>
          <p className={home.lab}>{T.untilLab}</p>
          <Segs<string> label={T.untilLab} items={INVITE_CODE.expiryDays.map((d) => [key(d), T.days(d)])} value={key(days)} onPick={(v) => setDays((v === "none" ? null : Number(v)) as Days)} />
        </div>
        <div className={home.row} style={{ marginBottom: 0 }}>
          <p className={home.lab}>{T.timesLab}</p>
          <Segs<string> label={T.timesLab} items={INVITE_CODE.uses.map((u) => [key(u), T.times(u)])} value={key(uses)} onPick={(v) => setUses((v === "none" ? null : Number(v)) as Uses)} />
        </div>
      </Dialog>
      <AskDialog spec={dlg} onClose={() => setDlg(null)} />
    </div>
  );
}
