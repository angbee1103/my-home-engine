"use client";

/**
 * 오른쪽 정보 패널(시안 6-3 · 폰 6-4는 무대 아래) — 번호 색인 탭 01 프로필 · 02 로그 · 03 관계(켠 탭만).
 * 탭을 다 끈 카드는 전신 그림과 이름만(D4 4-5).
 * - 로그 탭: 이 캐릭터가 나온 포스팅 글(읽을 수 있는 글만 — D7 G7) → 누르면 그 글로.
 * - 관계 탭: 손으로 쓴 관계 줄(관계 이름 · 상대 · 두상 · 한 줄).
 * - 편집 중: [+ 포스팅형 글 이어붙이기] · [+ 관계 더하기] · 관계 줄 고치기 · 빼기(D4 4-5).
 */

import Link from "@/components/common/Link";
import { useState } from "react";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { Icon } from "@/components/icons/Icon";
import { CARD_LIMITS } from "@/lib/config/limits";
import type { Reach } from "@/lib/data/types";
import { CARD_RATIO, type CardRel } from "@/lib/data/card";
import { ROUTES } from "@/lib/routes";
import { listDate } from "@/lib/text/date";
import { VIEW } from "@/lib/text/card";
import { CardHeader, CardProfile } from "./CardProfile";
import type { CardEditApi } from "./useCardEdit";
import styles from "./view.module.css";

type Tab = "profile" | "log" | "rel";

type Props = {
  edit: CardEditApi;
  tags: string[];
  reach: Reach;
  onPickHead: () => void;
  onPickRel: (i: number) => void;
  onAddLog: () => void;
};

export function CardPanel({ edit, tags, reach, onPickHead, onPickRel, onAddLog }: Props) {
  const c = edit.value.card;
  const tabs = (["profile", "log", "rel"] as const).filter((t) => c.tabs[t]);
  const [pick, setPick] = useState<Tab>("profile");
  const tab = tabs.includes(pick) ? pick : tabs[0];

  if (!tab) {
    return (
      <div className={styles.body} data-testid="card-notabs">
        <CardHeader edit={edit} tags={tags} />
      </div>
    );
  }
  return (
    <>
      <div className={styles.tabs} role="tablist" aria-label={VIEW.tabsLabel} data-count={tabs.length}>
        {tabs.map((t, i) => (
          <button key={t} type="button" role="tab" id={`card-tab-${t}`} aria-selected={tab === t} aria-controls="card-tabpanel" className={styles.tab} onClick={() => setPick(t)}>
            <span className={styles.tabNum} aria-hidden="true">
              {String(i + 1).padStart(2, "0")}
            </span>
            <span className={styles.tabLabel}>{VIEW.tabs[t]}</span>
          </button>
        ))}
      </div>
      <div className={styles.body} id="card-tabpanel" role="tabpanel" aria-labelledby={`card-tab-${tab}`}>
        {tab === "profile" && <CardProfile edit={edit} tags={tags} reach={reach} onPickHead={onPickHead} />}
        {tab === "log" && <LogTab edit={edit} onAdd={onAddLog} />}
        {tab === "rel" && <RelTab edit={edit} onPick={onPickRel} />}
      </div>
    </>
  );
}

function LogTab({ edit, onAdd }: { edit: CardEditApi; onAdd: () => void }) {
  const logs = edit.value.logs;
  return (
    <div data-testid="card-logs">
      <p className={styles.soft}>{VIEW.logIntro}</p>
      {logs.length === 0 && <p className={styles.soft}>{VIEW.logEmpty}</p>}
      {logs.map((g) => (
        <Link key={g.id} href={ROUTES.post(g.board_id, g.id)} className={styles.post} data-testid="card-log">
          <span className={styles.postDate}>
            {listDate(g.created_at)}
            {g.tag && <br />}
            {g.tag && `#${g.tag}`}
          </span>
          <strong>{g.title}</strong>
        </Link>
      ))}
      {edit.on && (
        <button type="button" className={styles.addBtn} onClick={onAdd}>
          {VIEW.logAdd}
        </button>
      )}
    </div>
  );
}

function RelTab({ edit, onPick }: { edit: CardEditApi; onPick: (i: number) => void }) {
  const c = edit.value.card;
  const set = (i: number, r: Partial<CardRel>) => edit.local({ card: { ...c, rels: c.rels.map((x, k) => (k === i ? { ...x, ...r } : x)) } });
  return (
    <div data-testid="card-rels">
      <p className={styles.soft}>{VIEW.relIntro}</p>
      {c.rels.length === 0 && <p className={styles.soft}>{VIEW.relEmpty}</p>}
      {c.rels.map((r, i) => (
        <div key={i} className={styles.rel} data-testid="card-rel">
          <span className={styles.relFace}>
            <CroppedImage img={r.face?.img ?? null} ratio={CARD_RATIO.face} crop={r.face?.crop} />
            {edit.on && (
              <button type="button" className={styles.editPic} onClick={() => onPick(i)} aria-label={VIEW.relFace(r.name)} title={VIEW.relFace(r.name)}>
                <Icon name="image" size={16} />
              </button>
            )}
          </span>
          {edit.on ? (
            <span className={styles.relEdit}>
              <input className={styles.cellInput} value={r.name} maxLength={CARD_LIMITS.field} aria-label={VIEW.relName} placeholder={VIEW.relName} onChange={(e) => set(i, { name: e.target.value })} onBlur={() => edit.commit({})} />
              <input className={styles.cellInput} value={r.rel} maxLength={CARD_LIMITS.field} aria-label={VIEW.relRel} placeholder={VIEW.relRel} onChange={(e) => set(i, { rel: e.target.value })} onBlur={() => edit.commit({})} />
              <input className={styles.cellInput} value={r.line} maxLength={CARD_LIMITS.field} aria-label={VIEW.relLine} placeholder={VIEW.relLine} onChange={(e) => set(i, { line: e.target.value })} onBlur={() => edit.commit({})} />
            </span>
          ) : (
            <span className={styles.relText}>
              <strong>{r.name}</strong>
              {r.rel && <span className={styles.relRel}>{r.rel}</span>}
              {r.line && <span>{r.line}</span>}
            </span>
          )}
          {edit.on && (
            <button type="button" className={styles.iconBtn} aria-label={VIEW.relRemove(r.name)} onClick={() => edit.commit({ card: { ...c, rels: c.rels.filter((_, k) => k !== i) } })}>
              <Icon name="close" size={16} />
            </button>
          )}
        </div>
      ))}
      {edit.on && c.rels.length < CARD_LIMITS.rels && (
        <button type="button" className={styles.addBtn} onClick={() => edit.commit({ card: { ...c, rels: [...c.rels, { name: "", rel: "", line: "", face: null }] } })}>
          {VIEW.relAdd}
        </button>
      )}
    </div>
  );
}
