"use client";

/**
 * 보는 사람 바꾸기 — 화면 왼쪽 아래의 작은 막대(23 문서 6장 ① · 확정 2026-12-01).
 * 손님 · 승인 대기 · 세계 전용 멤버 · 멤버 · 공동 작성자 · 주인을 골라 그 사람의 화면을 봐요.
 * 공동 작성자면 맡기기 스위치를 하나씩 켜고 꺼요. 가짜 자료일 때만 있어요.
 */

import { useEffect, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { DELEGATE_KEYS_V1, LOCAL_KEYS } from "@/lib/config/keys";
import { notifySessionChanged } from "@/lib/data/session";
import { useSessionVersion } from "@/lib/data/useDoor";
import { DELEGATE_LABEL } from "@/lib/text/labels";
import { currentPersona, PERSONAS, readKeepLogin, readSwitches, resetFake, runDailyNow, setDelegate, setGuestSwitch, setKeepLogin, switchPersona, type PersonaKey } from "./controls";
import styles from "./viewer-switch.module.css";

export function ViewerSwitch() {
  // 판 번호가 바뀌면 다시 그려지면서 지금 값을 새로 읽어요(가짜 자료는 이 브라우저 안에만 있어서 빨라요)
  useSessionVersion();
  const [open, setOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const persona: PersonaKey = currentPersona();
  const sw = readSwitches();

  // 다른 탭에서 보는 사람 · 가짜 자료를 바꾸면 이 탭도 따라가요
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === LOCAL_KEYS.fakeSession.name) notifySessionChanged(true);
      else if (e.key === LOCAL_KEYS.fakeDb.name) notifySessionChanged(false);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const label = PERSONAS.find((p) => p.key === persona)?.label ?? "손님";

  return (
    <div className={styles.root} data-dev-tool="viewer-switch">
      {open && (
        <section className={styles.panel} role="dialog" aria-modal="false" aria-labelledby="vs-title">
          <header className={styles.head}>
            <h2 id="vs-title" className={styles.title}>
              보는 사람 바꾸기
            </h2>
            <button type="button" className={styles.iconBtn} aria-label="보는 사람 바꾸기 닫기" onClick={() => setOpen(false)}>
              <Icon name="close" size={18} />
            </button>
          </header>
          <p className={styles.note}>만드는 동안만 있는 도구예요. 바꾸면 이 기기에 저장해 둔 화면 · 자료가 지워지고 그 사람으로 다시 열려요.</p>

          <fieldset className={styles.group}>
            <legend className={styles.legend}>누구로 볼까요</legend>
            {PERSONAS.map((p) => (
              <button key={p.key} type="button" className={styles.person} aria-pressed={p.key === persona} onClick={() => switchPersona(p.key)}>
                <span className={styles.personName}>{p.label}</span>
                <span className={styles.personNote}>{p.note}</span>
              </button>
            ))}
          </fieldset>

          {persona === "co" && (
            <fieldset className={styles.group}>
              <legend className={styles.legend}>공동 작성자에게 맡긴 것 (9개)</legend>
              {DELEGATE_KEYS_V1.map((k) => {
                const locked = k === "perm" && !sw.delegates.boards;
                return (
                  <label key={k} className={styles.toggle} data-locked={locked || undefined}>
                    <input type="checkbox" checked={sw.delegates[k]} disabled={locked} onChange={(e) => setDelegate(k, e.target.checked)} />
                    <span>
                      {DELEGATE_LABEL[k]}
                      {locked && <span className={styles.reason}> · &quot;게시판 설정&quot;을 켜야 쓸 수 있어요</span>}
                    </span>
                  </label>
                );
              })}
            </fieldset>
          )}

          <fieldset className={styles.group}>
            <legend className={styles.legend}>손님에게 보이기 (홈 전체에 하나씩)</legend>
            <label className={styles.toggle}>
              <input type="checkbox" checked={sw.guest_calendar} onChange={(e) => setGuestSwitch("guest_calendar", e.target.checked)} />
              <span>손님에게 일정 보이기</span>
            </label>
            <label className={styles.toggle}>
              <input type="checkbox" checked={sw.guest_dday} onChange={(e) => setGuestSwitch("guest_dday", e.target.checked)} />
              <span>손님에게 디데이 보이기</span>
            </label>
          </fieldset>

          {persona !== "guest" && (
            <fieldset className={styles.group}>
              <legend className={styles.legend}>알림 (F22)</legend>
              <label className={styles.toggle}>
                <input type="checkbox" checked={readKeepLogin()} onChange={(e) => setKeepLogin(e.target.checked)} />
                <span>&quot;이 기기에서 로그인 유지&quot;로 들어온 것처럼 (기기 알림을 켜 보려면)</span>
              </label>
              <button type="button" className={styles.reset} onClick={runDailyNow}>
                날마다 도는 일 지금 돌리기 (오늘 일정 알림 · 백업할 때)
              </button>
            </fieldset>
          )}

          <button
            type="button"
            className={styles.reset}
            onClick={() => {
              if (!confirmReset) return setConfirmReset(true);
              setConfirmReset(false);
              resetFake();
            }}
          >
            {confirmReset ? "한 번 더 누르면 처음으로 돌아가요" : "가짜 자료 처음으로"}
          </button>
        </section>
      )}
      <button type="button" className={styles.bar} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon name="user" size={18} />
        <span>보는 사람 · {label}</span>
      </button>
    </div>
  );
}
