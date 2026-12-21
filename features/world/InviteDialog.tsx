"use client";
/**
 * [초대하기] 창(시안 10-5 · D6a 15장 ③) — 탭 둘: 멤버 고르기 / 초대 링크(링크 쪽은 시안에 없어서 12-5 "초대 코드 만들기" 창과 같은 모양).
 * 그 세계의 GM · 공동 GM만 열어요. 닉네임과 "세계 전용 멤버" 표시만 보여요(아이디 · 가입한 날은 안 와요).
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { Pager } from "@/components/common/list/Pager";
import { useToast } from "@/components/common/toast/ToastProvider";
import { AskDialog, type AskSpec } from "@/features/admin/members/AskDialog";
import { useDoor } from "@/lib/data/useDoor";
import { ADMIN_MEMBERS } from "@/lib/text/adminMembers";
import { shortDate } from "@/lib/text/date";
import { w_invite_cancel, w_invite_people, w_invite_send, w_link_delete, w_link_list, w_link_make } from "@/lib/world/data";
import { WORLD_FIND, WORLD_INVITE, WORLD_LIMITS } from "@/lib/world/limits";
import { linkUrl } from "@/lib/world/linkCarry";
import { WT } from "@/lib/world/text";
import type { WorldLink } from "@/lib/world/types";
import { useAct } from "./useAct";
import styles from "./world.module.css";

const I = WT.invite;
const J = ADMIN_MEMBERS.join;

export function InviteDialog({ worldId, name, open, onClose }: { worldId: string; name: string; open: boolean; onClose: () => void }) {
  const act = useAct();
  const [tab, setTab] = useState<"pick" | "link">("pick");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<AskSpec | null>(null);
  const shut = () => {
    setPicked([]);
    setTab("pick");
    onClose();
  };
  const send = async () => {
    if (busy || !picked.length) return;
    setBusy(true);
    if (await act(() => w_invite_send(worldId, picked), I.sent(picked.length))) setPicked([]);
    setBusy(false);
  };
  return (
    <>
      <Dialog
        open={open}
        onClose={shut}
        title={I.title(name)}
        keepOnOutside={picked.length > 0}
        testId="world-invite"
        footer={
          <>
            <Button onClick={shut}>{WT.close}</Button>
            {tab === "pick" ? (
              <Button tone="solid" onClick={() => void send()} disabled={busy || !picked.length} data-testid="invite-send">
                {I.send(picked.length)}
              </Button>
            ) : null}
          </>
        }
      >
        <div className={styles.tabs} role="group" aria-label={I.tabList}>
          {(["pick", "link"] as const).map((t) => (
            <button key={t} type="button" aria-pressed={t === tab} onClick={() => setTab(t)} data-testid={`invite-tab-${t}`}>
              {I.tabs[t]}
            </button>
          ))}
        </div>
        {open ? tab === "pick" ? <PickTab worldId={worldId} picked={picked} setPicked={setPicked} onAsk={setAsk} /> : <LinkTab worldId={worldId} onAsk={setAsk} /> : null}
      </Dialog>
      <AskDialog spec={ask} onClose={() => setAsk(null)} />
    </>
  );
}

function PickTab({ worldId, picked, setPicked, onAsk }: { worldId: string; picked: string[]; setPicked: (p: string[]) => void; onAsk: (a: AskSpec) => void }) {
  const act = useAct();
  const [q, setQ] = useState("");
  const [at, setAt] = useState(1);
  const r = useDoor("w_invite_people", [worldId], () => w_invite_people(worldId), true, true);
  const all = (r.data?.ok ? r.data.data : []).filter((m) => m.nickname.toLowerCase().includes(q.trim().toLowerCase()));
  const pages = Math.max(1, Math.ceil(all.length / WORLD_FIND.invitePer));
  const page = Math.min(at, pages);
  const full = picked.length >= WORLD_LIMITS.people.max;
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  return (
    <>
      <p className={styles.small}>{I.pickNote}</p>
      <input className={styles.input} value={q} maxLength={WORLD_FIND.q} placeholder={WT.pickPh} aria-label={WT.pickPh} onChange={(e) => (setQ(e.target.value), setAt(1))} data-testid="invite-find" />
      <ul className={`${styles.picks} ${styles.invites}`}>
        {all.slice((page - 1) * WORLD_FIND.invitePer, page * WORLD_FIND.invitePer).map((m) => {
          const on = picked.includes(m.id);
          return (
            <li key={m.id} data-testid="invite-row">
              <button type="button" aria-pressed={on} disabled={m.seat !== null || m.applied || (!on && full)} onClick={() => toggle(m.id)}>
                <span>
                  {m.nickname}
                  {m.world_only ? <small>{I.worldOnly}</small> : null}
                </span>
                <small>{m.applied && m.seat !== "in" && m.seat !== "gm" && m.seat !== "cogm" ? I.applied : m.seat ? I.seat[m.seat] : on ? I.picked : ""}</small>
              </button>
              {m.seat === "invited" && !m.applied ? (
                <Button
                  aria-label={I.cancelOf(m.nickname)}
                  onClick={() => onAsk({ title: I.cancelAsk(m.nickname), body: <p>{I.cancelBody}</p>, ok: I.cancel, danger: true, testId: "invite-cancel-ask", run: async () => (await act(() => w_invite_cancel(worldId, m.id), I.canceled(m.nickname)), true) })}
                >
                  {I.cancel}
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {r.data && !all.length ? <p className={styles.small}>{WT.pickNone}</p> : null}
      <Pager page={page} pages={pages} onGo={setAt} />
    </>
  );
}

const keyOf = (v: number | null) => (v === null ? "none" : String(v));

function LinkTab({ worldId, onAsk }: { worldId: string; onAsk: (a: AskSpec) => void }) {
  const act = useAct();
  const toast = useToast();
  const [days, setDays] = useState<number | null>(WORLD_INVITE.days0);
  const [uses, setUses] = useState<number | null>(WORLD_INVITE.uses0);
  const [busy, setBusy] = useState(false);
  const [at, setAt] = useState(1);
  const [now] = useState(() => Date.now());
  const r = useDoor("w_link_list", [worldId], () => w_link_list(worldId), true, true);
  const all = r.data?.ok ? r.data.data : [];
  const pages = Math.max(1, Math.ceil(all.length / WORLD_FIND.linkPer));
  const page = Math.min(at, pages);
  const line = (l: WorldLink) =>
    [J.made(shortDate(l.made_at)), l.by ? I.by(l.by) : null, J.usesLeft(l.uses_left), J.until(l.expires_at ? shortDate(l.expires_at) : null, l.expires_at !== null && Date.parse(l.expires_at) <= now)].filter(Boolean).join(" · ");
  const copy = async (l: WorldLink) => {
    try {
      await navigator.clipboard.writeText(linkUrl(window.location.origin, l.token));
      toast.show(I.copied);
    } catch {
      toast.show(ADMIN_MEMBERS.list.copyFailed);
    }
  };
  const make = async () => {
    if (busy) return;
    setBusy(true);
    await act(() => w_link_make(worldId, { days, uses }), I.made);
    setAt(1);
    setBusy(false);
  };
  return (
    <>
      <p className={styles.small}>{I.linkNote}</p>
      {all.length ? (
        <ul className={styles.links}>
          {all.slice((page - 1) * WORLD_FIND.linkPer, page * WORLD_FIND.linkPer).map((l) => (
            <li key={l.id} data-testid="invite-link">
              <span>
                <code>…/invite#{l.token.slice(0, 8)}…</code>
                <small>{line(l)}</small>
              </span>
              <Button onClick={() => void copy(l)}>{I.copy}</Button>
              <Button tone="danger" onClick={() => onAsk({ title: I.delAsk, body: <p>{I.delBody}</p>, ok: J.del, danger: true, testId: "link-del-ask", run: async () => (await act(() => w_link_delete(worldId, l.id), I.deleted), true) })}>
                {J.del}
              </Button>
            </li>
          ))}
        </ul>
      ) : r.data ? (
        <p className={styles.small}>{I.linkEmpty}</p>
      ) : null}
      <Pager page={page} pages={pages} onGo={setAt} />
      <div className={styles.newLink}>
        {(
          [
            [J.untilLab, WORLD_INVITE.days, days, setDays, J.days],
            [J.timesLab, WORLD_INVITE.uses, uses, setUses, J.times],
          ] as const
        ).map(([lab, list, cur, set, text]) => (
          <div key={lab}>
            <p className={styles.small}>{lab}</p>
            <div className={styles.segs} role="group" aria-label={lab}>
              {list.map((x) => (
                <button key={keyOf(x)} type="button" aria-pressed={x === cur} onClick={() => set(x)}>
                  {text(x)}
                </button>
              ))}
            </div>
          </div>
        ))}
        <Button tone="solid" onClick={() => void make()} disabled={busy} data-testid="invite-link-make">
          {I.make}
        </Button>
      </div>
    </>
  );
}
