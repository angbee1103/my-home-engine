"use client";

/**
 * 로그인과 문 눌러 보기(F6 확인용) — 한 화면에 다섯 칸:
 * ① 로그인 쪽 화면 바로 가기 · 가짜 계정 표 ② 가입 방식(제어판 흉내) ③ 다시 정하기 코드 만들기(제어판 흉내)
 * ④ 홈 상태 흉내(설치 전 · 주인 줄 없음) ⑤ 고장 흉내(서버에 못 닿음 · 저장 실패 · 화면 오류)
 * 값은 가짜 자료를 "서버 바깥에서" 바로 바꿔요(보는 사람 바꾸기 도구와 같은 손잡이). 진짜 홈에는 이 화면이 없어요.
 */

import Link from "@/components/common/Link";
import { useState } from "react";
import { Button, ButtonLink } from "@/components/common/Button";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { useToast } from "@/components/common/toast/ToastProvider";
import { Icon } from "@/components/icons/Icon";
import { theme_update } from "@/lib/data";
import { FAKE_LOGIN_PASSWORD, FAKE_SETUP_SECRET, PEOPLE } from "@/lib/data/fake/seed";
import { useSessionVersion } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { makeResetCode, readAccounts, readJoinConfig, readSim, resetFake, setJoinConfig, simulateInstall, writeSim } from "@/dev/viewer-switch/controls";
import styles from "../dev.module.css";

const STATE_LABEL: Record<string, string> = { owner: "주인", co: "공동 작성자", member: "멤버", world_only: "세계 전용 멤버", pending: "승인 대기", rejected: "거절됨" };
const MODE_LABEL = { open: "신청 받고 승인", invite: "초대 코드로만", closed: "받지 않음" } as const;

function Crash(): never {
  throw new Error("화면 오류 흉내");
}

export function DoorsCheck() {
  useSessionVersion(); // 가짜 자료가 바뀌면 다시 그려요
  const toast = useToast();
  const guard = useSaveGuard();
  const [code, setCode] = useState<{ who: string; code: string } | null>(null);
  const [crash, setCrash] = useState(false);
  const accounts = readAccounts();
  const join = readJoinConfig();
  const sim = readSim();

  if (crash) return <Crash />;

  const resetTargets = [
    { id: PEOPLE.member1, label: "밤송이 (chestnut)" },
    { id: PEOPLE.member2, label: "은행잎 (ginkgo)" },
    { id: PEOPLE.co, label: "도토리 (acorn)" },
  ];

  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <Link href="/dev" className={styles.back}>
          <Icon name="arrowLeft" size={18} />
          <span>확인용 화면</span>
        </Link>
        <h1 className={styles.h1}>로그인과 문 눌러 보기 (F6)</h1>
        <p className={styles.meta}>가짜 자료로 로그인 쪽 화면과 &quot;홈이 열리지 않을 때&quot;의 화면을 눌러 봐요. 여기서 바꾼 값은 이 브라우저 안에만 있어요.</p>
      </header>

      <section className={styles.box} aria-labelledby="d-1">
        <h2 id="d-1" className={styles.h2}>① 로그인 쪽 화면</h2>
        <p className={styles.note}>
          가짜 계정의 비밀번호는 모두 <b>{FAKE_LOGIN_PASSWORD}</b> 예요. 로그인 잠금 횟수는 메모리에만 있어서 새로 고치면 풀려요(진짜는 서버가 세요).
        </p>
        <div className={styles.row}>
          <ButtonLink href={ROUTES.login()}>로그인</ButtonLink>
          <ButtonLink href={ROUTES.login("/b/b-album")}>로그인 (사진첩으로 돌아오기)</ButtonLink>
          <ButtonLink href={ROUTES.join}>가입 신청</ButtonLink>
          <ButtonLink href={ROUTES.joinWait}>승인 대기 · 거절됨</ButtonLink>
          <ButtonLink href={ROUTES.reset}>비밀번호 다시 정하기</ButtonLink>
        </div>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>아이디</th>
              <th>닉네임</th>
              <th>상태</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((a) => (
              <tr key={a.id}>
                <td>{a.login_id}</td>
                <td>{a.nickname}</td>
                <td>{STATE_LABEL[a.role] ?? a.role}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className={styles.box} aria-labelledby="d-2">
        <h2 id="d-2" className={styles.h2}>② 가입 방식 (진짜는 제어판 › 멤버 › 가입 방식 — F21)</h2>
        <div className={styles.row} role="group" aria-label="가입 받기">
          {(Object.keys(MODE_LABEL) as (keyof typeof MODE_LABEL)[]).map((m) => (
            <Button key={m} tone={join.mode === m ? "solid" : "plain"} aria-pressed={join.mode === m} onClick={() => setJoinConfig({ mode: m })}>
              {MODE_LABEL[m]}
            </Button>
          ))}
        </div>
        <div className={styles.row}>
          <Button aria-pressed={join.question} tone={join.question ? "solid" : "plain"} onClick={() => setJoinConfig({ question: !join.question })}>
            가입 질문 {join.question ? "켬" : "끔"}
          </Button>
          <Button aria-pressed={join.age} tone={join.age ? "solid" : "plain"} onClick={() => setJoinConfig({ age: !join.age })}>
            연령 안내 {join.age ? "켬" : "끔"}
          </Button>
        </div>
        <p className={styles.note}>
          초대 코드: {join.invites.map((c) => `${c.code} (${c.expires_at && c.expires_at < new Date().toISOString() ? "기한 끝" : c.uses_left === null ? "제한 없음" : `${c.uses_left}번 남음`})`).join(" · ")}
        </p>
      </section>

      <section className={styles.box} aria-labelledby="d-3">
        <h2 id="d-3" className={styles.h2}>③ 다시 정하기 코드 (진짜는 제어판 › 멤버 — F21)</h2>
        <p className={styles.note}>만든 코드는 30분 동안 한 번만 쓸 수 있어요. 한 사람에게 살아 있는 코드는 하나예요(새로 만들면 앞 코드는 못 써요).</p>
        <div className={styles.row}>
          {resetTargets.map((t) => (
            <Button key={t.id} onClick={() => setCode({ who: t.label, code: makeResetCode(t.id) })}>
              {t.label}의 코드 만들기
            </Button>
          ))}
        </div>
        {code && (
          <p className={styles.note} role="status" data-testid="reset-code">
            {code.who}의 코드: <b>{code.code}</b>
          </p>
        )}
      </section>

      <section className={styles.box} aria-labelledby="d-4">
        <h2 id="d-4" className={styles.h2}>④ 홈 상태 흉내</h2>
        <p className={styles.note}>
          누르면 이 브라우저의 가짜 홈에서 주인이 사라져요. 확인용 화면(/dev) 말고는 모든 주소가 그 화면 하나가 돼요. 설치 비밀 값은 <b>{FAKE_SETUP_SECRET}</b> · 되돌리기는 왼쪽 아래
          [가짜 자료 처음으로] 또는 아래 버튼.
        </p>
        <div className={styles.row}>
          <Button onClick={() => simulateInstall("setup")}>설치 전 홈으로 만들기</Button>
          <Button onClick={() => simulateInstall("broken")}>주인 줄 없애기</Button>
          <ButtonLink href={ROUTES.home}>홈 열어 보기</ButtonLink>
          <Button tone="danger" onClick={() => resetFake()}>
            가짜 자료 처음으로
          </Button>
        </div>
      </section>

      <section className={styles.box} aria-labelledby="d-5">
        <h2 id="d-5" className={styles.h2}>⑤ 고장 흉내</h2>
        <p className={styles.note}>이 탭에서만 켜져요(탭을 닫으면 꺼져요). 서버에 못 닿음을 켜면 확인용 화면 말고는 모든 주소가 〈지금은 홈을 불러올 수 없어요〉예요.</p>
        <div className={styles.row}>
          <Button aria-pressed={sim.down} tone={sim.down ? "solid" : "plain"} onClick={() => writeSim({ ...sim, down: !sim.down })}>
            서버에 못 닿음 {sim.down ? "켬" : "끔"}
          </Button>
          <Button aria-pressed={sim.saveFail} tone={sim.saveFail ? "solid" : "plain"} onClick={() => writeSim({ ...sim, saveFail: !sim.saveFail })}>
            저장 실패 {sim.saveFail ? "켬" : "끔"}
          </Button>
          <Button
            onClick={async () => {
              const res = await guard(() => theme_update("t-paper", {}));
              if (res) toast.show("저장 문이 답했어요 · 저장 실패 흉내가 꺼져 있어요");
            }}
          >
            저장해 보기
          </Button>
          <Button tone="danger" onClick={() => setCrash(true)}>
            화면 오류 흉내
          </Button>
        </div>
      </section>
    </div>
  );
}
