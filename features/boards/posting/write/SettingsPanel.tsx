"use client";

/**
 * 글 설정(시안 2-5 아래 접는 칸 · 2-6 [다음]을 누르면 나오는 창 · D4 4-1 [글 설정]).
 * 태그 · 공개 범위 · 대표 이미지 · 글 배경과 겉 테두리 · 화면 효과 · 글 브금 · 연관 포스트 · 댓글.
 * "댓글" 칸은 게시판 댓글이 켜져 있을 때만 보여요(D3 12장 12번).
 */

import { useState, type KeyboardEvent } from "react";
import { FxField } from "@/components/common/FxField";
import { VisibilityField } from "@/components/common/VisibilityField";
import type { Visibility } from "@/lib/config/keys";
import { TAG_MAX } from "@/lib/config/limits";
import type { BoardItem, LinkedPost, Reach } from "@/lib/data/types";
import type { Cover, PostingSettings } from "@/lib/data/posting";
import { boardTargetOf } from "@/lib/data/targets";
import { bgmSource } from "@/lib/media/youtube";
import { SET } from "@/lib/text/posting";
import { CoverField } from "./CoverField";
import { LookField } from "./LookField";
import { RelatedField } from "./RelatedField";
import styles from "./settings.module.css";

export type SettingsValue = {
  tags: string[];
  vis: Visibility;
  pw: string;
  cover: Cover | null;
  settings: PostingSettings;
  related: LinkedPost[];
};

type Props = {
  board: BoardItem;
  value: SettingsValue;
  onChange: (patch: Partial<SettingsValue>) => void;
  mode: "new" | "edit";
  pwError?: string;
  postId: string | null;
  reach: Reach;
};

export function SettingsPanel({ board, value: v, onChange, mode, pwError, postId, reach }: Props) {
  const [tagDraft, setTagDraft] = useState("");
  const s = v.settings;
  const setS = (p: Partial<PostingSettings>) => onChange({ settings: { ...s, ...p } });
  const bgmBad = s.bgm.url.trim() !== "" && !bgmSource(s.bgm.url.trim());

  function tagKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault();
    const t = tagDraft.trim().replace(/^#/, "");
    if (!t || v.tags.includes(t) || v.tags.length >= TAG_MAX.perPost) return setTagDraft("");
    onChange({ tags: [...v.tags, t.slice(0, TAG_MAX.length)] });
    setTagDraft("");
  }

  return (
    <div className={styles.grid} data-testid="settings-panel">
      <div className={styles.card}>
        <h3 className={styles.cardTitle}>{SET.tags}</h3>
        {v.tags.length > 0 && (
          <div className={styles.chips}>
            {v.tags.map((t) => (
              <span key={t} className={styles.tagc}>
                #{t}
                <button type="button" aria-label={SET.tagRemove(t)} onClick={() => onChange({ tags: v.tags.filter((x) => x !== t) })}>
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        <label className={styles.fieldLabel}>
          <span className="sr-only">{SET.tagAdd}</span>
          <input className={styles.inp} value={tagDraft} onChange={(e) => setTagDraft(e.target.value)} onKeyDown={tagKey} placeholder={SET.tagPlaceholder} />
        </label>
      </div>

      <div className={styles.card}>
        <VisibilityField
          kind="posting"
          board={boardTargetOf(board)}
          value={v.vis}
          onChange={(vis) => onChange({ vis })}
          password={v.pw}
          onPassword={(pw) => onChange({ pw })}
          mode={mode}
          look="radio"
          pwError={pwError}
        />
      </div>

      <div className={styles.wide}>
        <CoverField value={v.cover} onChange={(cover) => onChange({ cover })} reach={reach} />
      </div>

      <div className={styles.wide}>
        <LookField bg={s.bg} frame={s.frame} onBg={(bg) => setS({ bg })} onFrame={(frame) => setS({ frame })} reach={reach} />
      </div>

      <div className={styles.card}>
        <FxField value={s.fx} onChange={(fx) => setS({ fx })} label={SET.fx} />
      </div>

      <div className={styles.card}>
        <h3 className={styles.cardTitle}>{SET.bgm}</h3>
        <label className={styles.fieldLabel}>
          <span className="sr-only">{SET.bgmPlaceholder}</span>
          <input
            className={styles.inp}
            value={s.bgm.url}
            onChange={(e) => setS({ bgm: { ...s.bgm, url: e.target.value } })}
            placeholder={SET.bgmPlaceholder}
            aria-invalid={bgmBad}
            inputMode="url"
            spellCheck={false}
          />
        </label>
        {bgmBad && (
          <p className={styles.warn} role="alert">
            {SET.bgmBad}
          </p>
        )}
        <label className={styles.opt}>
          <input type="checkbox" checked={s.bgm.show} onChange={(e) => setS({ bgm: { ...s.bgm, show: e.target.checked } })} />
          {SET.bgmShow}
        </label>
      </div>

      <RelatedField value={v.related} onChange={(related) => onChange({ related })} self={postId} />

      {board.comments === "on" && (
        <div className={styles.card}>
          <h3 className={styles.cardTitle}>{SET.comments}</h3>
          <label className={styles.opt}>
            <input type="checkbox" checked={s.comments.on} onChange={(e) => setS({ comments: { ...s.comments, on: e.target.checked } })} />
            {SET.commentsOn}
          </label>
          <label className={styles.opt}>
            <input type="checkbox" checked={s.comments.photos} onChange={(e) => setS({ comments: { ...s.comments, photos: e.target.checked } })} disabled={!s.comments.on} />
            {SET.commentsPhotos}
          </label>
        </div>
      )}
    </div>
  );
}
