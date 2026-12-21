"use client";

/**
 * 제어판 › 내 정보(F21 ① · 시안 12-8 p_me · D2 2-6 · 4-7 · D4 3-1 다).
 *
 * - 이름(닉네임) 바꾸기 = [이름 바꾸기]로 바로(같은 이름 · 닮은 이름은 안 돼요 — X1-79) · 역할 · 아이디(못 바꿔요).
 * - [비밀번호 바꾸기] → 창(지금 비밀번호 · 새 비밀번호 두 번 · PW_MIN). 바꾸면 다른 기기는 다시 로그인해야 해요(서버 — D2 2-4).
 * - 내가 지운 것: 휴지통에 있는 내 것 N개 · 주인 · 공동 작성자 = [휴지통에서 보기](휴지통 탭) /
 *   멤버 · 세계 전용 멤버 = 이 자리의 목록에서 [되살리기] · [영구 삭제](확인 창 — D2 4-6 "내 정보에서" · F21 ②).
 * - [탈퇴하기]("탈퇴"를 그대로 써야 눌려요 · 되돌릴 수 없어요) — 주인은 탈퇴 버튼 없이 안내 한 줄.
 * - 알림 설정(F22 · D4 9장 "[내 정보] 안"): [알림 설정] → 알림 종류 · 받는 방법 · 방해 금지 창(종 모양의 ⚙와 같은 창).
 * 누가: 본인만(멤버 · 세계 전용 멤버 · 공동 작성자 · 주인 — account.self). 승인 대기 · 손님은 제어판에 못 들어와요.
 */

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Button, ButtonLink } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { toastAfterNav } from "@/components/common/toast/afterNav";
import { useToast } from "@/components/common/toast/ToastProvider";
import { Card } from "@/features/admin/home/parts";
import { isOk } from "@/lib/auth/can";
import { NICK_LEN, PW_MIN } from "@/lib/config/limits";
import { account_leave, account_nickname, account_password, my_account, trash_list, trash_purge, trash_restore } from "@/lib/data";
import { targetOf, trashKindLabel, trashTitle } from "@/features/admin/trash/TrashTab";
import { ADMIN_TRASH as TM } from "@/lib/text/adminTrash";
import { shortDate } from "@/lib/text/date";
import trash from "@/features/admin/trash/trash.module.css";
import type { MyAccount, TrashItem } from "@/lib/data/types";
import { useCan, useDoor, useRefreshDoors, useViewer } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { ADMIN_ME as T } from "@/lib/text/adminMembers";
import { ROLE_LABEL } from "@/lib/text/labels";
import { cleanName } from "@/lib/text/names";
import { AskDialog, type AskSpec } from "@/features/admin/members/AskDialog";
import { openNotifySettings } from "@/features/notify/notifyUi";
import { SET } from "@/lib/text/notify";
import home from "@/features/admin/home/home.module.css";
import styles from "@/features/admin/members/members.module.css";

export function MeSection() {
  const ask = useCan();
  const toast = useToast();
  const router = useRouter();
  const refresh = useRefreshDoors();
  const can = isOk(ask("account.self"));
  const q = useDoor<MyAccount>("my_account", [], my_account, can);
  const tq = useDoor<TrashItem[]>("trash_list", [], trash_list, isOk(ask("trash.own")));
  const me = q.data?.ok ? q.data.data : null;
  const [name, setName] = useState<string | null>(null);
  const [nameErr, setNameErr] = useState<string | null>(null);
  const [pwOpen, setPwOpen] = useState(false);
  const [dlg, setDlg] = useState<AskSpec | null>(null);
  const nameId = useId();

  if (!can || !me) return null;
  const value = name ?? me.nickname;
  const clean = cleanName(value);
  const localErr = !clean ? T.nameErr : [...clean].length < NICK_LEN.min ? T.nameShort : null;
  const err = nameErr ?? (name !== null ? localErr : null);

  const saveName = async () => {
    if (localErr || clean === me.nickname) return;
    const r = await account_nickname(clean);
    if (!r.ok) {
      setNameErr(r.fields?.includes("nickname_taken") ? T.nameTaken : r.fields?.includes("nickname") ? T.nameShort : null);
      if (!r.fields) toast.show(T.nameErr);
      return;
    }
    setNameErr(null);
    setName(null);
    await refresh();
    toast.show(T.nameDone);
  };

  const leave = () =>
    setDlg({
      title: T.leaveTitle,
      body: T.leaveBody,
      ok: T.leave,
      danger: true,
      typed: T.leaveWord,
      testId: "me-leave-ask",
      run: async () => {
        const r = await account_leave(T.leaveWord);
        if (!r.ok) return false;
        toastAfterNav(T.leaveDone);
        router.replace(ROUTES.home);
        return true;
      },
    });

  return (
    <div className={home.g2} data-testid="me-section">
      <Card title={T.card}>
        <div className={home.row}>
          <div className={home.rowh}>
            <label className={home.lab} htmlFor={nameId}>
              {T.name}
            </label>
            <span className={home.cnt}>
              {[...value].length} / {NICK_LEN.max}
            </span>
          </div>
          <input
            id={nameId}
            className={home.inp}
            value={value}
            aria-invalid={err ? true : undefined}
            onChange={(e) => {
              setNameErr(null);
              setName([...e.target.value].slice(0, NICK_LEN.max).join(""));
            }}
            data-testid="me-name"
          />
          {err ? <p className={home.err}>{err}</p> : null}
          <Button style={{ alignSelf: "flex-start", marginTop: 8 }} onClick={() => void saveName()} disabled={!!localErr || clean === me.nickname} data-testid="me-name-save">
            {T.nameSave}
          </Button>
        </div>
        <ul className={styles.facts}>
          <li>
            <span>{T.role}</span>
            <b data-testid="me-role">{ROLE_LABEL[me.role]}</b>
          </li>
          <li>
            <span>{T.id}</span>
            <b>{me.login_id}</b>
          </li>
        </ul>
        <Button onClick={() => setPwOpen(true)} data-testid="me-pw">
          {T.pw}
        </Button>
        <p className={home.hint} style={{ marginTop: 8 }}>
          {me.role === "owner" ? T.pwHintOwner : T.pwHint}
        </p>
      </Card>

      <Card title={T.trashCard}>
        <MyTrash items={tq.data?.ok ? tq.data.data : []} canGo={isOk(ask("admin.misc"))} setDlg={setDlg} />
        <div className={styles.leaveBox}>
          {isOk(ask("account.leave")) ? (
            <Button tone="danger" onClick={leave} data-testid="me-leave">
              {T.leave}
            </Button>
          ) : (
            <p className={home.hint}>{T.ownerLeave}</p>
          )}
        </div>
      </Card>

      {isOk(ask("notify.own")) ? (
        <Card title={SET.meCard} testId="me-notify">
          <p className={home.hint}>{SET.meHint}</p>
          <Button style={{ alignSelf: "flex-start", marginTop: 8 }} onClick={() => openNotifySettings("kind")} data-testid="me-notify-open">
            {SET.title}
          </Button>
        </Card>
      ) : null}

      <PwDialog open={pwOpen} onClose={() => setPwOpen(false)} />
      <AskDialog spec={dlg} onClose={() => setDlg(null)} />
    </div>
  );
}

/** 휴지통에 있는 내 것 — 내가 지운 것만 셈(문이 이미 "볼 수 있는 것"만 줘요 · 누가 지웠는지로 다시 거름) */
function MyTrash({ items, canGo, setDlg }: { items: TrashItem[]; canGo: boolean; setDlg: (s: AskSpec | null) => void }) {
  const { data } = useViewer();
  const ask = useCan();
  const toast = useToast();
  const refresh = useRefreshDoors();
  const myId = data?.ok ? data.data.id : null;
  const mine = myId ? items.filter((t) => t.deleted_by === myId) : [];
  const restore = async (t: TrashItem) => {
    const r = await trash_restore([t.id]);
    await refresh();
    toast.show(r.ok ? TM.trash.restored(r.data.count) : r.error === "blocked" ? TM.trash.boardFirst : TM.failed);
  };
  const purge = (t: TrashItem) =>
    setDlg({
      title: TM.trash.purgeTitle(1),
      body: TM.trash.purgeBody,
      ok: TM.trash.purgeOk,
      danger: true,
      testId: "me-purge-ask",
      run: async () => {
        const r = await trash_purge([t.id]);
        await refresh();
        toast.show(r.ok ? TM.trash.purged(r.data.count) : TM.failed);
        return r.ok;
      },
    });
  return (
    <>
      <ul className={styles.facts}>
        <li>
          <span>{T.myTrash}</span>
          <b data-testid="me-trash-n">{T.myTrashN(mine.length)}</b>
        </li>
      </ul>
      {canGo ? (
        <ButtonLink href={`${ROUTES.admin("trash")}`}>{T.goTrash}</ButtonLink>
      ) : (
        <>
          <p className={home.hint}>{T.memberTrash}</p>
          {mine.length ? (
            <ul className={trash.mine} aria-label={TM.me.list} data-testid="me-trash-list">
              {mine.map((t) => {
                const title = trashTitle(t);
                const blocked = !isOk(ask("trash.restore", targetOf(t)));
                return (
                  <li key={t.id}>
                    <span className={home.chip}>{trashKindLabel(t)}</span>
                    <b title={title}>{title}</b>
                    <span className={trash.mineActs}>
                      <Button className={home.btnSm} onClick={() => void restore(t)} disabled={blocked} aria-label={TM.me.restoreOf(title)}>
                        {TM.me.restore}
                      </Button>
                      {/* 지운 세계의 영구 삭제는 주인만(세계형 · trash.purge) */}
                      {t.kind === "world" && !isOk(ask("trash.purge", targetOf(t))) ? null : (
                        <Button className={home.btnSm} tone="danger" onClick={() => purge(t)} aria-label={TM.me.purgeOf(title)}>
                          {TM.me.purge}
                        </Button>
                      )}
                    </span>
                    <small className={home.hint} style={{ gridColumn: "2 / -1" }}>
                      {shortDate(t.deleted_at)} · {TM.me.left(t.days_left)}
                      {blocked ? ` · ${TM.trash.boardFirst}` : ""}
                    </small>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className={home.hint}>{TM.me.empty}</p>
          )}
        </>
      )}
    </>
  );
}

/** 비밀번호 바꾸기 창(시안 12-8 dIsPw) — 세 칸을 다 채워야 눌려요 */
function PwDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [c, setC] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ids = [useId(), useId(), useId()];
  const localErr = b && [...b].length < PW_MIN ? T.pwShort : c && b !== c ? T.pwDiff : "";
  const dis = !a || [...b].length < PW_MIN || b !== c || busy;
  const close = () => {
    setA("");
    setB("");
    setC("");
    setErr(null);
    onClose();
  };
  const go = async () => {
    if (dis) return;
    setBusy(true);
    const r = await account_password({ current: a, next: b });
    setBusy(false);
    if (r.ok) {
      toast.show(T.pwDone);
      close();
      return;
    }
    setA("");
    if (r.error === "blocked") setErr(T.pwWrong(r.reason === "locked" ? 0 : (r.left ?? 0)));
    else if (r.fields?.includes("same")) setErr(T.pwSame);
    else setErr(T.pwShort);
  };
  const field = (i: number, label: string, v: string, set: (s: string) => void, auto: string) => (
    <div className={home.row} style={i === 2 ? { marginBottom: 0 } : undefined}>
      <label className={home.lab} htmlFor={ids[i]}>
        {label}
      </label>
      <input
        id={ids[i]}
        className={home.inp}
        type="password"
        value={v}
        autoComplete={auto}
        onChange={(e) => {
          setErr(null);
          set(e.target.value);
        }}
        data-testid={`me-pw-${i}`}
      />
    </div>
  );
  const shown = err ?? localErr;
  return (
    <Dialog
      open={open}
      onClose={close}
      title={T.pwTitle}
      keepOnOutside={!!(a || b || c)}
      testId="me-pw-dialog"
      footer={
        <>
          {dis && !shown ? <span className={styles.why}>{T.pwWhy}</span> : null}
          <Button onClick={close}>{T.cancel}</Button>
          <Button tone="solid" onClick={() => void go()} disabled={dis} data-testid="me-pw-ok">
            {T.pwOk}
          </Button>
        </>
      }
    >
      {field(0, T.pwCur, a, setA, "current-password")}
      {field(1, T.pwNew, b, setB, "new-password")}
      {field(2, T.pwNew2, c, setC, "new-password")}
      {shown ? (
        <p className={home.err} role="alert" data-testid="me-pw-err">
          {shown}
        </p>
      ) : null}
    </Dialog>
  );
}
