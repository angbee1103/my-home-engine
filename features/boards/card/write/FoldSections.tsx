"use client";

/**
 * 쓰기 화면의 접는 칸(시안 6-5 · 6-6) — 로그 · 관계 · 다른 버전 · 캐릭터 브금 · 화면 효과.
 * - 로그: 내가 읽을 수 있는 포스팅 글만 골라 담아요(LogPicker) · ↑ ↓ ×.
 * - 관계: 손으로 쓰는 줄(관계 이름 · 상대 이름 · 두상 · 한 줄) · 양방향 연결은 하지 않아요.
 * - 다른 버전: 이 카드의 버전 이름 · 동그라미 그림(이 버전 전신에서 자르기 / 따로 올리기) + 이어붙인 내 카드(VersionPicker — 내 카드만).
 * - 캐릭터 브금: 보일 제목 + 유튜브 주소(영상 · 플리) — 유튜브 주소가 아니면 빨간 글.
 * - 화면 효과: F4의 칸(D4 3-12 — 그리는 것은 F19).
 */

import { useState, type ReactNode } from "react";
import { FxField } from "@/components/common/FxField";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { ImagePicker } from "@/components/common/media/ImagePicker";
import { Icon } from "@/components/icons/Icon";
import { CARD_LIMITS } from "@/lib/config/limits";
import { CARD_RATIO, faceOf, type CardData, type CardVersion } from "@/lib/data/card";
import type { LinkedPost, Reach } from "@/lib/data/types";
import { bgmSource } from "@/lib/media/youtube";
import { listDate } from "@/lib/text/date";
import { VIEW, WRITE } from "@/lib/text/card";
import { LogPicker, VersionPicker } from "../CardPickers";
import styles from "./write.module.css";

function Fold({ title, count, children, id }: { title: string; count: string; children: ReactNode; id: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={styles.fold} aria-expanded={open} aria-controls={id} onClick={() => setOpen((x) => !x)} data-testid={`fold-${id}`}>
        <strong>{title}</strong>
        <small>{count}</small>
        <Icon name={open ? "chevronUp" : "chevronDown"} size={16} />
      </button>
      {open && (
        <div className={styles.foldBody} id={id}>
          {children}
        </div>
      )}
    </>
  );
}

type Props = {
  card: CardData;
  onCard: (c: CardData) => void;
  logs: LinkedPost[];
  onLogs: (l: LinkedPost[]) => void;
  versions: CardVersion[];
  onVersions: (v: CardVersion[]) => void;
  self: string | null;
  reach: Reach;
  bgmError: boolean;
};

export function FoldSections({ card, onCard, logs, onLogs, versions, onVersions, self, reach, bgmError }: Props) {
  const [logPick, setLogPick] = useState(false);
  const [verPick, setVerPick] = useState(false);
  const [facePick, setFacePick] = useState<number | "ver" | null>(null);
  const moveLog = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= logs.length) return;
    const a = [...logs];
    [a[i], a[j]] = [a[j]!, a[i]!];
    onLogs(a);
  };
  const setRel = (i: number, p: Partial<CardData["rels"][number]>) => onCard({ ...card, rels: card.rels.map((r, k) => (k === i ? { ...r, ...p } : r)) });
  const myFace = faceOf(card);
  const bgmBad = bgmError || (card.bgm.url.trim() !== "" && !bgmSource(card.bgm.url.trim()));

  return (
    <>
      {card.tabs.log && (
        <Fold title={WRITE.logs} count={WRITE.logsCount(logs.length)} id="card-fold-logs">
          <p className={styles.sub}>{WRITE.logsSub}</p>
          <div className={styles.foldList}>
            {logs.length === 0 && <p className={styles.sub}>{VIEW.logEmpty}</p>}
            {logs.map((g, i) => (
              <div key={g.id} className={styles.logLine}>
                <span>
                  <small>{listDate(g.created_at)}</small>
                  {g.title}
                </span>
                <span className={styles.ops}>
                  <button type="button" className={styles.ic} aria-label={`${g.title} ${WRITE.up}`} disabled={i === 0} onClick={() => moveLog(i, -1)}>
                    <Icon name="arrowUp" size={16} />
                  </button>
                  <button type="button" className={styles.ic} aria-label={`${g.title} ${WRITE.down}`} disabled={i === logs.length - 1} onClick={() => moveLog(i, 1)}>
                    <Icon name="arrowDown" size={16} />
                  </button>
                  <button type="button" className={styles.ic} aria-label={`${g.title} 빼기`} onClick={() => onLogs(logs.filter((x) => x.id !== g.id))}>
                    <Icon name="close" size={16} />
                  </button>
                </span>
              </div>
            ))}
          </div>
          <button type="button" className={styles.add} onClick={() => setLogPick(true)}>
            {WRITE.logsPick}
          </button>
          <LogPicker open={logPick} onClose={() => setLogPick(false)} value={logs} onChange={onLogs} self={self} />
        </Fold>
      )}

      {card.tabs.rel && (
        <Fold title={WRITE.rels} count={WRITE.relsCount(card.rels.length)} id="card-fold-rels">
          <p className={styles.sub}>{WRITE.relsSub}</p>
          {card.rels.map((r, i) => (
            <div key={i} className={styles.relLine}>
              <button type="button" className={styles.circle} aria-label={VIEW.relFace(r.name)} onClick={() => setFacePick(i)}>
                <CroppedImage img={r.face?.img ?? null} ratio={1} crop={r.face?.crop} />
              </button>
              <span className={styles.relFields}>
                <input className={styles.kin} value={r.name} maxLength={CARD_LIMITS.field} aria-label={VIEW.relName} placeholder={VIEW.relName} onChange={(e) => setRel(i, { name: e.target.value })} />
                <input className={styles.kin} value={r.rel} maxLength={CARD_LIMITS.field} aria-label={VIEW.relRel} placeholder={VIEW.relRel} onChange={(e) => setRel(i, { rel: e.target.value })} />
                <input className={styles.vin} value={r.line} maxLength={CARD_LIMITS.field} aria-label={VIEW.relLine} placeholder={VIEW.relLine} onChange={(e) => setRel(i, { line: e.target.value })} />
              </span>
              <button type="button" className={styles.ic} aria-label={VIEW.relRemove(r.name)} onClick={() => onCard({ ...card, rels: card.rels.filter((_, k) => k !== i) })}>
                <Icon name="close" size={16} />
              </button>
            </div>
          ))}
          {card.rels.length < CARD_LIMITS.rels && (
            <button type="button" className={styles.add} onClick={() => onCard({ ...card, rels: [...card.rels, { name: "", rel: "", line: "", face: null }] })}>
              {VIEW.relAdd}
            </button>
          )}
        </Fold>
      )}

      <Fold title={WRITE.vers} count={WRITE.versCount(versions.length)} id="card-fold-vers">
        <p className={styles.sub}>{WRITE.versSub}</p>
        <label>
          <span className={styles.lab}>{WRITE.verName}</span>
          <input className={styles.inp} value={card.ver.name} maxLength={CARD_LIMITS.field} onChange={(e) => onCard({ ...card, ver: { ...card.ver, name: e.target.value } })} />
        </label>
        <span className={styles.lab}>{WRITE.verFace}</span>
        <button type="button" className={styles.circle} aria-label={WRITE.verFace} onClick={() => setFacePick("ver")}>
          <CroppedImage img={myFace?.img ?? null} ratio={1} crop={myFace?.crop} />
        </button>
        <div className={styles.vers}>
          {versions.map((v) => (
            <span key={v.id} className={styles.ver} data-testid="write-version">
              <span className={styles.circle} aria-hidden="true">
                <CroppedImage img={v.face?.img ?? null} ratio={1} crop={v.face?.crop} />
              </span>
              <span>{v.name || v.title}</span>
              <button type="button" className={styles.lnk} onClick={() => onVersions(versions.filter((x) => x.id !== v.id))} aria-label={`${v.title} ${WRITE.verRemove}`}>
                {WRITE.verRemove}
              </button>
            </span>
          ))}
          {versions.length < CARD_LIMITS.versions && (
            <span className={styles.ver}>
              <button type="button" className={styles.circle} aria-label={VIEW.verAdd} onClick={() => setVerPick(true)}>
                <Icon name="plus" size={20} />
              </button>
              <span>{WRITE.verAdd}</span>
            </span>
          )}
        </div>
        <VersionPicker open={verPick} onClose={() => setVerPick(false)} value={versions} onChange={onVersions} self={self} />
      </Fold>

      <Fold title={WRITE.bgm} count={card.bgm.title || (card.bgm.url ? VIEW.bgmUntitled : "")} id="card-fold-bgm">
        <label>
          <span className={styles.lab}>{WRITE.bgmTitle}</span>
          <input className={styles.inp} value={card.bgm.title} maxLength={CARD_LIMITS.field} onChange={(e) => onCard({ ...card, bgm: { ...card.bgm, title: e.target.value } })} />
        </label>
        <label>
          <span className={styles.lab}>{WRITE.bgmUrl}</span>
          <input
            className={styles.inp}
            value={card.bgm.url}
            inputMode="url"
            aria-invalid={bgmBad}
            aria-describedby={bgmBad ? "card-bgm-err" : undefined}
            onChange={(e) => onCard({ ...card, bgm: { ...card.bgm, url: e.target.value } })}
          />
        </label>
        {bgmBad && (
          <p id="card-bgm-err" className={styles.warn} role="alert">
            {WRITE.bgmBad}
          </p>
        )}
      </Fold>

      <Fold title={WRITE.fx} count="" id="card-fold-fx">
        <FxField value={card.fx} onChange={(fx) => onCard({ ...card, fx })} />
      </Fold>

      <ImagePicker
        open={facePick !== null}
        onClose={() => setFacePick(null)}
        title={facePick === "ver" ? WRITE.verFace : VIEW.relFace(typeof facePick === "number" ? (card.rels[facePick]?.name ?? "") : "")}
        slots={[{ key: "face", label: facePick === "ver" ? WRITE.verFace : VIEW.relLine, ratio: CARD_RATIO.face }]}
        value={
          facePick === "ver"
            ? myFace
              ? { img: myFace.img, crops: { face: myFace.crop }, from: card.ver.face ? card.ver.face.from : true }
              : null
            : typeof facePick === "number" && card.rels[facePick]?.face
              ? { img: card.rels[facePick]!.face!.img, crops: { face: card.rels[facePick]!.face!.crop } }
              : null
        }
        source={facePick === "ver" ? { label: WRITE.verFaceFrom, img: card.full, hint: WRITE.verFaceHint } : undefined}
        reach={reach}
        onPick={(v) => {
          if (facePick === "ver") onCard({ ...card, ver: { ...card.ver, face: { from: v.from === true, img: v.from ? null : v.img, crop: v.crops.face! } } });
          else if (typeof facePick === "number") setRel(facePick, { face: { img: v.img, crop: v.crops.face! } });
          setFacePick(null);
        }}
      />
    </>
  );
}
