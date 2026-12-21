"use client";

/**
 * 〈설치를 마무리해 주세요〉(D8 7-1 · X1-08 · 시안 없음) — 주인이 0명이고 설치를 마친 적도 없을 때, 홈의 **모든 주소**가 이 한 화면이에요.
 *
 * 세 걸음: ① 설치 비밀 값(서버 설정에 넣은 값 · SETUP_LOCK) → ② 연결 점검(비밀 값을 맞힌 사람에게만) → ③ 주인 계정 + 홈 이름.
 * 만들면 주인으로 로그인되고 홈이 열려요. 한 번 마치면 이 화면은 영영 닫혀요.
 * 비밀 값은 이 화면의 메모리에만 있다가 ③에서 문에 한 번 더 보내요(문이 다시 확인 — 둘이 동시에 눌러도 한 명만).
 */

import { useState, type FormEvent } from "react";
import { Button } from "@/components/common/Button";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { Alert, PasswordField, TextField, loginStyles as styles } from "@/components/login/Fields";
import { LoginFrame } from "@/components/login/LoginFrame";
import { joinErrors } from "@/components/login/JoinScreen";
import { HOME_NAME_MAX, ID_LEN, NICK_LEN } from "@/lib/config/limits";
import { setup_create, setup_unlock } from "@/lib/data";
import type { SetupCheck } from "@/lib/data/types";
import { cleanName } from "@/lib/text/names";
import { JOIN, OFFLINE, SETUP } from "@/lib/text/login";

const len = (s: string) => [...s].length;

export function SetupScreen() {
  const toast = useToast();
  const guard = useSaveGuard();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [secret, setSecret] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [checks, setChecks] = useState<SetupCheck[]>([]);
  const [err, setErr] = useState("");
  const [locked, setLocked] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ name: "", id: "", pw: "", pw2: "", home: "" });
  const [show, setShow] = useState(false);

  const blockedText = (reason?: string, left?: number) =>
    reason === "locked" ? SETUP.locked : reason === "no_secret" ? SETUP.noSecret : reason === "short_secret" ? SETUP.shortSecret : SETUP.wrong(left ?? 0);

  async function unlock(e?: FormEvent) {
    e?.preventDefault();
    if (busy || locked) return;
    if (!secret) return setTried(true);
    setBusy(true);
    const res = await setup_unlock({ secret }).catch(() => null);
    setBusy(false);
    if (!res) return setErr(`${OFFLINE.title} · ${OFFLINE.sub}`);
    if (res.ok) {
      setChecks(res.data.checks);
      setErr("");
      setTried(false);
      setStep(2);
      return;
    }
    if (res.error === "blocked") {
      if (res.reason === "locked") setLocked(true);
      setErr(blockedText(res.reason, res.left));
      setSecret("");
    }
  }

  const form = { name: f.name, id: f.id, pw: f.pw, pw2: f.pw2, code: "", ans: "", age: true };
  const errs = joinErrors(form, { needCode: false, hasQ: false, hasAge: false }, tried);
  const homeErr = tried && !cleanName(f.home) ? SETUP.homeNameEmpty : "";

  async function create(e?: FormEvent) {
    e?.preventDefault();
    if (busy) return;
    setTried(true);
    if (Object.keys(joinErrors(form, { needCode: false, hasQ: false, hasAge: false }, true)).length || !cleanName(f.home)) return;
    setBusy(true);
    const res = await guard(() => setup_create({ secret, nickname: f.name, login_id: f.id, password: f.pw, password2: f.pw2, home_name: f.home }));
    setBusy(false);
    if (!res) return;
    if (res.ok) {
      setSecret("");
      toast.show(SETUP.made);
      return;
    }
    if (res.error === "blocked") {
      // 비밀 값이 그사이 바뀌었거나 잠김 — 처음 걸음으로
      setStep(1);
      setErr(blockedText(res.reason, res.left));
      setSecret("");
    } else setErr(res.error === "invalid" ? JOIN.fix(res.fields?.length ?? 1) : "");
  }

  const set = (k: keyof typeof f, v: string) => {
    setF((x) => ({ ...x, [k]: v }));
    setErr("");
  };

  return (
    <LoginFrame title={SETUP.pageTitle} bare testId="setup">
      <h1>{SETUP.title}</h1>
      <p className={styles.sub}>{SETUP.sub}</p>
      <ol className={styles.steps} aria-label="설치 걸음">
        {SETUP.steps.map((s, i) => (
          <li key={s} aria-current={step === i + 1 ? "step" : undefined}>
            {i + 1}. {s}
          </li>
        ))}
      </ol>
      {err && <Alert>{err}</Alert>}

      {step === 1 && (
        <form onSubmit={unlock} noValidate>
          <PasswordField
            id="setup-secret"
            label={SETUP.secret}
            value={secret}
            show={showSecret}
            onToggle={() => setShowSecret((s) => !s)}
            onChange={(e) => {
              setSecret(e.target.value);
              setErr("");
            }}
            error={tried && !secret ? SETUP.secretEmpty : undefined}
            hint={SETUP.secretHint}
            autoComplete="off"
          />
          <Button type="submit" tone="solid" className={styles.full} aria-disabled={locked || undefined} disabled={busy}>
            {SETUP.next}
          </Button>
        </form>
      )}

      {step === 2 && (
        <>
          <h2 className={styles.label}>{SETUP.checksTitle}</h2>
          <ul className={styles.checks}>
            {checks.map((c) => (
              <li key={c.key}>
                <span>
                  {SETUP.checkLabel[c.key]}
                  <small>{c.note}</small>
                </span>
                <span className={styles.mark} data-ok={c.ok ? "true" : "false"}>
                  {c.ok ? SETUP.checkOk : SETUP.checkBad}
                </span>
              </li>
            ))}
          </ul>
          {checks.some((c) => !c.ok) ? (
            <Alert>{SETUP.checksBad}</Alert>
          ) : (
            <Button tone="solid" className={styles.full} onClick={() => setStep(3)}>
              {SETUP.next}
            </Button>
          )}
        </>
      )}

      {step === 3 && (
        <form onSubmit={create} noValidate>
          <h2 className={styles.label}>{SETUP.ownerTitle}</h2>
          <p className={styles.hint}>{SETUP.ownerSub}</p>
          <TextField id="setup-home" label={SETUP.homeName} count={`${len(f.home)} / ${HOME_NAME_MAX}`} value={f.home} onChange={(e) => set("home", [...e.target.value].slice(0, HOME_NAME_MAX).join(""))} error={homeErr || undefined} />
          <TextField id="setup-name" label={JOIN.nick} count={`${len(f.name)} / ${NICK_LEN.max}`} value={f.name} onChange={(e) => set("name", [...e.target.value].slice(0, NICK_LEN.max).join(""))} error={errs.name} autoComplete="nickname" />
          <TextField
            id="setup-id"
            label={JOIN.id}
            count={`${f.id.length} / ${ID_LEN.max}`}
            value={f.id}
            onChange={(e) => set("id", e.target.value.replace(/\s/g, "").toLowerCase().slice(0, ID_LEN.max))}
            error={errs.id}
            hint={JOIN.idHint}
            autoComplete="username"
            autoCapitalize="off"
            spellCheck={false}
          />
          <PasswordField id="setup-pw" label={JOIN.pw} value={f.pw} show={show} onToggle={() => setShow((s) => !s)} onChange={(e) => set("pw", e.target.value)} error={errs.pw} autoComplete="new-password" />
          <PasswordField id="setup-pw2" label={JOIN.pw2} value={f.pw2} show={show} onChange={(e) => set("pw2", e.target.value)} error={errs.pw2} autoComplete="new-password" />
          <Button type="submit" tone="solid" className={styles.full} disabled={busy}>
            {SETUP.create}
          </Button>
          <p className={`${styles.hint} ${styles.why}`}>{SETUP.after}</p>
        </form>
      )}
    </LoginFrame>
  );
}
