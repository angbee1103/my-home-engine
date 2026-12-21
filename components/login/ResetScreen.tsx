"use client";

/**
 * 비밀번호 다시 정하기(시안 13-1 · 13-2 · D2 2-5 · D4 7장) — 메일 없음, 주인(또는 "멤버 관리"를 맡은 공동 작성자)이 만든 코드로.
 *
 * ① 아이디 + 코드 [다음] — 틀리면 한 가지 문구(아이디 · 코드 · 시간 · 이미 씀을 구분하지 않음) + 남은 횟수 · RESET_LOCK
 * ② 새 비밀번호 두 번 [비밀번호 바꾸기] — 문이 코드를 한 번 더 확인해요(X1-82)
 * ③ "비밀번호를 바꿨어요" [로그인하러 가기] — 로그인 화면에 아이디가 채워져요(주소에는 안 넣음)
 * 아이디 · 코드는 이 화면의 메모리에만 있어요(새로 고치면 처음부터).
 */

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/common/Button";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { ID_LEN, PW_MIN, RESET_FORM } from "@/lib/config/limits";
import { reset_check, reset_set } from "@/lib/data";
import { ROUTES } from "@/lib/routes";
import { JOIN, OFFLINE, RESET, SHOW_PW } from "@/lib/text/login";
import { Alert, PasswordField, TextField, loginStyles as styles } from "./Fields";
import { LoginFrame } from "./LoginFrame";
import { carryLoginId, clearLoginId, peekLoginId } from "./prefill";

const len = (s: string) => [...s].length;

export function ResetScreen() {
  const router = useRouter();
  const guard = useSaveGuard();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [id, setId] = useState(peekLoginId);
  useEffect(clearLoginId, []);
  const [code, setCode] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [show, setShow] = useState(false);
  const [tried, setTried] = useState(false);
  const [err, setErr] = useState("");
  const [locked, setLocked] = useState(false);
  const [busy, setBusy] = useState(false);

  const fail = (res: { error: string; reason?: string; left?: number }) => {
    if (res.error === "blocked" && res.reason === "locked") {
      setLocked(true);
      setErr("");
    } else if (res.error === "blocked") {
      setErr(RESET.wrong(res.left ?? 0));
      setCode("");
    }
  };

  async function next(e?: FormEvent) {
    e?.preventDefault();
    if (locked || busy) return;
    if (!id || !code) {
      setTried(true);
      return;
    }
    setBusy(true);
    const res = await reset_check({ login_id: id, code }).catch(() => null);
    setBusy(false);
    if (!res) return setErr(`${OFFLINE.title} · ${OFFLINE.sub}`);
    if (res.ok) {
      setStep(2);
      setTried(false);
      setErr("");
      return;
    }
    fail(res);
  }

  async function setNew(e?: FormEvent) {
    e?.preventDefault();
    if (busy) return;
    if (len(pw) < PW_MIN || pw2 !== pw) {
      setTried(true);
      return;
    }
    setBusy(true);
    const res = await guard(() => reset_set({ login_id: id, code, password: pw }));
    setBusy(false);
    if (!res) return;
    if (res.ok) {
      setPw("");
      setPw2("");
      setCode("");
      setStep(3);
      return;
    }
    // 코드가 그사이 끝났으면(시간 · 다른 기기에서 씀) 처음 걸음으로
    setStep(1);
    fail(res);
  }

  const pwErr = pw ? (len(pw) < PW_MIN ? JOIN.err.pwShort(len(pw)) : "") : tried ? RESET.pwEmpty : "";
  const pw2Err = pw2 ? (pw2 !== pw ? JOIN.err.pw2Diff : "") : tried ? JOIN.err.pw2Empty : "";

  return (
    <LoginFrame title={RESET.title} testId={`reset-${step}`}>
      {step === 1 && (
        <>
          <h1>{RESET.title}</h1>
          <p className={styles.sub}>{RESET.sub}</p>
          {locked && <Alert>{RESET.locked}</Alert>}
          {!locked && err && <Alert>{err}</Alert>}
          <form onSubmit={next} noValidate>
            <TextField
              id="reset-id"
              label={RESET.id}
              value={id}
              onChange={(e) => {
                setId(e.target.value.trim().toLowerCase().slice(0, ID_LEN.max));
                setErr("");
              }}
              error={tried && !id ? RESET.idEmpty : undefined}
              autoComplete="username"
              autoCapitalize="off"
              spellCheck={false}
            />
            <TextField
              id="reset-code"
              label={RESET.code}
              value={code}
              onChange={(e) => {
                setCode(e.target.value.trim().toUpperCase().slice(0, RESET_FORM.length));
                setErr("");
              }}
              error={tried && !code ? RESET.codeEmpty : undefined}
              hint={RESET.codeHint}
              placeholder={RESET.codePlaceholder}
              autoComplete="one-time-code"
              autoCapitalize="characters"
              spellCheck={false}
            />
            <Button type="submit" tone="solid" className={styles.full} aria-disabled={locked || undefined} disabled={busy}>
              {RESET.next}
            </Button>
          </form>
          <div className={styles.links}>
            <button type="button" className={styles.textLink} onClick={() => router.push(ROUTES.login())}>
              {RESET.back}
            </button>
          </div>
          <p className={`${styles.hint} ${styles.why}`}>
            {RESET.ownerNote}
          </p>
        </>
      )}
      {step === 2 && (
        <>
          <h1>{RESET.step2Title}</h1>
          <p className={styles.sub}>{RESET.step2Sub(id)}</p>
          {err && <Alert>{err}</Alert>}
          <form onSubmit={setNew} noValidate>
            <PasswordField
              id="reset-pw"
              label={RESET.newPw}
              value={pw}
              show={show}
              onToggle={() => setShow((s) => !s)}
              toggleLabel={SHOW_PW.ariaNew}
              onChange={(e) => setPw(e.target.value)}
              error={pwErr || undefined}
              autoComplete="new-password"
            />
            <PasswordField id="reset-pw2" label={RESET.newPw2} value={pw2} show={show} onChange={(e) => setPw2(e.target.value)} error={pw2Err || undefined} autoComplete="new-password" />
            <Button type="submit" tone="solid" className={styles.full} disabled={busy}>
              {RESET.set}
            </Button>
          </form>
        </>
      )}
      {step === 3 && (
        <>
          <h1>{RESET.doneTitle}</h1>
          <div className={styles.okbox} role="status">
            {RESET.doneBox}
          </div>
          <Button
            tone="solid"
            className={styles.full}
            onClick={() => {
              carryLoginId(id);
              router.push(ROUTES.login());
            }}
          >
            {RESET.toLogin}
          </Button>
        </>
      )}
    </LoginFrame>
  );
}
