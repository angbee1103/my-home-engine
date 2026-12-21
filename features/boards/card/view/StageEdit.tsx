"use client";

/**
 * 프로필 보기의 바로 고치기 — 무대(전신 그림) 위에 뜨는 칸 둘(시안 6-3 · 6-4 · 확인 2026-12-02 ⓐ ⓑ).
 *
 * - `BackEdit`(오른쪽 위): 뒷배경 = 전신 흐리게 / 단색 / 사진. 흐리게면 흐리게 · 확대 · 좌우 · 위아래 막대,
 *   단색이면 색 고르기 + 색 코드, 사진이면 [배경 사진 넣기].
 * - `BgmEdit`(왼쪽 아래): 캐릭터 브금의 보일 제목 · 유튜브 주소. 주소가 유튜브가 아니면 빨간 글이고 저장하지 않아요.
 * - 폰(좁은 화면)에서는 두 칸 모두 처음에 접혀 있고 머리 단추([배경 ▾] · [♪ 브금 ▾])로 펴고 접어요 — 그림을 가리지 않게(2026-12-02).
 *   PC는 늘 펴져 있어요.
 * - 막대 · 글 칸은 움직이는 동안 화면에서만 바꾸고(edit.local), 손을 떼거나 칸에서 나갈 때 저장해요(edit.commit).
 *   고르는 단추(흐리게 / 단색 / 사진)는 누르면 바로 저장.
 */

import { useState } from "react";
import { ImagePicker } from "@/components/common/media/ImagePicker";
import { Icon } from "@/components/icons/Icon";
import { CARD_LIMITS, DECO_RANGE } from "@/lib/config/limits";
import type { CardBackMode, CardData } from "@/lib/data/card";
import type { Reach } from "@/lib/data/types";
import { bgmSource } from "@/lib/media/youtube";
import { isHex } from "@/lib/richtext/blocks";
import { VIEW, WRITE } from "@/lib/text/card";
import type { CardEditApi } from "./useCardEdit";
import styles from "./view.module.css";

/** 폰에서 접고 펴는 머리 단추 — PC면 아무것도 안 그려요(늘 펴짐) */
function FoldHead({ narrow, open, onToggle, label, icon }: { narrow: boolean; open: boolean; onToggle: () => void; label: string; icon?: "music" }) {
  if (!narrow) return null;
  return (
    <button type="button" className={styles.seFold} aria-expanded={open} onClick={onToggle}>
      {icon && <Icon name={icon} size={16} />}
      <span>{label}</span>
      <Icon name={open ? "chevronUp" : "chevronDown"} size={16} />
    </button>
  );
}

export function BackEdit({ edit, reach, narrow }: { edit: CardEditApi; reach: Reach; narrow: boolean }) {
  const [open, setOpen] = useState(!narrow);
  const shown = open || !narrow;
  const c = edit.value.card;
  const b = c.back;
  const [hex, setHex] = useState(b.color);
  const [photo, setPhoto] = useState(false);
  const local = (p: Partial<CardData["back"]>) => edit.local({ card: { ...c, back: { ...b, ...p } } });
  const save = () => edit.commit({});

  const range = (key: "blur" | "zoom" | "x" | "y", lo: number, hi: number) => (
    <label key={key} className={styles.seRange}>
      <span>{WRITE[key]}</span>
      <input type="range" min={lo} max={hi} value={b[key]} onChange={(e) => local({ [key]: Number(e.target.value) })} onPointerUp={save} onKeyUp={save} onBlur={save} />
    </label>
  );

  return (
    <div className={[styles.stageEdit, styles.backEdit].join(" ")} role="group" aria-label={WRITE.back2} data-testid="stage-back-edit" data-open={shown ? "1" : "0"}>
      <FoldHead narrow={narrow} open={open} onToggle={() => setOpen(!open)} label={VIEW.backFold} />
      {shown && (
        <>
      <div className={styles.seRow}>
        {!narrow && (
          <span className={styles.seLab} aria-hidden="true">
            {VIEW.backLabel}
          </span>
        )}
        <span className={styles.seSeg}>
          {(["blur", "color", "photo"] as CardBackMode[]).map((m) => (
            <button key={m} type="button" aria-pressed={b.mode === m} onClick={() => edit.commit({ card: { ...c, back: { ...b, mode: m } } })}>
              {WRITE.backModes[m]}
            </button>
          ))}
        </span>
      </div>
      {b.mode === "color" && (
        <div className={styles.seRow}>
          <label className={styles.seColor} style={{ background: b.color }}>
            <span className="sr-only">{WRITE.color}</span>
            <input
              type="color"
              value={b.color}
              onChange={(e) => {
                setHex(e.target.value);
                local({ color: e.target.value });
              }}
              onBlur={save}
            />
          </label>
          <input
            className={styles.seHex}
            value={hex}
            maxLength={7}
            aria-label={WRITE.colorCode}
            onChange={(e) => {
              setHex(e.target.value);
              const v = e.target.value.trim();
              const h = v.startsWith("#") ? v : `#${v}`;
              if (isHex(h)) local({ color: h.toLowerCase() });
            }}
            onBlur={save}
          />
        </div>
      )}
      {b.mode === "blur" && (
        <div className={styles.seRanges}>
          {range("blur", DECO_RANGE.card.backBlur.min, DECO_RANGE.card.backBlur.max)}
          {range("zoom", DECO_RANGE.card.zoom.min, DECO_RANGE.card.zoom.max)}
          {range("x", 0, 100)}
          {range("y", 0, 100)}
        </div>
      )}
      {b.mode === "photo" && (
        <div className={styles.seRow}>
          <button type="button" className={styles.seBtn} onClick={() => setPhoto(true)}>
            <Icon name="image" size={16} />
            {b.img ? WRITE.backPhotoChange : WRITE.backPhoto}
          </button>
        </div>
      )}
        </>
      )}
      <ImagePicker
        open={photo}
        onClose={() => setPhoto(false)}
        title={WRITE.backModes.photo}
        slots={[{ key: "back", label: WRITE.backModes.photo, ratio: null }]}
        value={b.img ? { img: b.img, crops: {} } : null}
        reach={reach}
        onPick={(v) => {
          edit.commit({ card: { ...c, back: { ...b, img: v.img } } });
          setPhoto(false);
        }}
      />
    </div>
  );
}

export function BgmEdit({ edit, narrow }: { edit: CardEditApi; narrow: boolean }) {
  const [open, setOpen] = useState(!narrow);
  const shown = open || !narrow;
  const c = edit.value.card;
  const [url, setUrl] = useState(c.bgm.url);
  const bad = url.trim() !== "" && !bgmSource(url.trim());

  function saveUrl() {
    const u = url.trim();
    if (u !== "" && !bgmSource(u)) return; // 유튜브 주소가 아니면 저장하지 않아요(빨간 글)
    if (u === c.bgm.url) return;
    edit.commit({ card: { ...c, bgm: { ...c.bgm, url: u } } });
  }

  return (
    <div className={[styles.stageEdit, styles.bgmEdit].join(" ")} role="group" aria-label={WRITE.bgm} data-testid="stage-bgm-edit" data-open={shown ? "1" : "0"}>
      <FoldHead narrow={narrow} open={open} onToggle={() => setOpen(!open)} label={VIEW.bgmFold} icon="music" />
      {shown && (
        <>
      <div className={styles.seRow}>
        {!narrow && <Icon name="music" size={16} />}
        <input
          className={styles.seText}
          value={c.bgm.title}
          maxLength={CARD_LIMITS.field}
          placeholder={WRITE.bgmTitle}
          aria-label={VIEW.bgmTitleField}
          onChange={(e) => edit.local({ card: { ...c, bgm: { ...c.bgm, title: e.target.value } } })}
          onBlur={() => edit.commit({})}
        />
      </div>
      <div className={styles.seRow}>
        <input
          className={styles.seText}
          value={url}
          inputMode="url"
          placeholder={WRITE.bgmUrl}
          aria-label={VIEW.bgmUrlField}
          aria-invalid={bad}
          aria-describedby={bad ? "stage-bgm-bad" : undefined}
          onChange={(e) => setUrl(e.target.value)}
          onBlur={saveUrl}
          onKeyDown={(e) => {
            if (e.key === "Enter") saveUrl();
          }}
        />
      </div>
      {bad && (
        <p id="stage-bgm-bad" className={styles.seBad} role="alert">
          {WRITE.bgmBad}
        </p>
      )}
        </>
      )}
    </div>
  );
}
