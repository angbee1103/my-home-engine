"use client";

/**
 * 제어판 › 멤버 › [맡기기] 탭(시안 12-5 p_m_delegate · D2 3장) — 주인만 봐요(delegate.manage · 스위치와 상관없이).
 *
 * - 스위치 아홉: 홈 · 게시판 넷 / 멤버 · 휴지통 · 백업 다섯. 세계형을 쓰는 홈(또는 이미 맡긴 홈)에는 열째 "세계형 홈 설정"이 더 보여요(W1-①).
 * - "게시판 설정"을 끄면 "게시판 권한 · 지우기"도 꺼지고 잠겨요(보이되 막힘 + 까닭 — D2 3-1).
 * - [모두 켜기] · [모두 끄기] · "지금 N / 9가지 맡김". 바꾼 뒤 [저장]을 눌러야 적용돼요(memberDraft).
 * - "늘 주인만" 네 가지 목록(D2 3-2).
 */

import { Button } from "@/components/common/Button";
import { Card } from "@/features/admin/home/parts";
import { DELEGATE_KEYS, DELEGATE_KEYS_V1, type DelegateKey } from "@/lib/config/keys";
import { ADMIN_MEMBERS } from "@/lib/text/adminMembers";
import { DELEGATE_LABEL } from "@/lib/text/labels";
import { useWorldHome } from "@/features/world/useWorldHome";
import { useMemberDraft, type Delegates } from "./memberDraft";
import home from "@/features/admin/home/home.module.css";
import styles from "./members.module.css";

const T = ADMIN_MEMBERS.delegate;
const A: DelegateKey[] = ["info", "theme", "boards", "perm"];
const B0: DelegateKey[] = ["approve", "members", "join", "trash", "backup"];

export function DelegateTab() {
  const md = useMemberDraft();
  const dg = md.delegates;
  const worldHome = useWorldHome();
  if (!md.canDelegate || !dg) return null;
  const keys: readonly DelegateKey[] = worldHome && (worldHome.on || dg.world) ? DELEGATE_KEYS : DELEGATE_KEYS_V1;
  const B = keys.includes("world") ? [...B0, "world" as const] : B0;
  const all = keys.length;
  const onN = keys.filter((k) => dg[k] && (k !== "perm" || dg.boards)).length;
  const setAll = (on: boolean) => md.setDelegates({ ...dg, ...Object.fromEntries(keys.map((k) => [k, on])) } as Delegates);

  const row = (k: DelegateKey) => {
    const locked = k === "perm" && !dg.boards;
    const on = dg[k] && !locked;
    return (
      <button
        key={k}
        type="button"
        role="switch"
        aria-checked={on}
        className={home.tgl}
        disabled={locked}
        onClick={() => md.setDelegates({ ...dg, [k]: !dg[k] })}
        data-testid={`delegate-${k}`}
      >
        <i aria-hidden="true" />
        <span>
          {DELEGATE_LABEL[k]}
          <small>{locked ? T.permLocked : T.rows[k]}</small>
        </span>
      </button>
    );
  };

  return (
    <div className={home.g2} data-testid="delegate-tab">
      <Card title={T.cardA}>
        <div className={styles.dgList}>{A.map(row)}</div>
      </Card>
      <Card title={T.cardB}>
        <div className={styles.dgList}>{B.map(row)}</div>
      </Card>
      <section className={`${home.card} ${styles.wide}`}>
        <div className={styles.dgBar}>
          <b data-testid="delegate-count">{T.count(onN, all)}</b>
          <Button className={home.btnSm} onClick={() => setAll(true)} disabled={onN === all}>
            {T.allOn}
          </Button>
          <Button className={home.btnSm} onClick={() => setAll(false)} disabled={keys.every((k) => !dg[k])}>
            {T.allOff}
          </Button>
        </div>
        <p className={home.hint} style={{ marginBottom: 10 }}>
          {T.hint(all)}
        </p>
        <h2 className={styles.h3}>{T.ownerOnlyHead}</h2>
        <ul className={styles.ownerOnly}>
          {T.ownerOnly.map((o) => (
            <li key={o}>{o}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
