"use client";

/**
 * 로그인(시안 13-1 · 13-2 · D4 7장 · D2 2-4 · 6장).
 *
 * - 틀리면 비밀번호 칸을 비우고 **한 가지 문구** + 남은 횟수. LOGIN_LOCK에 걸리면 위에 빨간 줄 + [로그인] 흐림.
 * - 맞으면 오려던 곳(`?next=` — 홈 안의 경로만 · safeNext)으로. 승인 대기 · 거절됨이면 그 화면으로.
 * - 이미 로그인한 사람이 이 주소로 오면 오려던 곳 · 승인 대기 화면으로 보내요.
 * - 판단은 모두 문(sign_in)이 해요. 화면은 비밀번호를 저장하지도 비교하지도 않아요.
 */

import Link from "@/components/common/Link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/common/Button";
import { toastAfterNav } from "@/components/shell/navToast";
import { get_home, sign_in } from "@/lib/data";
import type { HomeInfo } from "@/lib/data/types";
import { useDoor, useViewer } from "@/lib/data/useDoor";
import { safeNext } from "@/lib/data/validate";
import { ID_LEN } from "@/lib/config/limits";
import { ROUTES } from "@/lib/routes";
import { LOGIN, OFFLINE } from "@/lib/text/login";
import { Alert, CheckBox, PasswordField, TextField, loginStyles as styles } from "./Fields";
import { LoginFrame } from "./LoginFrame";
import { carryLoginId, clearLoginId, peekLoginId } from "./prefill";

export function LoginScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next") ?? "/");
  const viewer = useViewer();
  const home = useDoor<HomeInfo>("get_home", [], get_home);
  const joinOpen = home.data?.ok ? home.data.data.join_mode !== "closed" : false;

  const [id, setId] = useState(peekLoginId);
  useEffect(clearLoginId, []);
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  const [keep, setKeep] = useState(false);
  const [tried, setTried] = useState(false);
  const [err, setErr] = useState("");
  const [locked, setLocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const pwRef = useRef<HTMLInputElement>(null);
  const submitted = useRef(false);

  // 이미 로그인한 사람(처음 열었을 때만 — 방금 로그인한 경우는 아래 submit이 보내요)
  const v = viewer.data?.ok ? viewer.data.data : null;
  useEffect(() => {
    if (!v?.id || submitted.current) return;
    router.replace(v.role === "pending" ? ROUTES.joinWait : next);
  }, [v?.id, v?.role, next, router]);

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (locked || busy) return;
    if (!id || !pw) {
      setTried(true);
      setErr("");
      return;
    }
    setBusy(true);
    submitted.current = true;
    const res = await sign_in({ login_id: id, password: pw, keep }).catch(() => null);
    setBusy(false);
    setPw("");
    if (!res) {
      submitted.current = false;
      setErr(`${OFFLINE.title} · ${OFFLINE.sub}`);
      return;
    }
    if (res.ok) {
      if (res.data.status === "in") {
        toastAfterNav(LOGIN.done);
        router.replace(next);
      } else router.replace(ROUTES.joinWait);
      return;
    }
    submitted.current = false;
    if (res.error === "blocked" && res.reason === "locked") {
      setLocked(true);
      setErr("");
    } else if (res.error === "blocked") {
      setErr(LOGIN.wrong(res.left ?? 0));
      pwRef.current?.focus();
    } else setTried(true);
  }

  return (
    <LoginFrame title={LOGIN.title} testId="login">
      <h1>{LOGIN.title}</h1>
      <p className={styles.sub}>{LOGIN.sub}</p>
      {locked && <Alert>{LOGIN.locked}</Alert>}
      {!locked && err && <Alert>{err}</Alert>}
      <form onSubmit={submit} noValidate>
        <TextField
          id="login-id"
          label={LOGIN.id}
          value={id}
          onChange={(e) => {
            setId(e.target.value.trim().toLowerCase().slice(0, ID_LEN.max));
            setErr("");
          }}
          error={tried && !id ? LOGIN.idEmpty : undefined}
          autoComplete="username"
          autoCapitalize="off"
          spellCheck={false}
        />
        <PasswordField
          ref={pwRef}
          id="login-pw"
          label={LOGIN.pw}
          value={pw}
          show={show}
          onToggle={() => setShow((s) => !s)}
          onChange={(e) => {
            setPw(e.target.value);
            setErr("");
          }}
          error={tried && !pw ? LOGIN.pwEmpty : undefined}
          autoComplete="current-password"
        />
        <div className={styles.row}>
          <CheckBox checked={keep} onChange={setKeep}>
            {LOGIN.keep}
          </CheckBox>
          <p className={styles.hint}>{keep ? LOGIN.keepOn : LOGIN.keepOff}</p>
        </div>
        <Button type="submit" tone="solid" className={styles.full} aria-disabled={locked || undefined} disabled={busy}>
          {LOGIN.submit}
        </Button>
      </form>
      <div className={styles.links}>
        <button
          type="button"
          className={styles.textLink}
          onClick={() => {
            carryLoginId(id);
            router.push(ROUTES.reset);
          }}
        >
          {LOGIN.forgot}
        </button>
        {joinOpen ? (
          <Link href={ROUTES.join} className={styles.textLink}>
            {LOGIN.join}
          </Link>
        ) : (
          home.data?.ok && <span className={styles.hint}>{LOGIN.joinClosed}</span>
        )}
      </div>
    </LoginFrame>
  );
}
