"use client";
/**
 * 세계 초대 링크를 연 화면(시안 없음 — 로그인 쪽 화면과 같은 틀) — D6a 4-4의 "링크를 눌렀을 때" 표.
 * - 손님: [가입 신청] · [로그인](가입을 받지 않는 홈이면 로그인만) · 로그인하면 이 화면으로 돌아와요.
 * - 이미 계정이 있으면 [초대 받기] 한 번(다시 승인 없음) · 승인 대기면 승인될 때까지 적어만 둬요.
 * - 못 쓰는 링크는 까닭과 상관없이 같은 화면이에요(틀림 · 끝남 · 다 씀 · 지움 — M14). 세계 이름 말고는 아무것도 안 보여요.
 */
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, ButtonLink } from "@/components/common/Button";
import { useToast } from "@/components/common/toast/ToastProvider";
import { LoginFrame } from "@/components/login/LoginFrame";
import { loginStyles as styles } from "@/components/login/Fields";
import { toastAfterNav } from "@/components/shell/navToast";
import { get_home } from "@/lib/data";
import type { HomeInfo } from "@/lib/data/types";
import { useDoor, useRefreshDoors, useViewer } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { LOGIN } from "@/lib/text/login";
import { w_link_look, w_link_use } from "@/lib/world/data";
import { carryLink, dropLink, linkInHash, peekLink } from "@/lib/world/linkCarry";
import { WT, whyText } from "@/lib/world/text";
import { reasonOf } from "./useAct";

const T = WT.link;
const first = () => (typeof window === "undefined" ? "" : (linkInHash(window.location.hash) ?? peekLink()));

export function InviteScreen() {
  const router = useRouter();
  const toast = useToast();
  const refresh = useRefreshDoors();
  const viewer = useViewer();
  const home = useDoor<HomeInfo>("get_home", [], get_home);
  const [token, setToken] = useState(first);
  const [busy, setBusy] = useState(false);
  const look = useDoor("w_link_look", [token], () => w_link_look(token), token !== "", true);

  // 주소에서 값을 떼고 이 탭에만 들고 있어요(X1-81) — 같은 탭에서 다른 링크를 열어도
  useEffect(() => {
    const strip = () => {
      const t = linkInHash(window.location.hash);
      if (t === null) return;
      carryLink(t);
      window.history.replaceState(null, "", ROUTES.invite);
      setToken(t);
    };
    strip();
    window.addEventListener("hashchange", strip);
    return () => window.removeEventListener("hashchange", strip);
  }, []);

  if (!viewer.data || !home.data || (token && !look.data)) return <LoginFrame title={T.title}>{null}</LoginFrame>;
  const v = viewer.data.ok ? viewer.data.data : null;
  const closed = home.data.ok && home.data.data.join_mode === "closed";
  const d = look.data?.ok ? look.data.data : null;
  const homeBtn = (
    <ButtonLink key="home" href={ROUTES.home}>
      {LOGIN.homeShort}
    </ButtonLink>
  );

  if (!d) {
    const off = !!look.data && !look.data.ok && look.data.reason === "world_off";
    return (
      <LoginFrame title={T.title} testId="invite-bad">
        <h1>{off ? WT.off : T.bad}</h1>
        {off ? null : <p className={styles.sub}>{T.badSub}</p>}
        <div className={styles.acts}>{homeBtn}</div>
      </LoginFrame>
    );
  }

  const take = async () => {
    if (busy) return;
    setBusy(true);
    const r = await w_link_use(token).catch(() => null);
    if (r?.ok && r.data.state === "in") {
      dropLink();
      toastAfterNav(T.taken(d.name));
      router.replace(ROUTES.world(r.data.board, r.data.world));
      return;
    }
    await refresh();
    setBusy(false);
    if (!r?.ok) toast.show(whyText(r ? reasonOf(r) : undefined, r && r.error === "invalid" ? T.bad : WT.failed));
  };

  const [sub, acts] = ((): [string, React.ReactNode] => {
    if (d.state === "in")
      return [
        T.already,
        <ButtonLink key="go" href={ROUTES.world(d.board, d.world)} tone="solid">
          {T.go}
        </ButtonLink>,
      ];
    if (!v?.id)
      return [
        closed ? T.guestClosed : T.guest,
        <>
          {closed ? null : (
            <ButtonLink href={ROUTES.join} tone="solid">
              {T.join}
            </ButtonLink>
          )}
          <ButtonLink href={ROUTES.login(ROUTES.invite)} tone={closed ? "solid" : "plain"}>
            {T.login}
          </ButtonLink>
        </>,
      ];
    if (v.rejected) return [T.rejected, homeBtn];
    if (d.state === "waiting")
      return [
        T.waiting,
        <ButtonLink key="wait" href={ROUTES.joinWait} tone="solid">
          {T.toWait}
        </ButtonLink>,
      ];
    return [
      v.role === "pending" ? T.pendingSub : T.memberSub,
      <>
        <Button tone="solid" onClick={() => void take()} disabled={busy} data-testid="invite-take">
          {T.take}
        </Button>
        {homeBtn}
      </>,
    ];
  })();

  return (
    <LoginFrame title={T.title} testId="invite">
      <h1>{T.head(d.name)}</h1>
      <p className={styles.sub}>{sub}</p>
      <div className={styles.acts}>{acts}</div>
    </LoginFrame>
  );
}
