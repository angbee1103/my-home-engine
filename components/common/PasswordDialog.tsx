"use client";

/**
 * 비밀번호 창(D4 3-6 · 시안 13-1) — 비밀번호 글의 잠금 줄을 누르거나, 비밀번호 글의 주소로 왔을 때.
 *
 * - 확인은 문(post_unlock)이 해요. 화면은 비밀번호를 저장하지도 비교하지도 않아요.
 * - 틀리면 칸을 비우고 남은 횟수를 알려요. POSTPW_LOCK에 걸리면 위에 빨간 줄 + [열기]가 흐려져요.
 * - 열리면 그 브라우저에서 POSTPW_OPEN 동안 다시 묻지 않아요(통과표는 문이 관리 · 로그아웃하면 지워짐).
 * - 주인 · 쓴 사람에게는 이 창이 뜨지 않아요(문이 처음부터 글을 열어 줘요).
 */

import { useState } from "react";
import { post_unlock } from "@/lib/data";
import { useRefreshDoors } from "@/lib/data/useDoor";
import { PW_DIALOG } from "@/lib/text/list";
import { Button } from "./Button";
import { Dialog } from "./Dialog";
import { useToast } from "./toast/ToastProvider";
import styles from "./password.module.css";

export function PasswordDialog({ open, postId, onClose, onOpened }: { open: boolean; postId: string | null; onClose: () => void; onOpened: (id: string) => void }) {
  const toast = useToast();
  const refresh = useRefreshDoors();
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [locked, setLocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [forPost, setForPost] = useState(postId);
  // 다른 글을 열면 처음 모습으로
  if (postId !== forPost) {
    setForPost(postId);
    setPw("");
    setErr("");
    setLocked(false);
    setShow(false);
  }

  const close = () => {
    setPw("");
    setErr("");
    onClose();
  };

  async function submit() {
    if (!postId || locked || busy) return;
    if (!pw) return setErr(PW_DIALOG.empty);
    setBusy(true);
    const res = await post_unlock(postId, pw).catch(() => null);
    setBusy(false);
    setPw("");
    if (res?.ok) {
      setErr("");
      refresh(); // 열린 글을 다시 받아요(사람은 그대로)
      onOpened(postId);
      return;
    }
    if (res && res.error === "blocked") {
      if (res.reason === "locked") {
        setLocked(true);
        setErr("");
      } else setErr(PW_DIALOG.wrong(res.left ?? 0));
      return;
    }
    close();
    toast.show("이미 지워졌거나 찾을 수 없어요");
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title={PW_DIALOG.title}
      keepOnOutside={pw.length > 0}
      testId="password-dialog"
      footer={
        <>
          <Button onClick={close}>{PW_DIALOG.cancel}</Button>
          <Button tone="solid" disabled={locked || busy} onClick={() => void submit()} data-testid="pw-open">
            {PW_DIALOG.open}
          </Button>
        </>
      }
    >
      <p>{PW_DIALOG.sub}</p>
      {locked && (
        <p className={styles.alert} role="alert" data-testid="pw-locked">
          {PW_DIALOG.locked}
        </p>
      )}
      <form
        className={styles.row}
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className={styles.label} htmlFor="post-pw">
          {PW_DIALOG.label}
        </label>
        <div className={styles.field}>
          <input
            id="post-pw"
            type={show ? "text" : "password"}
            value={pw}
            autoComplete="off"
            aria-invalid={err ? "true" : undefined}
            aria-describedby={err ? "post-pw-err" : undefined}
            disabled={locked}
            onChange={(e) => {
              setPw(e.target.value);
              setErr("");
            }}
          />
          <Button aria-pressed={show} aria-label={PW_DIALOG.showLabel} onClick={() => setShow((s) => !s)}>
            {show ? PW_DIALOG.hide : PW_DIALOG.show}
          </Button>
        </div>
        {err && (
          <p id="post-pw-err" className={styles.err} role="alert" data-testid="pw-error">
            {err}
          </p>
        )}
      </form>
    </Dialog>
  );
}
