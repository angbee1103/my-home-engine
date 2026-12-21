"use client";

/**
 * 글자 꾸미기 도구(시안 2-5 PC 줄 · 2-6 모바일 아래 줄). 도구는 PC와 모바일이 같고 놓이는 자리만 달라요.
 * - PC: 글꼴 · 크기(− 칸 +, 자주 쓰는 크기) · B I U S · 글자색 · 형광펜 · 정렬 · 줄 간격(· 글자 사이) · 가로선 · 사진 · 유튜브 · (영상 — 포스팅만) · 링크
 * - 모바일: 아래 줄 [사진] [유튜브] [텍스트] [링크] [더보기] — [텍스트]는 크기 · B I U S · 정렬 · 글자색 · 형광펜,
 *   [접은 글](포스팅 본문만 · 2026-12-16)은 PC 사진 옆 · 폰은 [더보기] 안.
 *   [더보기]는 가로선 · 줄 간격 · 글꼴(시안 2-6 그대로) · 포스팅 본문은 [영상]도 [더보기] 안에(아래 줄이 넘치지 않게 — 시안에 없어 더함)
 * 누른 상태는 aria-pressed로 알려요(색만으로 뜻을 전하지 않음).
 *
 * 폰에서 쓰는 동안(23 문서 10장 P · F7 고칠 것):
 * - 도구 줄의 버튼을 눌러도 글 칸의 초점을 뺏지 않아요(누르는 순간의 기본 동작을 막음) → 자판이 안 내려가요.
 * - 글자색 · 형광펜은 작은 창 대신 도구 줄 안의 색 줄로 펼쳐요(창으로 가면 초점이 옮겨져 자판이 내려가서).
 *   글자색의 "직접 입력"만 작은 창으로 열어요(색 코드를 쳐야 해서).
 * - 고르는 칸(글꼴 · 줄 간격)과 크기 칸은 기기의 고르는 창 · 숫자 자판을 쓰니 그때는 자판이 바뀌어요.
 */

import { useEditorState, type Editor } from "@tiptap/react";
import { useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { FOLD, VIDEO } from "@/lib/text/media";
import { BASE_FONTS, TEXT_ALIGNS, TEXT_THEME_COLORS, type BaseFont, type TextAlign } from "@/lib/config/keys";
import { RICH_SIZE } from "@/lib/config/limits";
import { FREE_COLORS, HIGHLIGHTS } from "@/lib/config/swatches";
import { useNarrow } from "@/lib/shell/useNarrow";
import { LETTER_SPACINGS, type RichMode } from "@/lib/richtext/blocks";
import { colorFromAttr } from "@/lib/richtext/convert";
import { FONT_LABEL, THEME_COLOR_LABEL } from "@/lib/text/editor";
import { ColorDialog, HighlightDialog } from "./EditorDialogs";
import styles from "./editor.module.css";

type Props = {
  editor: Editor;
  mode: RichMode;
  font: BaseFont | null;
  onFont?: (f: BaseFont | null) => void;
  lineHeights: readonly number[];
  baseLineHeight: number;
  letterSpacing: boolean;
  onImage: () => void;
  onYoutube: (el: HTMLElement) => void;
  onLink: (el: HTMLElement) => void;
  /** 올린 영상 파일 넣기(포스팅 본문만 — 주면 [영상] 단추가 생겨요) */
  onVideo?: () => void;
  /** 접은 글 넣기(포스팅 본문만) */
  onFold?: () => void;
};

const ALIGN_LABEL: Record<TextAlign, string> = { left: "왼쪽 정렬", center: "가운데 정렬", right: "오른쪽 정렬", justify: "양쪽 정렬(마지막 줄 왼쪽)" };
const ALIGN_ICON = { left: "alignLeft", center: "alignCenter", right: "alignRight", justify: "alignJustify" } as const;
const clampSize = (n: number) => Math.min(RICH_SIZE.max, Math.max(RICH_SIZE.min, Math.round(n)));

export function Toolbar({ editor, mode, font, onFont, lineHeights, baseLineHeight, letterSpacing, onImage, onYoutube, onLink, onVideo, onFold }: Props) {
  const [sub, setSub] = useState<"text" | "more" | "color" | "hl" | null>(null);
  const narrow = useNarrow();
  const [colorAt, setColorAt] = useState<HTMLElement | null>(null);
  const [hlAt, setHlAt] = useState<HTMLElement | null>(null);
  const full = mode === "full";

  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const ts = e.getAttributes("textStyle");
      const para = e.getAttributes("paragraph");
      return {
        bold: e.isActive("bold"),
        italic: e.isActive("italic"),
        underline: e.isActive("underline"),
        strike: e.isActive("strike"),
        link: e.isActive("link"),
        size: typeof ts.size === "number" ? ts.size : RICH_SIZE.default,
        color: typeof ts.color === "string" ? ts.color : null,
        hl: e.getAttributes("highlight").color ?? null,
        align: (["center", "right", "justify"].find((a) => e.isActive({ textAlign: a })) ?? "left") as TextAlign,
        lh: typeof para.lineHeight === "number" ? para.lineHeight : baseLineHeight,
        ls: typeof para.letterSpacing === "number" ? para.letterSpacing : 0,
        undo: e.can().undo(),
        redo: e.can().redo(),
      };
    },
  });

  const chain = () => editor.chain().focus();
  const setSize = (n: number) => {
    const v = clampSize(n);
    chain().setTextSize(v === RICH_SIZE.default ? null : v).run();
  };
  const nextAlign = () => {
    const i = TEXT_ALIGNS.indexOf(s.align);
    const a = TEXT_ALIGNS[(i + 1) % TEXT_ALIGNS.length]!;
    chain().setTextAlign(a).run();
  };
  const c = colorFromAttr(s.color);
  const colorBar = c ? (typeof c === "string" ? c : `var(--c-${c.theme})`) : "var(--c-tx)";

  const mark = (name: "bold" | "italic" | "underline" | "strike", label: string, text: string) => (
    <button
      type="button"
      className={styles.tb}
      data-mark={name}
      aria-label={label}
      aria-pressed={s[name]}
      onClick={() => {
        const ch = chain();
        if (name === "bold") ch.toggleBold().run();
        else if (name === "italic") ch.toggleItalic().run();
        else if (name === "underline") ch.toggleUnderline().run();
        else ch.toggleStrike().run();
      }}
    >
      {text}
    </button>
  );

  /** 글꼴 칸 — PC는 도구 줄 맨 앞, 모바일은 [더보기] 안(시안 2-5 · 2-6). 같은 칸을 두 자리에 두고 한쪽만 보여요 */
  const fontSelect = (where: "pc" | "m") =>
    onFont && (
      <label className={[styles.selWrap, where === "pc" ? styles.pcOnly : styles.mobileOnly].join(" ")}>
        <span className="sr-only">글꼴</span>
        <select className={styles.sel} value={font ?? ""} onChange={(e) => onFont((e.target.value || null) as BaseFont | null)}>
          <option value="">본문 글꼴</option>
          {BASE_FONTS.map((f) => (
            <option key={f} value={f}>
              {FONT_LABEL[f]}
            </option>
          ))}
        </select>
      </label>
    );

  /** 정렬 — PC는 줄 간격 옆, 모바일은 [텍스트] 줄의 굵게 · 기울임 · 밑줄 · 취소선 다음(시안 2-5 · 2-6) */
  const alignBtn = (where: "pc" | "m") => (
    <button type="button" className={[styles.tb, where === "pc" ? styles.pcOnly : styles.mobileOnly].join(" ")} aria-label={`${ALIGN_LABEL[s.align]} · 누르면 바뀜`} onClick={nextAlign}>
      <Icon name={ALIGN_ICON[s.align]} size={18} />
    </button>
  );

  const sizeGroup = (
    <span className={styles.group} role="group" aria-label="글자 크기">
      <button type="button" className={styles.tb} aria-label="글자 작게" onClick={() => setSize(s.size - 1)}>
        <Icon name="minus" size={16} />
      </button>
      <label className={styles.sizeWrap}>
        <span className="sr-only">글자 크기</span>
        <input
          type="number"
          inputMode="numeric"
          min={RICH_SIZE.min}
          max={RICH_SIZE.max}
          className={styles.sizeInput}
          value={s.size}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (Number.isFinite(n) && n >= RICH_SIZE.min) setSize(n);
          }}
        />
      </label>
      <button type="button" className={styles.tb} aria-label="글자 크게" onClick={() => setSize(s.size + 1)}>
        <Icon name="plus" size={16} />
      </button>
      <label className={[styles.selWrap, styles.pcOnly].join(" ")}>
        <span className="sr-only">자주 쓰는 크기</span>
        <select className={[styles.sel, styles.presetSel].join(" ")} value={RICH_SIZE.presets.includes(s.size as never) ? s.size : ""} onChange={(e) => e.target.value && setSize(Number(e.target.value))}>
          <option value="" disabled>
            {s.size}
          </option>
          {RICH_SIZE.presets.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </label>
    </span>
  );

  const styleGroup = (
    <span className={styles.group}>
      {mark("bold", "굵게", "B")}
      {full && mark("italic", "기울임", "I")}
      {full && mark("underline", "밑줄", "U")}
      {full && mark("strike", "취소선", "S")}
    </span>
  );

  const colorGroup = full && (
    <span className={styles.group}>
      {alignBtn("m")}
      <button
        type="button"
        className={[styles.tb, styles.colorTb].join(" ")}
        aria-label="글자색"
        aria-expanded={narrow ? sub === "color" : !!colorAt}
        onClick={(e) => (narrow ? setSub((x) => (x === "color" ? "text" : "color")) : setColorAt(e.currentTarget))}
      >
        <b>가</b>
        <i style={{ background: colorBar }} />
      </button>
      <button
        type="button"
        className={[styles.tb, styles.colorTb].join(" ")}
        aria-label="형광펜"
        aria-expanded={narrow ? sub === "hl" : !!hlAt}
        onClick={(e) => (narrow ? setSub((x) => (x === "hl" ? "text" : "hl")) : setHlAt(e.currentTarget))}
      >
        <span>가</span>
        <i style={{ background: s.hl ?? "transparent" }} data-none={s.hl ? "0" : "1"} />
      </button>
    </span>
  );

  /** PC: 정렬 · 줄 간격 · 가로선(시안 2-5) / 모바일 [더보기]: 가로선 · 줄간격 · 글꼴(시안 2-6 — 가로선이 앞으로 오는 것은 CSS 차례) */
  const paraGroup = full && (
    <span className={[styles.group, styles.paraGroup].join(" ")}>
      {alignBtn("pc")}
      <label className={styles.selWrap}>
        <span className="sr-only">줄간격</span>
        <select className={styles.sel} value={String(s.lh)} onChange={(e) => chain().setLineHeight(Number(e.target.value) === baseLineHeight ? null : Number(e.target.value)).run()}>
          {[...new Set([...lineHeights, baseLineHeight])].sort((a, b) => a - b).map((v) => (
            <option key={v} value={v}>
              {`줄 간격 ${v}`}
            </option>
          ))}
        </select>
      </label>
      {letterSpacing && (
        <label className={styles.selWrap}>
          <span className="sr-only">글자 사이</span>
          <select className={styles.sel} value={String(s.ls)} onChange={(e) => chain().setLetterSpacing(Number(e.target.value) || null).run()}>
            {LETTER_SPACINGS.map((v) => (
              <option key={v} value={v}>
                {`글자 사이 ${v}`}
              </option>
            ))}
          </select>
        </label>
      )}
      <button type="button" className={[styles.tb, styles.hrBtn].join(" ")} aria-label="가로선 넣기" onClick={() => chain().setHorizontalRule().run()}>
        <Icon name="rule" size={18} />
        <span className={styles.barLabel}>가로선</span>
      </button>
      {onFold && (
        <button type="button" className={[styles.tb, styles.hrBtn, styles.mobileOnly].join(" ")} aria-label={FOLD.toolHint} onClick={onFold}>
          <Icon name="fold" size={18} />
          <span className={styles.barLabel}>{FOLD.tool}</span>
        </button>
      )}
      {onVideo && (
        <button type="button" className={[styles.tb, styles.hrBtn, styles.mobileOnly].join(" ")} aria-label={VIDEO.toolHint} onClick={onVideo}>
          <Icon name="film" size={18} />
          <span className={styles.barLabel}>{VIDEO.tool}</span>
        </button>
      )}
      {fontSelect("m")}
    </span>
  );

  const insertGroup = full && (
    <span className={[styles.group, styles.insertGroup].join(" ")}>
      <button type="button" className={styles.tb} aria-label="사진 넣기" onClick={onImage}>
        <Icon name="image" size={18} />
        <span className={styles.barLabel}>사진</span>
      </button>
      <button type="button" className={styles.tb} aria-label="유튜브 넣기" onClick={(e) => onYoutube(e.currentTarget)}>
        <Icon name="video" size={18} />
        <span className={styles.barLabel}>유튜브</span>
      </button>
      {onVideo && (
        <button type="button" className={[styles.tb, styles.pcOnly].join(" ")} aria-label={VIDEO.toolHint} onClick={onVideo}>
          <Icon name="film" size={18} />
          <span className={styles.barLabel}>{VIDEO.tool}</span>
        </button>
      )}
      {onFold && (
        <button type="button" className={[styles.tb, styles.pcOnly].join(" ")} aria-label={FOLD.toolHint} title={FOLD.tool} onClick={onFold}>
          <Icon name="fold" size={18} />
          <span className={styles.barLabel}>{FOLD.tool}</span>
        </button>
      )}
      <button type="button" className={[styles.tb, styles.mobileOnly].join(" ")} aria-pressed={sub === "text" || sub === "color" || sub === "hl"} onClick={() => setSub((x) => (x === "text" || x === "color" || x === "hl" ? null : "text"))}>
        <b className={styles.aa}>Aa</b>
        <span className={styles.barLabel}>텍스트</span>
      </button>
      <button type="button" className={styles.tb} aria-label="링크 넣기" aria-pressed={s.link} onClick={(e) => onLink(e.currentTarget)}>
        <Icon name="link" size={18} />
        <span className={styles.barLabel}>링크</span>
      </button>
      <button type="button" className={[styles.tb, styles.mobileOnly].join(" ")} aria-pressed={sub === "more"} onClick={() => setSub((x) => (x === "more" ? null : "more"))}>
        <Icon name="more" size={18} />
        <span className={styles.barLabel}>더보기</span>
      </button>
    </span>
  );

  /** 폰: 글자색 · 형광펜 색 줄(도구 줄 안 — 누르면 바로 칠하고 [텍스트] 줄로 돌아가요) */
  const pickColor = (v: string | null) => {
    chain().setTextColor(v).run();
    setSub("text");
  };
  const pickHl = (v: string | null) => {
    if (v) chain().setHighlight({ color: v }).run();
    else chain().unsetHighlight().run();
    setSub("text");
  };
  const paletteRow = full && narrow && (sub === "color" || sub === "hl") && (
    <span className={[styles.slot, styles.slotPalette].join(" ")} role="group" aria-label={sub === "color" ? "글자색 고르기" : "형광펜 고르기"} data-testid={sub === "color" ? "color-row" : "highlight-row"}>
      {sub === "color" ? (
        <>
          <button type="button" className={[styles.sw, styles.swNone].join(" ")} aria-label="글자색 빼기" aria-pressed={!s.color} onClick={() => pickColor(null)} />
          {TEXT_THEME_COLORS.map((k) => (
            <button key={k} type="button" className={styles.sw} style={{ background: `var(--c-${k})` }} aria-label={THEME_COLOR_LABEL[k]} aria-pressed={s.color === `theme:${k}`} onClick={() => pickColor(`theme:${k}`)} />
          ))}
          {FREE_COLORS.map((c) => (
            <button key={c} type="button" className={styles.sw} style={{ background: c }} aria-label={c} aria-pressed={s.color === c} onClick={() => pickColor(c)} />
          ))}
          <button type="button" className={[styles.tb, styles.hexTb].join(" ")} onClick={(e) => setColorAt(e.currentTarget)}>
            직접 입력
          </button>
        </>
      ) : (
        <>
          <button type="button" className={[styles.sw, styles.swNone].join(" ")} aria-label="형광펜 없음" aria-pressed={!s.hl} onClick={() => pickHl(null)} />
          {HIGHLIGHTS.map((h) => (
            <button key={h.hex} type="button" className={styles.sw} style={{ background: h.hex }} aria-label={`${h.name} 형광펜`} aria-pressed={s.hl === h.hex} onClick={() => pickHl(h.hex)} />
          ))}
        </>
      )}
    </span>
  );

  const historyGroup = (
    <span className={[styles.group, styles.pcOnly].join(" ")}>
      <button type="button" className={styles.tb} aria-label="되돌리기 (Ctrl+Z)" disabled={!s.undo} onClick={() => chain().undo().run()}>
        <Icon name="undo" size={18} />
      </button>
    </span>
  );

  return (
    <div
      className={styles.toolbarWrap}
      data-sub={sub ?? ""}
      data-mode={mode}
      data-kbd-bar=""
      // 버튼을 누르는 순간 초점이 버튼으로 옮겨 가지 않게 — 글 칸이 초점을 그대로 갖고 있어 폰 자판이 안 내려가요.
      // 고르는 칸 · 크기 칸(select · input)은 막지 않아요(그 칸을 써야 해서).
      onPointerDown={keepFocus}
      onMouseDown={keepFocus}
    >
      <div role="toolbar" aria-label="글자 꾸미기" className={styles.toolbar}>
        {full && onFont && <span className={[styles.slot, styles.slotFont].join(" ")}>{fontSelect("pc")}</span>}
        <span className={[styles.slot, styles.slotText].join(" ")}>
          {full && sizeGroup}
          {styleGroup}
          {colorGroup}
        </span>
        <span className={[styles.slot, styles.slotMore].join(" ")}>{paraGroup}</span>
        {paletteRow}
        <span className={[styles.slot, styles.slotBar].join(" ")}>{insertGroup}</span>
        {historyGroup}
      </div>
      {full && (
        <>
          <ColorDialog anchor={colorAt} value={s.color} onClose={() => setColorAt(null)} onPick={(v) => chain().setTextColor(v).run()} />
          <HighlightDialog anchor={hlAt} value={s.hl} onClose={() => setHlAt(null)} onPick={(v) => (v ? chain().setHighlight({ color: v }).run() : chain().unsetHighlight().run())} />
        </>
      )}
    </div>
  );
}

function keepFocus(e: { target: EventTarget; preventDefault: () => void }) {
  const t = e.target as HTMLElement;
  if (t.closest("select, input, textarea, label")) return;
  if (t.closest("button")) e.preventDefault();
}
