"use client";

/**
 * 제어판 › 휴지통 · 백업 › [버전 · 공지] 탭(F21 ② · 시안 12-7 p_t_ver · D8 7-2 · 7-3 · 7-4).
 *
 * - 버전 카드: 엔진 버전(상수) · 새 버전(공지 파일의 최신 번호가 더 높을 때만) · 설치한 날 · [업데이트 방법 (가이드)](엔진에 박아 둔 주소 하나 —
 *   아직 없으면 보이되 막힘 + 까닭) · [오류 정보 복사](비밀번호 · 키 · 아이디 · 홈 주소 · 글 번호는 안 들어가요 — lib/shell/errorInfo).
 * - 연결 점검: [지금 점검하기] → 시안 네 줄 + 더한 네 줄(날마다 하는 정리 · 자동 백업 · 사진 저장 공간 · DB 크기 막대 — USAGE_WARN을 넘으면 경고).
 *   사진 저장소가 안 되면 까닭 한 줄(새 저장소 계정의 인증서 대기 포함 — B14) · 날마다 하는 정리는 덜 된 일 이름까지.
 *   그 옆의 [시험 알림 보내기]는 홈 주인에게만(PushTest.tsx — 2026-12-27).
 * - 사용량 보러 가기 두 줄(Supabase · Vercel — 24 문서 8장 ① · B14).
 * - 앱 안 공지: 꼬리표(보안 / 안내) · 날짜 · 제목 · 글(**글자로만** — 주소도 누를 수 없는 글자) · [읽음] · [모두 읽음] · 안 읽은 수.
 * 누가: 주인 · 공동 작성자(admin.misc) — 문이 한 번 더 봐요.
 */

import { useState } from "react";
import { Button } from "@/components/common/Button";
import { useToast } from "@/components/common/toast/ToastProvider";
import { Card } from "@/features/admin/home/parts";
import { health_check, notice_list, notice_read, version_info } from "@/lib/data";
import type { HealthRow, NoticeItem, VersionInfo } from "@/lib/data/types";
import { isOk } from "@/lib/auth/can";
import { useCan, useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { USAGE_LINKS } from "@/lib/config/keys";
import { errorInfoText } from "@/lib/shell/errorInfo";
import { ADMIN_TRASH, sizeText } from "@/lib/text/adminTrash";
import { listDate } from "@/lib/text/date";
import home from "@/features/admin/home/home.module.css";
import mem from "@/features/admin/members/members.module.css";
import { PushTestButton, PushTestRow, usePushTest } from "./PushTest";
import styles from "./trash.module.css";

const T = ADMIN_TRASH.ver;

function healthValue(r: HealthRow): { text: string; ratio?: number } {
  switch (r.key) {
    case "db":
      return { text: T.good };
    case "r2":
      return { text: r.state === "warn" ? T.r2Why[r.why ?? "write"] : T.good };
    case "rls":
      return { text: r.n ? String(r.n) : T.none };
    case "backup":
      return { text: r.n === null || r.n === undefined ? T.neverBackup : r.state === "warn" ? T.backupOld(r.n) : T.daysAgo(r.n) };
    case "daily": {
      if (r.fake) return { text: T.fakeDaily };
      const when = r.n === null || r.n === undefined ? T.dailyNever : T.daysAgo(r.n);
      return { text: r.fails?.length ? `${when} · ${T.dailyFails(r.fails.map((f) => T.dailyStep[f]).join(", "))}` : when };
    }
    case "auto":
      return { text: r.n === null || r.n === undefined ? T.autoNone : T.daysAgo(r.n) };
    case "usage":
    case "dbsize": {
      const ratio = r.limit ? (r.used ?? 0) / r.limit : 0;
      return { text: T.usage(sizeText(r.used ?? 0), sizeText(r.limit ?? 0), Math.round(ratio * 100)), ratio };
    }
  }
}

export function VersionTab() {
  const toast = useToast();
  const refresh = useRefreshDoors();
  const vq = useDoor<VersionInfo>("version_info", [], version_info);
  const nq = useDoor<NoticeItem[]>("notice_list", [], notice_list);
  const [rows, setRows] = useState<HealthRow[] | null>(null);
  const [checking, setChecking] = useState(false);
  const mayPush = isOk(useCan()("push.test"));
  const pushTest = usePushTest();
  const v = vq.data?.ok ? vq.data.data : null;
  const notices = nq.data?.ok ? nq.data.data : [];
  const unread = notices.filter((n) => !n.read).length;

  const runCheck = async () => {
    setChecking(true);
    const r = await health_check();
    setChecking(false);
    if (r.ok) setRows(r.data);
    else toast.show(ADMIN_TRASH.failed);
  };

  const copyErr = async () => {
    const e = new Error();
    e.name = "Report";
    try {
      await navigator.clipboard.writeText(errorInfoText({ error: e, pathname: window.location.pathname, ua: navigator.userAgent }));
      toast.show(T.copied);
    } catch {
      toast.show(T.copyFail);
    }
  };

  const read = async (ids: string[] | "all") => {
    const r = await notice_read(ids);
    if (!r.ok) {
      toast.show(ADMIN_TRASH.failed);
      return;
    }
    await refresh();
  };

  return (
    <div className={home.g2} data-testid="ver-tab">
      <Card title={T.card}>
        <ul className={mem.facts} style={{ marginBottom: 12 }}>
          <li>
            <span>{T.engine}</span>
            <b data-testid="ver-engine">{v ? T.engineV(v.engine) : ""}</b>
          </li>
          <li>
            <span>{T.latest}</span>
            <b data-testid="ver-latest">{v ? (v.latest ? T.latestV(v.latest, v.latest_note === "sec") : T.upToDate) : ""}</b>
          </li>
          <li>
            <span>{T.installed}</span>
            <b>{v?.installed_at ? listDate(v.installed_at) : ""}</b>
          </li>
        </ul>
        <div className={home.lk}>
          {v?.guide_url ? (
            <a className={home.btnSm} href={v.guide_url} target="_blank" rel="noopener noreferrer">
              {T.guide}
            </a>
          ) : (
            <Button className={home.btnSm} disabled aria-describedby="ver-guide-why">
              {T.guide}
            </Button>
          )}
          <Button className={home.btnSm} onClick={() => void copyErr()} data-testid="ver-copy">
            {T.copyErr}
          </Button>
        </div>
        {!v?.guide_url ? (
          <p className={home.hint} id="ver-guide-why">
            {T.guideSoon}
          </p>
        ) : null}

        <h2 className={styles.h3}>{T.check}</h2>
        {rows ? (
          <div data-testid="ver-check">
            {rows.map((r) => {
              const hv = healthValue(r);
              return (
                <div key={r.key} className={styles.chk} data-testid={`ver-check-${r.key}`}>
                  <span>{T.rows[r.key]}</span>
                  <span className={r.state === "warn" ? styles.w : undefined}>{hv.text}</span>
                  {hv.ratio !== undefined ? (
                    <span className={styles.bar} data-warn={r.state === "warn"} role="img" aria-label={`${r.key === "dbsize" ? T.dbBar : T.usageBar} ${Math.round(hv.ratio * 100)}%`}>
                      <i style={{ width: `${Math.min(100, Math.max(1, hv.ratio * 100))}%` }} />
                    </span>
                  ) : null}
                  {r.key === "usage" && r.state === "warn" && hv.ratio !== undefined ? <span className={`${home.hint} ${styles.w}`}>{T.usageWarn(Math.round(hv.ratio * 100))}</span> : null}
                  {r.key === "dbsize" && r.state === "warn" && hv.ratio !== undefined ? <span className={`${home.hint} ${styles.w}`}>{T.dbsizeWarn(Math.round(hv.ratio * 100))}</span> : null}
                </div>
              );
            })}
          </div>
        ) : null}
        {mayPush && pushTest.line ? <PushTestRow line={pushTest.line} /> : null}
        <div className={home.lk} style={{ marginTop: 10 }}>
          <Button className={home.btnSm} onClick={() => void runCheck()} disabled={checking} data-testid="ver-check-now">
            {checking ? T.checking : T.checkNow}
          </Button>
          {mayPush ? <PushTestButton busy={pushTest.busy} run={pushTest.run} /> : null}
        </div>
        {/* 사용량 보러 가기 두 줄(24 문서 8장 ① · B14) — 각 서비스의 로그인한 화면으로(주소에 우리 홈의 값은 안 실어요) */}
        <h2 className={styles.h3}>{T.usageLinks}</h2>
        <div className={home.lk} data-testid="ver-usage-links">
          <a className={home.btnSm} href={USAGE_LINKS.supabase} target="_blank" rel="noopener noreferrer" data-testid="ver-usage-supabase">
            {T.usageSupabase}
          </a>
          <a className={home.btnSm} href={USAGE_LINKS.vercel} target="_blank" rel="noopener noreferrer" data-testid="ver-usage-vercel">
            {T.usageVercel}
          </a>
        </div>
        <p className={home.hint}>{T.usageLinksHint}</p>
        <p className={home.hint} style={{ marginTop: 10 }}>
          {T.contact}
        </p>
      </Card>

      <Card
        title={
          <>
            {T.notice}
            {unread ? (
              <span className={home.cnt} aria-label={T.unread(unread)} data-testid="notice-unread">
                {" "}
                {unread}
              </span>
            ) : null}
          </>
        }
        testId="notice-card"
      >
        {notices.length ? (
          notices.map((n) => (
            <div key={n.id} className={styles.nt} data-unread={!n.read} data-testid={`notice-${n.id}`}>
              <div className={styles.nh}>
                <span className={`${home.chip} ${n.tag === "sec" ? styles.sec : ""}`}>{T.tag[n.tag]}</span>
                <span className={home.hint}>{n.date ? listDate(`${n.date}T12:00:00+09:00`) : ""}</span>
              </div>
              <b>{n.title}</b>
              {n.body ? <p>{n.body}</p> : null}
              {!n.read ? (
                <Button className={home.btnSm} style={{ alignSelf: "flex-start" }} onClick={() => void read([n.id])} aria-label={T.readOf(n.title)}>
                  {T.read}
                </Button>
              ) : null}
            </div>
          ))
        ) : (
          <p className={home.hint}>{T.noticeEmpty}</p>
        )}
        {unread ? (
          <Button className={home.btnSm} style={{ marginTop: 10 }} onClick={() => void read("all")} data-testid="notice-read-all">
            {T.readAll}
          </Button>
        ) : null}
        <p className={home.hint} style={{ marginTop: 8 }}>
          {T.noticeHint}
        </p>
      </Card>
    </div>
  );
}
