"use client";

/**
 * 메모 낱장을 쓰는 칸 — 새 메모의 "첫 메모"(시안 4-3 · 4-4)와 타래의 이어 쓰는 칸(시안 4-1 · 4-2)이 같이 써요.
 *
 * - 도구: [사진](여러 장 넣기 창 — 파일 / 앨범 · 남은 수만큼 한꺼번에 · MEMO_PHOTOS장까지) · 바탕 여섯 · [B] 굵게(편집기의 도구 줄 — 굵게만 · D5 7-1 끝줄).
 * - 바탕을 고르면 칸의 바탕이 그 색을 연하게 한 색이 돼요(견본은 진한 그대로 — softBg · 2026-12-16 · 글자 색은 바탕 밝기로). 고른 견본을 한 번 더 누르면 바탕 없음(면 색).
 * - Ctrl+Enter(맥은 ⌘+Enter)로 onSubmit — 편집기의 "줄 바꾸기"보다 먼저 받아요.
 * - 글을 비울 때(잇고 난 뒤 · 새로 쓰기)는 부모가 editorKey를 바꿔 편집기를 새로 그려요.
 * - 글씨 크기 · 줄 간격은 올라간 낱장과 같게(2026-12-06 — 쓰는 칸 글씨가 더 커 보였음 · CSS).
 * - 폰의 이어 쓰는 칸(compact)은 쓰는 동안 자판 위에 붙어요(ThreadView · CSS) — 그래서 도구를 눌러도 글 칸의 초점을
 *   뺏지 않고(자판이 내려가 칸이 떨어지지 않게) · 작은 칸 안에서 굴러가니 굴려 맞추는 여백도 작게.
 * - 폰의 이어 쓰는 칸은 [B]를 바탕 단추 옆에 두고, 편집기의 자판 위 도구 줄은 숨겨요(2026-12-06 — 보는 자리를 넓게).
 */

import { useState, type CSSProperties, type KeyboardEvent } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import { RichEditor } from "@/components/common/editor/RichEditor";
import { MultiPicker } from "@/components/common/media/MultiPicker";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { useToast } from "@/components/common/toast/ToastProvider";
import { Icon } from "@/components/icons/Icon";
import { MEMO_PHOTOS } from "@/lib/config/limits";
import { MEMO_BG_COLORS } from "@/lib/config/swatches";
import { inkOn, softBg, type MemoAlign } from "@/lib/data/memo";
import type { Reach } from "@/lib/data/types";
import type { ImageRef } from "@/lib/media/refs";
import { refKey } from "@/lib/media/refs";
import type { Blocks } from "@/lib/richtext/blocks";
import { COMPOSE } from "@/lib/text/memo";
import styles from "./memo.module.css";

type Props = {
  editorKey: string | number;
  initial: Blocks | null;
  onBody: (b: Blocks) => void;
  photos: ImageRef[];
  onPhotos: (p: ImageRef[]) => void;
  bg: string | null;
  onBg: (bg: string | null) => void;
  reach: Reach;
  label: string;
  placeholder: string;
  onSubmit?: () => void;
  /** 폰의 이어 쓰는 칸(시안 4-2): 바탕 견본은 [바탕] 버튼을 눌러야 보여요 */
  compact?: boolean;
  /** 이 타래의 글 정렬 — 쓰는 칸도 올라간 낱장과 같게 */
  align?: MemoAlign;
  testId?: string;
};

/** 낱장 글의 줄 간격 — 올라간 낱장(EntryCard)과 쓰는 칸이 같은 값을 써요 */
export const ENTRY_LINE_HEIGHT = 1.8;

/** 바탕을 칸에 입히는 CSS 변수(바탕 없음이면 테마 그대로) — 고른 견본 색(pick)보다 연하게 깔아요 */
export function bgStyle(pick: string | null): CSSProperties | undefined {
  if (!pick) return undefined;
  const bg = softBg(pick);
  const ink = inkOn(bg);
  return { ["--c-sf" as string]: bg, ["--c-tx" as string]: ink, ["--c-tx-soft" as string]: `color-mix(in srgb, ${ink} 62%, ${bg})`, ["--c-line-soft" as string]: `color-mix(in srgb, ${ink} 16%, ${bg})`, background: bg, color: ink };
}

export function EntryFields({ editorKey, initial, onBody, photos, onPhotos, bg, onBg, reach, label, placeholder, onSubmit, compact = false, align = "left", testId }: Props) {
  const toast = useToast();
  const [picker, setPicker] = useState(false);
  const [swOpen, setSwOpen] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const full = photos.length >= MEMO_PHOTOS;

  const openPicker = () => {
    if (full) toast.show(COMPOSE.photoFull);
    else setPicker(true);
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!onSubmit || e.key !== "Enter" || !(e.ctrlKey || e.metaKey) || e.nativeEvent.isComposing) return;
    e.preventDefault();
    e.stopPropagation(); // 편집기의 "줄 바꾸기"(Mod-Enter)보다 먼저
    onSubmit();
  };

  // 폰의 이어 쓰는 칸: 누르는 순간 글 칸의 초점을 그대로 둬요(자판 · 자판 위에 붙은 칸이 그대로)
  const keepFocus = compact ? (e: { preventDefault: () => void }) => e.preventDefault() : undefined;

  const swatches = (
    <span className={styles.swatches} role="group" aria-label={COMPOSE.bg}>
      {!compact && <span className={styles.toolNote}>{COMPOSE.bg}</span>}
      {MEMO_BG_COLORS.map((c) => (
        <button key={c} type="button" onMouseDown={keepFocus} className={styles.sw} style={{ ["--sw" as string]: c }} aria-pressed={bg === c} aria-label={COMPOSE.bgSwatch(c)} onClick={() => onBg(bg === c ? null : c)} />
      ))}
    </span>
  );

  return (
    <div className={styles.fields} data-compact={compact ? "1" : "0"} data-testid={testId} onKeyDownCapture={onKey}>
      <div className={styles.tools} role="group" aria-label="메모 도구">
        <button type="button" className={styles.tool} onMouseDown={keepFocus} onClick={openPicker} aria-label={COMPOSE.photoAdd}>
          <Icon name="image" size={18} />
          {!compact && <span>{COMPOSE.photo}</span>}
        </button>
        {compact ? (
          <button type="button" className={styles.tool} onMouseDown={keepFocus} aria-label={COMPOSE.bgPick} aria-expanded={swOpen} onClick={() => setSwOpen((x) => !x)}>
            <span className={styles.bgDot} style={{ background: bg ?? "var(--c-sf)" }} />
          </button>
        ) : (
          swatches
        )}
        {compact && editor && <BoldButton editor={editor} />}
        <span className={styles.picNote} aria-live="polite">
          {COMPOSE.photoNote(photos.length)}
        </span>
      </div>
      {compact && swOpen && <div className={styles.swRow}>{swatches}</div>}
      <div className={styles.editorBox} style={bgStyle(bg)} data-align={align}>
        <RichEditor
          key={editorKey}
          value={initial}
          onChange={onBody}
          mode="bold"
          baseLineHeight={ENTRY_LINE_HEIGHT}
          scrollPad={compact ? 8 : undefined}
          onEditor={compact ? setEditor : undefined}
          label={label}
          placeholder={placeholder}
          testId={testId ? `${testId}-editor` : undefined}
        />
        {photos.length > 0 && (
          <div className={styles.newPics}>
            {photos.map((p) => (
              <span key={refKey(p)} className={styles.newPic}>
                <CroppedImage img={p} ratio={1} />
                <button type="button" className={styles.picX} onMouseDown={keepFocus} aria-label={COMPOSE.photoRemove} onClick={() => onPhotos(photos.filter((x) => refKey(x) !== refKey(p)))}>
                  <Icon name="close" size={12} />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
      <MultiPicker
        open={picker}
        onClose={() => setPicker(false)}
        title={COMPOSE.photoAdd}
        max={MEMO_PHOTOS - photos.length}
        reach={reach}
        onPick={(imgs) => {
          setPicker(false);
          const have = new Set(photos.map(refKey));
          onPhotos([...photos, ...imgs.filter((x) => !have.has(refKey(x)))].slice(0, MEMO_PHOTOS));
        }}
      />
    </div>
  );
}

/** 폰 잇는 칸의 [B] — 편집기 도구 줄의 굵게와 같은 일(누르는 순간 글 칸 초점을 그대로 둬요) */
function BoldButton({ editor }: { editor: Editor }) {
  const on = useEditorState({ editor, selector: ({ editor: e }) => e.isActive("bold") });
  return (
    <button
      type="button"
      className={[styles.tool, styles.boldTool].join(" ")}
      data-mark="bold"
      aria-label={COMPOSE.bold}
      aria-pressed={on}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => editor.chain().focus().toggleBold().run()}
    >
      B
    </button>
  );
}
