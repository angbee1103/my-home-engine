"use client";

/**
 * 서식 글 편집기(D4 4-1 "글자 꾸미기 도구" · D5 7-1 · 시안 2-5 Write-v2 / 2-6 Write-v2-M / 6-5 Card-Write).
 *
 * - 저장하는 모양은 blocks예요(편집기 고유 모양을 저장하지 않음 — 23 문서 10장 D). 바뀔 때마다 onChange(blocks).
 * - PC와 모바일이 **같은 도구**예요(D4 4-1). 모바일은 시안 2-6처럼 아래 줄(사진 · 유튜브 · 텍스트 · 링크 · 더보기)에 모아요.
 * - 사진 넣기 = 여러 장 넣기 창(MultiPicker — 파일 / 앨범 · 원본 비율 그대로 · 2026-12-16). 사진 파일을 끌어다 놓거나 붙여 넣어도 올라가요.
 *   포스팅 본문(`video`)이면 "한 장씩 이어서 / 한 묶음으로 / 여백 없이 세로로"를 골라요(묶음은 글 보기에서 ‹ ›로 · 세로로 묶은 것은 웹툰처럼 이어져요).
 * - 넣은 사진은 모퉁이를 끌어 크기를 바꾸고, 잡아서 다른 사진 옆에 놓으면 나란히 놓여요(포스팅 본문만 · 2026-12-16 — PhotoNodes.tsx).
 * - 접은 글(포스팅 본문만) = [접은 글] — 고른 글이 있으면 그 글을 접고, 없으면 빈 칸을 넣어요.
 * - 영상 넣기(`video` — 포스팅 본문만 · 확정 2026-12-03) = mp4 · webm 파일 고르기 → 올리기(30MB · 1분) → 영상 줄.
 *   올리면 〈영상을 넣었어요 · 영상에는 찍은 곳 정보가 남을 수 있어요〉. 한 글에 RICH_MEDIA_MAX.files개까지.
 * - 유튜브 주소를 붙여 넣으면 저절로 영상 줄이 돼요(시안 2-5). 링크는 https 또는 이 홈 안의 주소만.
 * - 처음 값만 받아요. 내용을 통째로 바꾸려면(쓰던 글 [이어 쓰기]) 부모가 key를 바꿔 새로 그려요.
 * - 폰에서 쓰는 동안은 도구 줄이 자판 바로 위에 붙고, 도구를 눌러도 자판이 안 내려가요(useKeyboardBar · Toolbar).
 */

import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import Document from "@tiptap/extension-document";
import Paragraph from "@tiptap/extension-paragraph";
import Text from "@tiptap/extension-text";
import Bold from "@tiptap/extension-bold";
import Italic from "@tiptap/extension-italic";
import Underline from "@tiptap/extension-underline";
import Strike from "@tiptap/extension-strike";
import HardBreak from "@tiptap/extension-hard-break";
import HorizontalRule from "@tiptap/extension-horizontal-rule";
import { TextStyle } from "@tiptap/extension-text-style";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import Link from "@tiptap/extension-link";
import { Placeholder, UndoRedo } from "@tiptap/extensions";
import { useEffect, useMemo, useRef, useState } from "react";
import { TEXT_ALIGNS, type BaseFont } from "@/lib/config/keys";
import { DECO_RANGE, RICH_FOLD, RICH_GALLERY, RICH_MEDIA_MAX } from "@/lib/config/limits";
import type { Reach } from "@/lib/data/types";
import { safeHref, type Blocks, type RichMode } from "@/lib/richtext/blocks";
import { blocksToDoc, docToBlocks, type PmNode } from "@/lib/richtext/convert";
import { youtubeId } from "@/lib/media/youtube";
import { useToast } from "../toast/ToastProvider";
import { MultiPicker, type PickHow } from "../media/MultiPicker";
import { UploadList } from "../media/UploadList";
import { useUploader } from "../media/useUploader";
import { FoldBlock, GalleryBlock, ImageBlock, ParagraphStyle, RowBlock, SpanStyle, VideoBlock, YoutubeBlock } from "./extensions";
import { uploadVideo, VIDEO_ACCEPT } from "../media/video";
import { FOLD, GALLERY_EDIT, VIDEO } from "@/lib/text/media";
import type { ImageRef } from "@/lib/media/refs";
import { GalleryMore } from "./NodeViews";
import { Toolbar } from "./Toolbar";
import { useKeyboardBar } from "./useKeyboardBar";
import { useOnPage } from "./useOnPage";
import { LinkDialog, YoutubeDialog } from "./EditorDialogs";
import styles from "./editor.module.css";

export type RichEditorProps = {
  /** 처음 내용 */
  value: Blocks | null;
  onChange: (b: Blocks) => void;
  /** full = 포스팅 · 프로필 / bold = 굵게만(메모 낱장 · 투두 내용) */
  mode?: RichMode;
  /** 글 전체 글꼴(포스팅 · 프로필) — 주면 도구에 글꼴 칸이 생겨요. null = 본문 글꼴(테마) */
  font?: BaseFont | null;
  onFont?: (f: BaseFont | null) => void;
  /** 줄 간격 고르는 칸의 값들 · 처음 값(포스팅 1.9 · 프로필 1.85) */
  lineHeights?: readonly number[];
  baseLineHeight?: number;
  /** 글자 사이 칸(프로필 소개 글) */
  letterSpacing?: boolean;
  /** 이 글이 닿는 사람 — 그보다 좁게 열린 앨범 사진을 고르면 그림 넣기 창이 한 줄로 알려요 */
  reach?: Reach;
  /** 올린 영상 파일 · 사진 묶음 · 접은 글(포스팅 본문만 — 확정 2026-12-03 · 2026-12-16) */
  video?: boolean;
  /**
   * 글자를 칠 때 글 칸을 굴려 맞추는 여백(px). 기본은 위 120(홈 메뉴줄 + 도구 줄) · 아래 150(PC 도구 줄 · 폰 자판 위 도구 줄에 안 가리게).
   * 작은 칸 안에서 굴러가는 편집기(폰 메모 잇는 칸이 자판 위에 붙었을 때)는 작게 — 큰 여백이면 칠 때마다 칸이 위아래로 튀어요.
   */
  scrollPad?: number;
  /** 편집기가 생기거나 없어질 때 알려 줘요 — 칸 바깥에 도구를 따로 두는 곳(폰 메모 잇는 칸의 [B])이 써요 */
  onEditor?: (e: Editor | null) => void;
  /** 화면 읽기 도구가 읽는 이름 */
  label?: string;
  placeholder?: string;
  testId?: string;
};

/** 글자를 칠 때 위에 비워 두는 높이(px) — 홈 메뉴줄(44까지) + 도구 줄(49) + 틈 */
const EDGE_TOP = 120;

/** 글 안의 그 마디 수 — 접은 글 안까지 · 사진은 묶음 · 나란히 놓은 줄의 장수도 같이 세요 */
function countNodes(doc: PmNode, type: string): number {
  return (doc.content ?? []).reduce((sum, n) => {
    if (n.type === type) return sum + 1;
    if ((n.type === "galleryBlock" || n.type === "rowBlock") && type === "imageBlock") return sum + (Array.isArray(n.attrs?.imgs) ? n.attrs.imgs.length : 0);
    return n.type === "foldBlock" ? sum + countNodes(n, type) : sum;
  }, 0);
}

export function RichEditor({
  value,
  onChange,
  mode = "full",
  font = null,
  onFont,
  lineHeights = DECO_RANGE.posting.lineHeights,
  baseLineHeight = 1.9,
  letterSpacing = false,
  reach = "all",
  video = false,
  scrollPad,
  onEditor,
  label = "본문",
  placeholder = "",
  testId,
}: RichEditorProps) {
  const toast = useToast();
  const [picker, setPicker] = useState(false);
  const [pickMax, setPickMax] = useState<number>(RICH_MEDIA_MAX.images);
  /** 편집기 안 묶음의 [사진 더 넣기]로 연 때 — 그 묶음의 자리 */
  const [moreAt, setMoreAt] = useState<number | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [ytOpen, setYtOpen] = useState(false);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const onChangeRef = useRef(onChange);
  const onEditorRef = useRef(onEditor);
  useEffect(() => {
    onEditorRef.current = onEditor;
  }, [onEditor]);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);
  const full = mode === "full";
  const withVideo = full && video;
  const opts = useMemo(() => ({ video: withVideo }), [withVideo]);
  const videoInput = useRef<HTMLInputElement>(null);
  const [videoBusy, setVideoBusy] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const kb = useKeyboardBar(rootRef);
  useOnPage(rootRef);

  const extensions = useMemo(
    () => [
      Document,
      Paragraph,
      Text,
      Bold,
      HardBreak,
      UndoRedo,
      Placeholder.configure({ placeholder }),
      ...(full
        ? [
            Italic,
            Underline,
            Strike,
            HorizontalRule,
            TextStyle,
            SpanStyle,
            Highlight.configure({ multicolor: true }),
            TextAlign.configure({ types: ["paragraph"], alignments: [...TEXT_ALIGNS], defaultAlignment: "left" }),
            ParagraphStyle,
            Link.configure({
              openOnClick: false,
              autolink: true,
              linkOnPaste: true,
              protocols: [],
              defaultProtocol: "https",
              isAllowedUri: (url) => safeHref(url) !== null,
              shouldAutoLink: (url) => url.startsWith("https://"),
              HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" },
            }),
            ImageBlock,
            YoutubeBlock,
            ...(withVideo ? [VideoBlock, RowBlock, GalleryBlock, FoldBlock] : []),
          ]
        : []),
    ],
    [full, withVideo, placeholder],
  );

  const editorRef = useRef<Editor | null>(null);
  const insertImageRef = (img: unknown) => {
    const e = editorRef.current;
    if (!e) return;
    if (countNodes(e.getJSON() as PmNode, "imageBlock") >= RICH_MEDIA_MAX.images) {
      toast.show(`사진은 한 글에 ${RICH_MEDIA_MAX.images}장까지 넣을 수 있어요`);
      return;
    }
    e.chain().focus().insertImageBlock(img).run();
  };

  const imagesFull = () => toast.show(`사진은 한 글에 ${RICH_MEDIA_MAX.images}장까지 넣을 수 있어요`);
  const imageRoom = () => RICH_MEDIA_MAX.images - (editorRef.current ? countNodes(editorRef.current.getJSON() as PmNode, "imageBlock") : 0);

  /** [사진] — 남은 장수만큼 고르는 창 */
  function openPicker() {
    const room = imageRoom();
    if (room <= 0) return imagesFull();
    setMoreAt(null);
    setPickMax(room);
    setPicker(true);
  }
  function openMore(pos: number, have: number) {
    // 여백 없이 세로로 묶은 것은 한 글의 사진 수까지(만화 한 편이 중간에 끊기지 않게)
    const max = editorRef.current?.state.doc.nodeAt(pos)?.attrs.look === "strip" ? RICH_MEDIA_MAX.images : RICH_GALLERY.max;
    if (have >= max) return toast.show(GALLERY_EDIT.full(max));
    const room = Math.min(imageRoom(), max - have);
    if (room <= 0) return imagesFull();
    setMoreAt(pos);
    setPickMax(room);
    setPicker(true);
  }
  function insertPicked(imgs: ImageRef[], how: PickHow) {
    const e = editorRef.current;
    if (!e || imgs.length === 0) return;
    if (moreAt !== null) {
      const node = e.state.doc.nodeAt(moreAt);
      if (node?.type.name !== "galleryBlock") return;
      const next = [...(node.attrs.imgs as unknown[]), ...imgs];
      e.view.dispatch(e.state.tr.setNodeMarkup(moreAt, undefined, { ...node.attrs, imgs: next }));
      return;
    }
    if (how === "strip" && withVideo) e.chain().focus().insertGalleryBlock(imgs, true).run();
    else if (how === "group" && withVideo && imgs.length > 1) {
      // 한 묶음에 드는 수를 넘으면 묶음을 나눠요(고른 사진을 버리지 않게)
      for (let i = 0; i < imgs.length; i += RICH_GALLERY.max) {
        const part = imgs.slice(i, i + RICH_GALLERY.max);
        if (part.length > 1) e.chain().focus().insertGalleryBlock(part).run();
        else e.chain().focus().insertImageBlocks(part).run();
      }
    } else e.chain().focus().insertImageBlocks(imgs).run();
  }
  function addFold() {
    const e = editorRef.current;
    if (!e) return;
    if (countNodes(e.getJSON() as PmNode, "foldBlock") >= RICH_FOLD.count) return toast.show(FOLD.full(RICH_FOLD.count));
    if (!e.chain().focus().insertFold().run()) toast.show(FOLD.nested);
  }

  async function addVideo(file: File | undefined) {
    const e = editorRef.current;
    if (!file || !e || videoBusy) return;
    if (countNodes(e.getJSON() as PmNode, "videoBlock") >= RICH_MEDIA_MAX.files) {
      toast.show(VIDEO.full(RICH_MEDIA_MAX.files));
      return;
    }
    setVideoBusy(true);
    toast.show(VIDEO.busy);
    try {
      const r = await uploadVideo(file);
      if ("err" in r) toast.show(r.err);
      else if ("file" in r.ref) {
        editorRef.current?.chain().focus().insertVideoBlock(r.ref.file).run();
        toast.show(VIDEO.added);
      }
    } catch {
      toast.show(VIDEO.fail);
    } finally {
      setVideoBusy(false);
      if (videoInput.current) videoInput.current.value = "";
    }
  }

  const up = useUploader((item) => {
    if (item.result) insertImageRef(item.result.ref);
  });

  const editor = useEditor({
    extensions,
    content: blocksToDoc(value, mode, opts),
    immediatelyRender: false,
    editorProps: {
      // 글자를 칠 때 글 칸을 굴려 맞추는 여백 — 위(PC 메뉴줄과 그 아래 도구 줄) · 아래(폰 자판 위 도구 줄)에 가리지 않게
      scrollMargin: { top: scrollPad ?? EDGE_TOP, bottom: scrollPad ?? 150, left: 0, right: 0 },
      scrollThreshold: { top: scrollPad ?? EDGE_TOP, bottom: scrollPad ?? 150, left: 0, right: 0 },
      attributes: { "aria-label": label, "aria-multiline": "true", role: "textbox", class: styles.prose ?? "", "data-testid": testId ?? "rich-editor" },
      handlePaste: (_view, event) => {
        if (!full) return false;
        const files = Array.from(event.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
        if (files.length) {
          up.add(files);
          return true;
        }
        const text = event.clipboardData?.getData("text/plain")?.trim() ?? "";
        const id = !text.includes(" ") ? youtubeId(text) : null;
        if (id) {
          if (countNodes(editorRef.current?.getJSON() as PmNode, "youtubeBlock") >= RICH_MEDIA_MAX.videos) {
            toast.show(`유튜브는 한 글에 ${RICH_MEDIA_MAX.videos}개까지 넣을 수 있어요`);
            return true;
          }
          editorRef.current?.chain().focus().insertYoutubeBlock(id).run();
          return true;
        }
        return false;
      },
      handleDrop: (_view, event, _slice, moved) => {
        if (!full || moved) return false;
        const files = Array.from(event.dataTransfer?.files ?? []).filter((f) => f.type.startsWith("image/") || f.type === "");
        if (!files.length) return false;
        event.preventDefault();
        up.add(files);
        return true;
      },
    },
    onUpdate: ({ editor: e }) => onChangeRef.current(docToBlocks(e.getJSON() as PmNode, mode, opts)),
  });
  useEffect(() => {
    editorRef.current = editor;
    onEditorRef.current?.(editor ?? null);
    return () => onEditorRef.current?.(null);
  }, [editor]);

  return (
    <div
      ref={rootRef}
      className={styles.editor}
      data-font={font ?? "body"}
      data-mode={mode}
      data-kbd={kb.active ? "1" : undefined}
      style={{ ["--rich-lh" as string]: String(baseLineHeight) }}
      onFocus={kb.onFocus}
      onBlur={kb.onBlur}
    >
      {editor && (
        <Toolbar
          editor={editor}
          mode={mode}
          font={font}
          onFont={onFont}
          lineHeights={lineHeights}
          baseLineHeight={baseLineHeight}
          letterSpacing={letterSpacing}
          onImage={openPicker}
          onFold={withVideo ? addFold : undefined}
          onYoutube={(el) => {
            setAnchor(el);
            setYtOpen(true);
          }}
          onLink={(el) => {
            setAnchor(el);
            setLinkOpen(true);
          }}
          onVideo={withVideo ? () => videoInput.current?.click() : undefined}
        />
      )}
      {withVideo && <input ref={videoInput} type="file" hidden accept={VIDEO_ACCEPT} onChange={(e) => void addVideo(e.target.files?.[0])} data-testid="editor-video-input" />}
      <GalleryMore.Provider value={openMore}>
        <EditorContent editor={editor} className={styles.content} />
      </GalleryMore.Provider>
      {full && <UploadList items={up.items} testId="editor-upload" />}

      {full && (
        <MultiPicker
          open={picker}
          onClose={() => setPicker(false)}
          title={moreAt === null ? "사진 넣기" : GALLERY_EDIT.more}
          max={pickMax}
          reach={reach}
          group={withVideo && moreAt === null}
          onPick={(imgs, how) => {
            setPicker(false);
            insertPicked(imgs, how);
          }}
        />
      )}
      {full && editor && (
        <>
          <LinkDialog open={linkOpen} anchor={anchor} editor={editor} onClose={() => setLinkOpen(false)} />
          <YoutubeDialog
            open={ytOpen}
            anchor={anchor}
            onClose={() => setYtOpen(false)}
            onInsert={(id) => {
              setYtOpen(false);
              if (countNodes(editor.getJSON() as PmNode, "youtubeBlock") >= RICH_MEDIA_MAX.videos) {
                toast.show(`유튜브는 한 글에 ${RICH_MEDIA_MAX.videos}개까지 넣을 수 있어요`);
                return;
              }
              editor.chain().focus().insertYoutubeBlock(id).run();
            }}
          />
        </>
      )}
    </div>
  );
}
