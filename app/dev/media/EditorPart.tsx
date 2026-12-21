"use client";

import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { SAVE_FAILED } from "@/lib/text/login";
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { DraftBanner } from "@/components/common/DraftBanner";
import { RichEditor } from "@/components/common/editor/RichEditor";
import { RichView } from "@/components/common/editor/RichView";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useDraft } from "@/components/common/useDraft";
import { VisibilityField, defaultVis } from "@/components/common/VisibilityField";
import type { BaseFont, Visibility } from "@/lib/config/keys";
import { get_post, list_boards, post_create, type BoardItem, type PostDetail } from "@/lib/data";
import { boardTargetOf } from "@/lib/data/targets";
import { useCan, useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { reachOf } from "@/lib/media/reach";
import { EMPTY_BLOCKS, normalizeBlocks, type Blocks } from "@/lib/richtext/blocks";
import { isOk } from "@/lib/auth/can";
import { stampText } from "@/lib/text/date";
import { VIS_FIELD } from "@/lib/text/list";
import styles from "./media.module.css";

const FIELD_NAME: Record<string, string> = { title: "제목", body: "본문", tags: "태그", vis: "공개 범위", password: "글 비밀번호", image: "사진(남이 올린 사진 · 볼 수 없는 사진은 넣을 수 없어요)" };

export function EditorPart() {
  const ask = useCan();
  const boards = useDoor<BoardItem[]>("list_boards", [], list_boards);
  const writable = (boards.data?.ok ? boards.data.data : []).filter((b) => b.t === "board" && b.kind === "posting" && isOk(ask("post.create", boardTargetOf(b))));
  const [boardId, setBoardId] = useState<string | null>(null);
  const board = writable.find((b) => b.id === boardId) ?? writable[0] ?? null;

  if (boards.isPending) return <p className={styles.note}>불러오는 중…</p>;
  if (!board)
    return (
      <section className={styles.box}>
        <h2 className={styles.h2}>서식 글</h2>
        <p className={styles.note} data-testid="editor-none">
          지금 보는 사람은 글을 쓸 수 있는 포스팅 게시판이 없어요. 왼쪽 아래 막대에서 멤버 · 공동 작성자 · 주인으로 바꿔 보세요.
        </p>
      </section>
    );
  return <Writer key={board.id} board={board} boards={writable} onBoard={setBoardId} />;
}

function Writer({ board, boards, onBoard }: { board: BoardItem; boards: BoardItem[]; onBoard: (id: string) => void }) {
  const toast = useToast();
  const guard = useSaveGuard();
  const refresh = useRefreshDoors();
  const draft = useDraft(board.id, null);
  const [title, setTitle] = useState("");
  const [vis, setVis] = useState<Visibility>(defaultVis("posting", board.view));
  const [pw, setPw] = useState("");
  const [pwError, setPwError] = useState<string | undefined>();
  const [blocks, setBlocks] = useState<Blocks>(EMPTY_BLOCKS);
  const [font, setFont] = useState<BaseFont | null>(null);
  const [editorKey, setEditorKey] = useState(0);
  const [preview, setPreview] = useState(false);
  const [problem, setProblem] = useState("");
  const [postedId, setPostedId] = useState<string | null>(null);
  const posted = useDoor<PostDetail>("get_post", [postedId], () => get_post(postedId ?? ""), !!postedId);

  async function saveDraft() {
    const ok = await draft.save({ title, vis, tags: [], body: "", blocks });
    toast.show(ok ? "임시저장했어요" : SAVE_FAILED);
  }

  async function submit() {
    setProblem("");
    setPwError(undefined);
    const res = await guard(() => post_create(board.id, { title, vis, tags: [], blocks, password: pw }));
    if (!res) return; // 서버에 못 닿음 — 알림은 guard가 · 쓰던 내용은 그대로
    if (res.ok) {
      toast.show("글을 올렸어요");
      setPostedId(res.data.id);
      setTitle("");
      setBlocks(EMPTY_BLOCKS);
      setEditorKey((k) => k + 1);
      refresh();
      return;
    }
    if (res.error === "invalid") {
      if (res.fields?.includes("password")) setPwError(VIS_FIELD.pwShort);
      setProblem(`고칠 곳: ${(res.fields ?? []).map((x) => FIELD_NAME[x] ?? x).join(", ")}`);
    } else setProblem("올리지 못했어요 · 권한이 없거나 게시판을 찾을 수 없어요");
  }

  const p = posted.data?.ok ? posted.data.data : null;
  const postedBody = p ? normalizeBlocks((p.data as { body?: unknown }).body) : null;

  return (
    <div className={styles.stackWrap}>
      {draft.pending && (
        <DraftBanner
          mode="new"
          savedAt={draft.pending.saved_at}
          onResume={() => {
            const d = draft.resume();
            if (!d) return;
            setTitle(d.title);
            if (d.vis) setVis(d.vis);
            setBlocks(d.blocks ?? EMPTY_BLOCKS);
            setEditorKey((k) => k + 1); // 편집기를 쓰던 내용으로 새로 그려요
          }}
          onDiscard={() => void draft.discard()}
        />
      )}
      <section className={styles.box} aria-label="글 쓰기" data-testid="media-writer">
        <div className={styles.row}>
          <label className={styles.label}>
            게시판
            <select className={styles.select} value={board.id} onChange={(e) => onBoard(e.target.value)}>
              {boards.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} · 포스팅형
                </option>
              ))}
            </select>
          </label>
          <span className={styles.push} />
          <Button tone="text" onClick={() => void saveDraft()}>
            임시저장
          </Button>
          <Button tone="text" aria-pressed={preview} onClick={() => setPreview((x) => !x)}>
            {preview ? "편집으로 돌아가기" : "미리보기"}
          </Button>
        </div>
        <label className={styles.titleWrap}>
          <span className="sr-only">제목</span>
          <input className={styles.title} placeholder="제목" value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <div hidden={preview}>
          <RichEditor
            key={editorKey}
            value={blocks}
            onChange={setBlocks}
            font={font}
            onFont={setFont}
            reach={reachOf(board.view, vis)}
            placeholder="본문을 써요 · 사진은 끌어다 놓거나 사진 버튼으로, 유튜브 주소는 붙여 넣으면 영상이 돼요"
          />
        </div>
        {preview && (
          <div className={styles.posted} data-testid="media-preview">
            <RichView value={blocks} font={font} />
          </div>
        )}
        <VisibilityField
          kind="posting"
          board={boardTargetOf(board)}
          value={vis}
          onChange={setVis}
          password={pw}
          onPassword={(x) => {
            setPw(x);
            setPwError(undefined);
          }}
          mode="new"
          look="radio"
          pwError={pwError}
        />
        {problem && (
          <p className={styles.warn} role="alert">
            {problem}
          </p>
        )}
        <p className={styles.note} aria-live="polite" data-testid="draft-saved">
          {draft.savedAt ? `${stampText(draft.savedAt)}에 임시저장됨` : ""}
        </p>
        <div className={styles.row}>
          <span className={styles.push} />
          <Button tone="solid" onClick={() => void submit()}>
            올리기
          </Button>
        </div>
        <details>
          <summary className={styles.note}>저장되는 모양 보기 (확인용)</summary>
          <pre className={styles.json} data-testid="blocks-json">
            {JSON.stringify(blocks, null, 1)}
          </pre>
        </details>
      </section>

      {postedId && (
        <section className={styles.box} aria-labelledby="posted-h" data-testid="media-posted">
          <h2 id="posted-h" className={styles.h2}>
            방금 올린 글 · {p?.title ?? "…"}
          </h2>
          <p className={styles.note}>보는 사람을 바꾸면 그 사람이 받는 모습으로 바뀌어요(못 읽는 글이면 아무것도 안 와요).</p>
          {p ? <RichView value={postedBody} /> : <p className={styles.note}>{posted.isPending ? "불러오는 중…" : "이 글을 볼 수 없어요"}</p>}
        </section>
      )}
    </div>
  );
}
