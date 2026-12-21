"use client";

/**
 * 승인 대기 · 거절됨(시안 13-1 · D2 2-3 · D4 7장) — 로그인한 승인 대기 · 거절된 **본인**의 화면.
 *
 * - 승인 대기: 신청 정보 한 줄 + 안내 + [홈 구경하기] · [신청 취소](되돌릴 수 없음 — D4 3-1 다).
 * - 거절됨: "가입이 어려워요" + 안내(이유는 안 알림) + [홈으로].
 * - 손님이 이 주소로 오면 로그인 안내(로그인하면 결과를 볼 수 있어요). 멤버부터는 홈으로.
 * - 신청 정보(닉네임 · 아이디 · 신청한 날)는 문(my_application)이 본인에게만 줘요.
 */

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Button, ButtonLink } from "@/components/common/Button";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { join_cancel, my_application } from "@/lib/data";
import type { MyApplication } from "@/lib/data/types";
import { useDoor, useViewer } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { shortDate } from "@/lib/text/date";
import { CANCEL_JOIN, WAIT } from "@/lib/text/login";
import { loginStyles as styles } from "./Fields";
import { LoginFrame } from "./LoginFrame";

/** 손님이 결과 화면 주소로 왔을 때(시안에 없음) */
const GUEST = { title: "로그인이 필요해요", sub: "가입 신청 결과는 로그인하면 볼 수 있어요.", login: "로그인" } as const;

export function WaitScreen() {
  const router = useRouter();
  const del = useDelete();
  const viewer = useViewer();
  const v = viewer.data?.ok ? viewer.data.data : null;
  const app = useDoor<MyApplication>("my_application", [], my_application, v?.role === "pending");
  const a = app.data?.ok ? app.data.data : null;

  useEffect(() => {
    if (v?.id && v.role !== "pending") router.replace(ROUTES.home);
  }, [v?.id, v?.role, router]);

  if (!viewer.data) return <LoginFrame title={WAIT.title}>{null}</LoginFrame>;

  if (!v?.id) {
    return (
      <LoginFrame title={WAIT.title} testId="wait-guest">
        <h1>{GUEST.title}</h1>
        <p className={styles.sub}>{GUEST.sub}</p>
        <div className={styles.acts}>
          <ButtonLink href={ROUTES.login(ROUTES.joinWait)} tone="solid">
            {GUEST.login}
          </ButtonLink>
          <ButtonLink href={ROUTES.home}>{WAIT.home}</ButtonLink>
        </div>
      </LoginFrame>
    );
  }

  const rejected = a ? a.state === "rejected" : v.rejected;
  const line = a ? WAIT.line(a.nickname, a.login_id, shortDate(a.applied_at)) : "";

  if (rejected) {
    return (
      <LoginFrame title={WAIT.title} testId="wait-rejected">
        <h1>{WAIT.noTitle}</h1>
        <p className={styles.sub}>{line}</p>
        <div className={styles.okbox} role="status">
          {WAIT.noBox}
        </div>
        <div className={styles.acts}>
          <ButtonLink href={ROUTES.home} tone="solid">
            {WAIT.home}
          </ButtonLink>
        </div>
      </LoginFrame>
    );
  }

  return (
    <LoginFrame title={WAIT.title} testId="wait-pending">
      <h1>{WAIT.waitTitle}</h1>
      <p className={styles.sub}>{line}</p>
      <div className={styles.okbox} role="status">
        {WAIT.waitBox}
      </div>
      <div className={styles.acts}>
        <ButtonLink href={ROUTES.home} tone="solid">
          {WAIT.browse}
        </ButtonLink>
        <Button
          tone="danger"
          onClick={(e) =>
            del.ask({
              kind: "hard",
              verb: "지우기",
              anchor: e.currentTarget,
              question: CANCEL_JOIN.question,
              lines: [...CANCEL_JOIN.lines],
              cancelLabel: CANCEL_JOIN.keep,
              confirmLabel: CANCEL_JOIN.confirm,
              doneText: CANCEL_JOIN.done,
              run: () => join_cancel(),
            })
          }
        >
          {WAIT.cancel}
        </Button>
      </div>
    </LoginFrame>
  );
}
