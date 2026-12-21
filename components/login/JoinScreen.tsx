"use client";

/**
 * 가입 신청(시안 13-1 · 13-2 · D2 2-2 · D4 7장).
 *
 * - 칸: 닉네임(NICK_LEN) · 아이디(ID_LEN) · 비밀번호(PW_MIN) 두 번 + 제어판 값에 따라 초대 코드 · 가입 질문 · 연령 안내.
 *   이메일은 받지 않아요. 가입 방식이 "받지 않음"이면 안내만.
 * - 칸마다 빨간 글은 화면이 미리 보여 주고, **문(join_apply)이 전부 다시 봐요**(이미 쓰는 아이디 · 이름 · 초대 코드 · 도배).
 *   이름은 닮은 글자까지 같은 이름으로 봐요(X1-79). 초대 코드는 틀림 · 기한 끝 · 다 씀을 한 가지 문구로.
 * - 세계 초대 링크로 왔으면(features/world/InviteScreen → 여기) 초대 코드가 필요 없고, 승인되면 세계 전용 멤버예요(D2 2-2 · 시안 13-1 "세계 초대 링크로 옴").
 * - 되면 승인 대기로 로그인되고 승인 대기 화면으로 가요. 이미 계정이 있는 사람은 이 화면 대신 제자리로.
 */

import Link from "@/components/common/Link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Button, ButtonLink } from "@/components/common/Button";
import { toastAfterNav } from "@/components/shell/navToast";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { ID_LEN, JOIN_ANS_MAX, NICK_LEN, PW_MIN } from "@/lib/config/limits";
import { get_home, join_apply } from "@/lib/data";
import type { HomeInfo } from "@/lib/data/types";
import { useDoor, useViewer } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { cleanName } from "@/lib/text/names";
import { JOIN, LOGIN } from "@/lib/text/login";
import { WORLD_UI } from "@/lib/world/built";
import { w_link_look } from "@/lib/world/data";
import { dropLink, peekLink } from "@/lib/world/linkCarry";
import { WT } from "@/lib/world/text";
import { Alert, CheckBox, PasswordField, TextField, loginStyles as styles } from "./Fields";
import { LoginFrame } from "./LoginFrame";

type Form = { name: string; id: string; pw: string; pw2: string; code: string; ans: string; age: boolean };
type Key = "name" | "id" | "pw" | "pw2" | "code" | "ans" | "age";
const EMPTY: Form = { name: "", id: "", pw: "", pw2: "", code: "", ans: "", age: false };
const len = (s: string) => [...s].length;

/** 화면이 미리 보는 고칠 곳(시안 joErrs) — full = [가입 신청]을 누른 뒤(빈칸도 오류) */
export function joinErrors(f: Form, opts: { needCode: boolean; hasQ: boolean; hasAge: boolean }, full: boolean): Partial<Record<Key, string>> {
  const e: Partial<Record<Key, string>> = {};
  const nm = cleanName(f.name);
  if (!nm) {
    if (full) e.name = JOIN.err.nickEmpty;
  } else if (len(nm) < NICK_LEN.min) e.name = JOIN.err.nickShort;
  if (!f.id) {
    if (full) e.id = JOIN.err.idEmpty;
  } else if (/[^a-z0-9]/.test(f.id)) e.id = JOIN.err.idChars;
  else if (f.id.length < ID_LEN.min) e.id = JOIN.err.idShort(f.id.length);
  if (!f.pw) {
    if (full) e.pw = JOIN.err.pwEmpty;
  } else if (len(f.pw) < PW_MIN) e.pw = JOIN.err.pwShort(len(f.pw));
  if (!f.pw2) {
    if (full) e.pw2 = JOIN.err.pw2Empty;
  } else if (f.pw2 !== f.pw) e.pw2 = JOIN.err.pw2Diff;
  if (opts.needCode && !f.code.trim() && full) e.code = JOIN.err.codeEmpty;
  if (opts.hasQ && len(f.ans) > JOIN_ANS_MAX) e.ans = JOIN.err.answerLong;
  if (opts.hasAge && !f.age && full) e.age = JOIN.err.age;
  return e;
}

/** 문이 돌려준 칸 이름 → 빨간 글 */
const SERVER_FIELD: Record<string, [Key, string]> = {
  nickname: ["name", JOIN.err.nickShort],
  nickname_taken: ["name", JOIN.err.nickTaken],
  login_id: ["id", JOIN.err.idChars],
  login_id_taken: ["id", JOIN.err.idTaken],
  password: ["pw", JOIN.err.pwShort(0)],
  password2: ["pw2", JOIN.err.pw2Diff],
  invite: ["code", JOIN.err.codeBad],
  answer: ["ans", JOIN.err.answerLong],
  age: ["age", JOIN.err.age],
};

export function JoinScreen() {
  const router = useRouter();
  const guard = useSaveGuard();
  const viewer = useViewer();
  const home = useDoor<HomeInfo>("get_home", [], get_home);
  const h = home.data?.ok ? home.data.data : null;
  const [f, setF] = useState<Form>(EMPTY);
  const [show, setShow] = useState(false);
  const [tried, setTried] = useState(false);
  const [server, setServer] = useState<Partial<Record<Key, string>>>({});
  const [blocked, setBlocked] = useState("");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState(() => (WORLD_UI && typeof window !== "undefined" ? peekLink() : ""));
  const look = useDoor("w_link_look", [link], () => w_link_look(link), link !== "");

  // 이미 계정이 있는 사람: 승인 대기 · 거절됨은 그 화면으로, 그 밖은 홈으로
  const v = viewer.data?.ok ? viewer.data.data : null;
  useEffect(() => {
    if (!v?.id || busy) return;
    router.replace(v.role === "pending" ? ROUTES.joinWait : ROUTES.home);
  }, [v?.id, v?.role, busy, router]);

  if (!h || (link && !look.data)) return <LoginFrame title={JOIN.title}>{null}</LoginFrame>;

  if (h.join_mode === "closed") {
    return (
      <LoginFrame title={JOIN.title} testId="join-closed">
        <h1>{JOIN.closedTitle}</h1>
        <p className={styles.sub}>{link ? WT.link.guestClosed : JOIN.closedSub}</p>
        <div className={styles.acts}>
          <ButtonLink href={ROUTES.login()} tone="solid">
            {JOIN.closedLogin}
          </ButtonLink>
          <ButtonLink href={ROUTES.home}>{LOGIN.homeShort}</ButtonLink>
        </div>
      </LoginFrame>
    );
  }

  const world = look.data?.ok ? look.data.data.name : null; // 링크가 맞을 때만(틀린 링크면 링크 없이 신청하는 화면)
  const opts = { needCode: h.join_mode === "invite" && world === null, hasQ: !!h.join_q, hasAge: h.age_on };
  const local = joinErrors(f, opts, tried);
  const errs: Partial<Record<Key, string>> = { ...local, ...server };
  const fixCount = Object.keys({ ...joinErrors(f, opts, true), ...server }).length;

  const set = (k: Key, value: string | boolean) => {
    setF((x) => ({ ...x, [k]: value }));
    setServer((s) => {
      if (!(k in s)) return s;
      const n = { ...s };
      delete n[k];
      return n;
    });
    setBlocked("");
  };

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (busy) return;
    setTried(true);
    if (Object.keys(joinErrors(f, opts, true)).length) return;
    setBusy(true);
    const res = await guard(() =>
      join_apply({ nickname: f.name, login_id: f.id, password: f.pw, password2: f.pw2, invite: opts.needCode ? f.code : undefined, answer: opts.hasQ ? f.ans : undefined, age_ok: opts.hasAge ? f.age : undefined, ...(world === null ? {} : { world_link: link }) }),
    );
    if (!res) return setBusy(false);
    if (res.ok) {
      dropLink();
      toastAfterNav(JOIN.sent);
      router.replace(ROUTES.joinWait);
      return;
    }
    setBusy(false);
    if (res.error === "invalid" && res.fields?.includes("link")) {
      // 쓰는 동안 링크가 끝났어요 — 쓰던 칸은 그대로 두고 링크 없이 신청하는 화면으로
      dropLink();
      setLink("");
      setBlocked(WT.link.joinBad);
    } else if (res.error === "invalid") {
      const next: Partial<Record<Key, string>> = {};
      for (const name of res.fields ?? []) {
        const hit = SERVER_FIELD[name];
        if (hit && !next[hit[0]]) next[hit[0]] = name === "password" ? JOIN.err.pwShort(len(f.pw)) : hit[1];
      }
      setServer(next);
    } else if (res.error === "blocked") setBlocked(res.reason === "flood" ? JOIN.flood : res.reason === "pending_full" ? JOIN.pendingFull : JOIN.closedTitle);
  }

  return (
    <LoginFrame title={JOIN.title} wide testId="join">
      <h1>{JOIN.title}</h1>
      <p className={styles.sub}>{world !== null ? WT.link.joinNote(world) : opts.needCode ? JOIN.noteInvite : JOIN.noteOpen}</p>
      {blocked || (link && world === null) ? <Alert>{blocked || WT.link.joinBad}</Alert> : null}
      <form onSubmit={submit} noValidate>
        <div className={styles.grid2}>
          <TextField
            id="join-name"
            label={JOIN.nick}
            count={`${len(f.name)} / ${NICK_LEN.max}`}
            value={f.name}
            onChange={(e) => set("name", [...e.target.value].slice(0, NICK_LEN.max).join(""))}
            error={errs.name}
            autoComplete="nickname"
          />
          <TextField
            id="join-id"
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
          <PasswordField
            id="join-pw"
            label={JOIN.pw}
            value={f.pw}
            show={show}
            onToggle={() => setShow((s) => !s)}
            onChange={(e) => set("pw", e.target.value)}
            error={errs.pw}
            hint={len(f.pw) < PW_MIN ? JOIN.pwHint : undefined}
            autoComplete="new-password"
          />
          <PasswordField id="join-pw2" label={JOIN.pw2} value={f.pw2} show={show} onChange={(e) => set("pw2", e.target.value)} error={errs.pw2} autoComplete="new-password" />
          {world !== null && (
            <div className={styles.row} data-testid="join-by-link">
              <span className={styles.label}>{WT.link.codeLab}</span>
              <p className={styles.hint}>{WT.link.codeNone}</p>
            </div>
          )}
          {opts.needCode && (
            <TextField
              id="join-code"
              label={JOIN.code}
              value={f.code}
              onChange={(e) => set("code", e.target.value.toUpperCase())}
              error={errs.code}
              placeholder={JOIN.codePlaceholder}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
            />
          )}
          {opts.hasQ && (
            <TextField
              id="join-ans"
              label={
                <>
                  {h.join_q}
                  {JOIN.answerTail}
                </>
              }
              count={`${len(f.ans)} / ${JOIN_ANS_MAX}`}
              value={f.ans}
              onChange={(e) => set("ans", [...e.target.value].slice(0, JOIN_ANS_MAX).join(""))}
              error={errs.ans}
            />
          )}
        </div>
        {opts.hasAge && (
          <div className={styles.ageBox} data-bad={errs.age ? "true" : undefined}>
            <span>{h.age_text}</span>
            <CheckBox checked={f.age} onChange={(on) => set("age", on)} invalid={!!errs.age}>
              {JOIN.ageCheck}
            </CheckBox>
            {errs.age && <p className={styles.err}>{errs.age}</p>}
          </div>
        )}
        <Button type="submit" tone="solid" className={styles.full} disabled={busy}>
          {JOIN.submit}
        </Button>
        {tried && fixCount > 0 && (
          <p className={`${styles.err} ${styles.why}`} role="alert">
            {JOIN.fix(fixCount)}
          </p>
        )}
      </form>
      <div className={styles.links}>
        <Link href={ROUTES.login()} className={styles.textLink}>
          {JOIN.toLogin}
        </Link>
      </div>
    </LoginFrame>
  );
}
