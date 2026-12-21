"use client";

/**
 * 못 들어가는 화면 여섯(D4 3-7 · 시안 13-1 "권한 없는 경우").
 *
 * - `Gate`: 어느 화면인지(kind)를 받아 그려요.
 * - `DoorGate`: 문이 돌려준 오류(forbidden · notfound)를 받아, 보는 사람에 맞는 화면을 골라 그려요.
 * - 남의 비공개 글 · 지워진 글 · 없는 글은 **똑같은 화면**이에요(있다는 것도 알리지 않아요).
 */

import { usePathname } from "next/navigation";
import { get_home, join_cancel, my_application } from "@/lib/data";
import type { MyApplication } from "@/lib/data/types";
import { useDoor, useViewer } from "@/lib/data/useDoor";
import type { Role } from "@/lib/config/keys";
import { ROUTES } from "@/lib/routes";
import { shortDate } from "@/lib/text/date";
import { GATE_ACTION_LABEL, gateContent, gateForAdmin, gateForDoor, type GateAction, type GateKind } from "@/lib/text/gate";
import { CANCEL_JOIN, WAIT } from "@/lib/text/login";
import { Button, ButtonLink } from "./Button";
import { useDelete } from "./delete/DeleteProvider";
import styles from "./gate.module.css";

type GateProps = {
  kind: GateKind;
  role: Role;
  joinOpen: boolean;
  /** 로그인한 뒤 돌아올 곳(처음 값: 지금 주소) */
  next?: string;
};

export function Gate({ kind, role, joinOpen, next }: GateProps) {
  const pathname = usePathname();
  const del = useDelete();
  const c = gateContent(kind, { role, joinOpen });

  const button = (a: GateAction, i: number) => {
    const tone = i === 0 ? "solid" : "plain";
    const label = GATE_ACTION_LABEL[a];
    if (a === "login") return <ButtonLink key={a} href={ROUTES.login(next ?? pathname ?? "/")} tone={tone}>{label}</ButtonLink>;
    if (a === "join") return <ButtonLink key={a} href={ROUTES.join} tone={tone}>{label}</ButtonLink>;
    if (a === "worlds") return <ButtonLink key={a} href={ROUTES.myWorlds} tone={tone}>{label}</ButtonLink>;
    if (a === "home") return <ButtonLink key={a} href={ROUTES.home} tone={tone}>{label}</ButtonLink>;
    return (
      <Button
        key={a}
        tone="danger"
        onClick={() =>
          del.ask({
            kind: "hard",
            verb: "지우기",
            anchor: null,
            question: CANCEL_JOIN.question,
            lines: [...CANCEL_JOIN.lines],
            cancelLabel: CANCEL_JOIN.keep,
            confirmLabel: CANCEL_JOIN.confirm,
            doneText: CANCEL_JOIN.done,
            run: () => join_cancel(),
          })
        }
      >
        {label}
      </Button>
    );
  };

  return (
    <section className={styles.gate} data-testid="gate" data-gate={kind} aria-labelledby="gate-title">
      <div className={styles.card}>
        <span className={styles.mark} aria-hidden="true">
          <LockMark notfound={kind === "notfound"} />
        </span>
        <h1 id="gate-title" className={styles.title}>
          {c.title}
        </h1>
        {c.sub && <p className={styles.sub}>{c.sub}</p>}
        {kind === "admin_pending" && <PendingInfo />}
        <div className={styles.acts}>{c.actions.map(button)}</div>
      </div>
    </section>
  );
}

/** 승인 대기가 제어판 주소로 왔을 때 — 승인 대기 화면과 같은 신청 한 줄 · 안내(시안 12-1 ~ 12-8 isPending · F23 다-04) */
function PendingInfo() {
  const app = useDoor<MyApplication>("my_application", [], my_application);
  const a = app.data?.ok ? app.data.data : null;
  return (
    <>
      {a && <p className={styles.sub}>{WAIT.line(a.nickname, a.login_id, shortDate(a.applied_at))}</p>}
      <div className={styles.box} role="status">
        {WAIT.waitBox}
      </div>
    </>
  );
}

function LockMark({ notfound }: { notfound: boolean }) {
  return notfound ? (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5M8.8 8.8l4.4 4.4M13.2 8.8l-4.4 4.4" />
    </svg>
  ) : (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
      <rect x="5" y="10.5" width="14" height="9.5" />
      <path d="M8.5 10.5V7.5a3.5 3.5 0 017 0v3" />
    </svg>
  );
}

/** 보는 사람 · 가입 방식을 문에서 읽어 와요 */
function useGateContext(): { role: Role; joinOpen: boolean; ready: boolean } {
  const viewer = useViewer();
  const home = useDoor("get_home", [], get_home);
  const role: Role = viewer.data?.ok ? viewer.data.data.role : "guest";
  const joinOpen = home.data?.ok ? home.data.data.join_mode !== "closed" : false;
  return { role, joinOpen, ready: !!viewer.data && !!home.data };
}

/** 문이 막았을 때(글 · 게시판 주소) */
export function DoorGate({ error, next }: { error: "forbidden" | "notfound"; next?: string }) {
  const { role, joinOpen, ready } = useGateContext();
  if (!ready && error === "forbidden") return null; // 누구인지 알기 전에는 그리지 않아요(잘못된 안내가 잠깐 보이지 않게)
  return <Gate kind={gateForDoor(error, role)} role={role} joinOpen={joinOpen} next={next} />;
}

/** 제어판 주소(F20 · F21이 씀). 들어갈 수 있으면 null */
export function AdminGate({ next }: { next?: string }) {
  const { role, joinOpen, ready } = useGateContext();
  if (!ready) return null;
  const kind = gateForAdmin(role);
  return kind ? <Gate kind={kind} role={role} joinOpen={joinOpen} next={next} /> : null;
}
