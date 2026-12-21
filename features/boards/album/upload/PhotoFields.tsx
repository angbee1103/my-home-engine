"use client";

/**
 * 고른 사진 한 장 맞추기(시안 3-3 오른쪽 칸 · 3-4 "미리보기 영역" 단계).
 * - 목록 미리보기 영역: 정방형 칸을 움직여서 고르기(F4 CropStage — 끌기 · 두 손가락 · 휠 · 막대 · 화살표) + "목록에서는 이렇게".
 * - 이 사진 태그: 이 게시판의 태그 + 이번에 새로 만든 태그를 켜고 끄기 · [+ 새 태그] · [이 태그를 모든 사진에 더하기].
 * - 설명(선택 · 검색에 쓰여요 · ALBUM_DESC_MAX).
 */

import { CropStage } from "@/components/common/media/CropStage";
import { ALBUM_DESC_MAX } from "@/lib/config/limits";
import { cropBackground } from "@/lib/media/crop";
import { UPLOAD } from "@/lib/text/album";
import { NewTag } from "../NewTag";
import type { LocalPhoto } from "./useLocalPhotos";
import styles from "./upload.module.css";
import albumCss from "../album.module.css";

type Props = {
  photo: LocalPhoto;
  index: number;
  tags: string[];
  onPatch: (p: Partial<LocalPhoto>) => void;
  onNewTag: (tag: string) => void;
  onTagsToAll: (tags: string[]) => void;
  /** 폰: 안내 글이 달라요 · "모든 사진에 더하기"는 다음 단계에서 */
  narrow: boolean;
};

export function PhotoFields({ photo: p, index, tags, onPatch, onNewTag, onTagsToAll, narrow }: Props) {
  const all = [...new Set([...tags, ...p.tags])];
  const label = UPLOAD.label(index + 1);
  const bg = cropBackground(p.w, p.h, 1, p.thumb);
  return (
    <div className={styles.fields} data-testid="upload-fields">
      {!narrow && (
        <div className={styles.fieldsHead}>
          <strong>{UPLOAD.cropHead(label)}</strong>
          <span className={styles.soft}>{UPLOAD.cropNote}</span>
        </div>
      )}
      <div className={styles.cropRow}>
        <div className={styles.cropBox}>
          <CropStage key={p.key} image={{ url: p.url, w: p.w, h: p.h, name: p.file.name }} ratio={1} crop={p.thumb} onChange={(thumb) => onPatch({ thumb })} />
        </div>
        <div className={styles.previewCol}>
          <span className={styles.lab}>{UPLOAD.preview}</span>
          <span className={styles.preview} aria-hidden="true" style={{ backgroundImage: `url("${p.url}")`, ...bg }} data-testid="upload-preview" />
        </div>
      </div>
      {narrow && <p className={styles.soft}>{UPLOAD.cropNoteMobile}</p>}
      <div>
        <div className={styles.labRow}>
          <span className={styles.lab}>{UPLOAD.tagsHead}</span>
          {!narrow && p.tags.length > 0 && (
            <button type="button" className={styles.lnk} onClick={() => onTagsToAll(p.tags)}>
              {UPLOAD.tagsToAll}
            </button>
          )}
        </div>
        <div className={albumCss.tagPicks} role="group" aria-label={`${label} ${UPLOAD.tagsHead}`}>
          {all.map((t) => (
            <button key={t} type="button" className={albumCss.tagPick} aria-pressed={p.tags.includes(t)} onClick={() => onPatch({ tags: p.tags.includes(t) ? p.tags.filter((x) => x !== t) : [...p.tags, t] })}>
              #{t}
            </button>
          ))}
          <NewTag
            onAdd={(t) => {
              onNewTag(t);
              if (!p.tags.includes(t)) onPatch({ tags: [...p.tags, t] });
            }}
          />
        </div>
      </div>
      <label className={styles.field}>
        <span className={styles.lab}>{UPLOAD.desc}</span>
        <input className={styles.input} value={p.desc} maxLength={ALBUM_DESC_MAX} onChange={(e) => onPatch({ desc: e.target.value })} placeholder="" />
      </label>
    </div>
  );
}
