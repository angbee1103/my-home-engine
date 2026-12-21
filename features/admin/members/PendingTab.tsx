"use client";

/**
 * 제어판 › 멤버 › [가입 승인] 탭(시안 12-5 · 12-6 p_m_pending · D2 2-3 · D4 3-1 다).
 *
 * - 카드마다: 닉네임 · 신청한 날 · 아이디 · "홈 멤버로 가입 신청" · 가입 질문 답(안 썼으면 "(답 안 씀)") · 연령 안내 확인 · 받을 역할 · [승인] · [거절].
 * - 받을 역할: 주인 = 멤버 · 공동 작성자 / "가입 승인"을 맡은 공동 작성자 = 멤버만(공동 작성자를 만들 수 없어요). 세계형을 쓰는 홈이면 세계 전용 멤버도.
 * - 세계 초대 링크로 온 신청이면 〈○○ 세계의 초대 링크로 옴〉 한 줄이 붙고, 받을 역할이 세계 전용 멤버로 골라져 있어요(D6a 4-4).
 * - [승인]은 바로(시안) · [거절]은 확인 창(되돌릴 수 없어요).
 * 누가 보나: 주인 · "가입 승인"을 맡은 공동 작성자(join.approve) — 가입 질문 답 · 아이디는 이 사람들만 받아요(D2 4-7).
 */

import { useState } from "react";
import { Button } from "@/components/common/Button";
import { EmptyState } from "@/components/common/EmptyState";
import { useToast } from "@/components/common/toast/ToastProvider";
import { isOk } from "@/lib/auth/can";
import type { Role } from "@/lib/config/keys";
import { join_decide, join_pending_list } from "@/lib/data";
import type { PendingApplicant } from "@/lib/data/types";
import { useCan, useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { ADMIN_MEMBERS } from "@/lib/text/adminMembers";
import { shortDate } from "@/lib/text/date";
import { ROLE_LABEL } from "@/lib/text/labels";
import { useWorldHome } from "@/features/world/useWorldHome";
import { WT } from "@/lib/world/text";
import { AskDialog, type AskSpec } from "./AskDialog";
import { useMemberDraft } from "./memberDraft";
import home from "@/features/admin/home/home.module.css";
import styles from "./members.module.css";

const T = ADMIN_MEMBERS.pending;

export function usePendingCount(enabled: boolean): number {
  const q = useDoor<PendingApplicant[]>("join_pending_list", [], join_pending_list, enabled);
  return q.data?.ok ? q.data.data.length : 0;
}

export function PendingTab() {
  const ask = useCan();
  const toast = useToast();
  const refresh = useRefreshDoors();
  const md = useMemberDraft();
  const can = isOk(ask("join.approve", {}));
  const q = useDoor<PendingApplicant[]>("join_pending_list", [], join_pending_list, can);
  const list = q.data?.ok ? q.data.data : [];
  const [pick, setPick] = useState<Record<string, Role>>({});
  const [dlg, setDlg] = useState<AskSpec | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const worldOn = useWorldHome()?.on === true;
  const roles = (["member", "co", "world_only"] as const).filter((r) => isOk(ask("join.approve", { to: r, world_on: worldOn })));
  const roleFor = (p: PendingApplicant): Role => pick[p.id] ?? (p.via && roles.includes("world_only") ? "world_only" : "member");
  // 가입 방식은 서버 값으로(고치는 중인 값이 아니라 — 지금 홈에 걸린 것)
  const mode = md.joinServer?.mode;
  const note = mode === "closed" ? T.noteClosed : mode === "invite" ? T.noteInvite : "";

  const approve = async (p: PendingApplicant) => {
    const to = roleFor(p) as "member" | "co" | "world_only";
    setBusy(p.id);
    const r = await join_decide(p.id, { approve: true, to });
    setBusy(null);
    await refresh();
    toast.show(r.ok ? T.okDone(p.nickname, ROLE_LABEL[to]) : r.error === "notfound" ? ADMIN_MEMBERS.gone : ADMIN_MEMBERS.failed);
  };
  const reject = (p: PendingApplicant) =>
    setDlg({
      title: T.noTitle(p.nickname),
      body: T.noBody,
      ok: T.noOk,
      danger: true,
      testId: "pending-reject-ask",
      run: async () => {
        const r = await join_decide(p.id, { approve: false });
        await refresh();
        toast.show(r.ok ? T.noDone : r.error === "notfound" ? ADMIN_MEMBERS.gone : ADMIN_MEMBERS.failed);
        return true;
      },
    });

  if (!can) return null;
  return (
    <div data-testid="pending-tab">
      {note ? <p className={home.hint} style={{ marginBottom: 10 }}>{note}</p> : null}
      {q.data && !list.length ? (
        <EmptyState text={T.empty} />
      ) : (
        <div className={styles.pgrid}>
          {list.map((p) => (
            <article key={p.id} className={styles.pcard} data-testid={`pending-${p.id}`}>
              <div className={styles.phead}>
                <b className={styles.pname}>{p.nickname}</b>
                <span className={styles.sub}>{T.applied(shortDate(p.applied_at))}</span>
              </div>
              <span className={styles.sub}>{T.uid(p.login_id)}</span>
              {p.via ? (
                p.via.map((x, i) => (
                  <span key={i} className={`${home.chip} ${styles.via}`} data-testid="pending-via">
                    {x.world ? WT.link.via(x.world, x.by) : worldOn ? WT.link.viaGone : WT.link.viaOff}
                  </span>
                ))
              ) : (
                <span className={home.chip}>{T.want}</span>
              )}
              <span className={styles.plab}>{T.ansLab}</span>
              <div className={p.answer ? styles.pans : `${styles.pans} ${styles.noAns}`}>{p.answer ?? T.noAns}</div>
              {p.age_ok === null ? null : <span className={styles.sub}>{p.age_ok ? T.ageOk : T.ageNo}</span>}
              <div className={styles.pacts}>
                <label className={styles.pick} data-wide={roleFor(p) === "world_only" ? "1" : undefined}>
                  <span className={styles.vh}>{T.roleOf(p.nickname)}</span>
                  <select className={styles.sel} value={roleFor(p)} onChange={(e) => setPick({ ...pick, [p.id]: e.target.value as Role })} disabled={roles.length < 2}>
                    {roles.map((r) => (
                      <option key={r} value={r}>
                        {T.asRole(ROLE_LABEL[r])}
                      </option>
                    ))}
                  </select>
                </label>
                <Button tone="solid" onClick={() => void approve(p)} disabled={busy === p.id} aria-label={T.okOf(p.nickname)} data-testid={`pending-ok-${p.id}`}>
                  {T.ok}
                </Button>
                <Button tone="danger" onClick={() => reject(p)} aria-label={T.noOf(p.nickname)} data-testid={`pending-no-${p.id}`}>
                  {T.no}
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}
      <AskDialog spec={dlg} onClose={() => setDlg(null)} />
    </div>
  );
}
