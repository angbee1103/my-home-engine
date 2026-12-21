"use client";

/**
 * 편집기의 작은 창 넷 — 글자색 · 형광펜 · 링크 · 유튜브(시안 2-5 "글자색 고르기" 창 · 2-6 아래 줄).
 * 누른 버튼 바로 아래 작은 창이고, 폰에서는 아래에서 올라와요(공통 창 — D4 3-13).
 * 창이 닫히면 편집기로 초점이 돌아가고, 고른 글자가 그대로 골라져 있어요.
 */

import type { Editor } from "@tiptap/react";
import { useState } from "react";
import { TEXT_THEME_COLORS } from "@/lib/config/keys";
import { FREE_COLORS, HIGHLIGHTS } from "@/lib/config/swatches";
import { isHex, safeHref } from "@/lib/richtext/blocks";
import { youtubeId } from "@/lib/media/youtube";
import { LINK_BAD, THEME_COLOR_LABEL, YOUTUBE_BAD } from "@/lib/text/editor";
import { Button } from "../Button";
import { Dialog } from "../Dialog";
import styles from "./editor.module.css";

/* ── 글자색 ─────────────────────────────────────────────── */

export function ColorDialog({ anchor, value, onClose, onPick }: { anchor: HTMLElement | null; value: string | null; onClose: () => void; onPick: (v: string | null) => void }) {
  const [hex, setHex] = useState("");
  const [bad, setBad] = useState(false);
  const pick = (v: string | null) => {
    onPick(v);
    onClose();
  };
  return (
    <Dialog open={!!anchor} anchor={anchor} onClose={onClose} title="글자색 고르기" testId="color-dialog">
      <span className={styles.lab}>테마 색</span>
      <div className={styles.swatches}>
        {TEXT_THEME_COLORS.map((k) => (
          <button key={k} type="button" className={styles.sw} style={{ background: `var(--c-${k})` }} aria-label={THEME_COLOR_LABEL[k]} aria-pressed={value === `theme:${k}`} onClick={() => pick(`theme:${k}`)} />
        ))}
      </div>
      <span className={styles.lab}>자유 색</span>
      <div className={[styles.swatches, styles.freeSw].join(" ")}>
        {FREE_COLORS.map((c) => (
          <button key={c} type="button" className={styles.sw} style={{ background: c }} aria-label={c} aria-pressed={value === c} onClick={() => pick(c)} />
        ))}
      </div>
      <form
        className={styles.hexRow}
        onSubmit={(e) => {
          e.preventDefault();
          const v = hex.trim().startsWith("#") ? hex.trim() : `#${hex.trim()}`;
          if (isHex(v)) pick(v.toLowerCase());
          else setBad(true);
        }}
      >
        <label className={styles.hexLabel}>
          직접 입력
          <input value={hex} placeholder="#b5523b" onChange={(e) => (setHex(e.target.value), setBad(false))} aria-invalid={bad} />
        </label>
        <Button type="submit">적용</Button>
      </form>
      {bad && <p className={styles.bad}>#과 숫자 · 영어 여섯 자리로 써 주세요(예: #b5523b)</p>}
      <Button tone="text" onClick={() => pick(null)}>
        글자색 빼기
      </Button>
    </Dialog>
  );
}

/* ── 형광펜 ─────────────────────────────────────────────── */

export function HighlightDialog({ anchor, value, onClose, onPick }: { anchor: HTMLElement | null; value: string | null; onClose: () => void; onPick: (v: string | null) => void }) {
  const pick = (v: string | null) => {
    onPick(v);
    onClose();
  };
  return (
    <Dialog open={!!anchor} anchor={anchor} onClose={onClose} title="형광펜" testId="highlight-dialog">
      <div className={styles.swatches}>
        <button type="button" className={[styles.sw, styles.swNone].join(" ")} aria-label="형광펜 없음" aria-pressed={!value} onClick={() => pick(null)} />
        {HIGHLIGHTS.map((h) => (
          <button key={h.hex} type="button" className={styles.sw} style={{ background: h.hex }} aria-label={`${h.name} 형광펜`} aria-pressed={value === h.hex} onClick={() => pick(h.hex)} />
        ))}
      </div>
      <p className={styles.lab}>흰 칸은 형광펜 없음</p>
    </Dialog>
  );
}

/* ── 링크 ───────────────────────────────────────────────── */

export function LinkDialog({ open, anchor, editor, onClose }: { open: boolean; anchor: HTMLElement | null; editor: Editor; onClose: () => void }) {
  return open ? <LinkBody anchor={anchor} editor={editor} onClose={onClose} /> : null;
}

function LinkBody({ anchor, editor, onClose }: { anchor: HTMLElement | null; editor: Editor; onClose: () => void }) {
  const current = (editor.getAttributes("link").href as string | undefined) ?? "";
  const empty = editor.state.selection.empty && !editor.isActive("link");
  const [url, setUrl] = useState(current);
  const [text, setText] = useState("");
  const [bad, setBad] = useState(false);
  return (
    <Dialog open anchor={anchor} onClose={onClose} title="링크 넣기" keepOnOutside={url !== current} testId="link-dialog">
      <form
        className={styles.formCol}
        onSubmit={(e) => {
          e.preventDefault();
          const href = safeHref(url);
          if (!href) return setBad(true);
          const ch = editor.chain().focus();
          if (empty) ch.insertContent({ type: "text", text: text.trim() || href, marks: [{ type: "link", attrs: { href } }] }).run();
          else ch.extendMarkRange("link").setLink({ href }).run();
          onClose();
        }}
      >
        <label className={styles.field}>
          주소
          <input value={url} inputMode="url" placeholder="https://" onChange={(e) => (setUrl(e.target.value), setBad(false))} aria-invalid={bad} data-autofocus />
        </label>
        {empty && (
          <label className={styles.field}>
            보일 글 (비워도 돼요)
            <input value={text} onChange={(e) => setText(e.target.value)} />
          </label>
        )}
        {bad && <p className={styles.bad}>{LINK_BAD}</p>}
        <div className={styles.rowEnd}>
          {current && (
            <Button
              tone="text"
              onClick={() => {
                editor.chain().focus().extendMarkRange("link").unsetLink().run();
                onClose();
              }}
            >
              링크 빼기
            </Button>
          )}
          <Button onClick={onClose}>취소</Button>
          <Button tone="solid" type="submit">
            넣기
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/* ── 유튜브 ─────────────────────────────────────────────── */

export function YoutubeDialog({ open, anchor, onClose, onInsert }: { open: boolean; anchor: HTMLElement | null; onClose: () => void; onInsert: (id: string) => void }) {
  return open ? <YoutubeBody anchor={anchor} onClose={onClose} onInsert={onInsert} /> : null;
}

function YoutubeBody({ anchor, onClose, onInsert }: { anchor: HTMLElement | null; onClose: () => void; onInsert: (id: string) => void }) {
  const [url, setUrl] = useState("");
  const [bad, setBad] = useState(false);
  return (
    <Dialog open anchor={anchor} onClose={onClose} title="유튜브 넣기" keepOnOutside={url.length > 0} testId="youtube-dialog">
      <form
        className={styles.formCol}
        onSubmit={(e) => {
          e.preventDefault();
          const id = youtubeId(url);
          if (!id) return setBad(true);
          onInsert(id);
        }}
      >
        <label className={styles.field}>
          유튜브 링크
          <input value={url} inputMode="url" placeholder="https://www.youtube.com/watch?v=…" onChange={(e) => (setUrl(e.target.value), setBad(false))} aria-invalid={bad} data-autofocus />
        </label>
        <p className={styles.lab}>주소 대신 영상 번호만 저장해요. 글에 붙여 넣어도 돼요.</p>
        {bad && <p className={styles.bad}>{YOUTUBE_BAD}</p>}
        <div className={styles.rowEnd}>
          <Button onClick={onClose}>취소</Button>
          <Button tone="solid" type="submit">
            넣기
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
