"use client";

/**
 * 포스팅 글쓰기(시안 2-5 PC · 2-6 모바일 · D4 4-1) — 새로 쓰기 `/b/<게시판>/write` · 고치기 `/b/<게시판>/<글>/edit`.
 *
 * - 새로 쓰기 = 그 게시판에 쓸 수 있는 사람 · 고치기 = 쓴 사람만(D2 4-2 — 주인도 남의 글은 못 고침). 아니면 못 들어가는 화면.
 * - 위 줄: "← (게시판) 목록" · 임시저장한 때 · [임시저장] · [미리보기]. 폰은 × · "새 글" · [임시저장] · [다음](글 설정 창).
 * - 〈쓰던 글이 있어요〉 / 〈고치던 내용이 있어요〉 줄(F3) · 쓰는 동안 저절로 임시저장(DRAFT_AUTOSAVE).
 * - 게시판 고르는 칸: 내가 쓸 수 있는 포스팅 게시판만 · 고치기 상태에서는 못 바꿈(글 옮기기 없음 — D3 12장 11번).
 * - [올리기]: 제목이 비었으면 빨간 글로 알리고 멈춤 · 되면 그 글 보기로. 고치기는 [고친 내용 저장] · [고치지 않고 돌아가기].
 * - 서버에 못 닿으면 〈저장하지 못했어요〉 · 쓰던 내용은 그대로(useSaveGuard).
 */

import Link from "@/components/common/Link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Dialog } from "@/components/common/Dialog";
import { DraftBanner } from "@/components/common/DraftBanner";
import { DoorGate } from "@/components/common/Gate";
import { RichEditor } from "@/components/common/editor/RichEditor";
import { RichView } from "@/components/common/editor/RichView";
import { toastAfterNav } from "@/components/common/toast/afterNav";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { useDraft } from "@/components/common/useDraft";
import { Icon } from "@/components/icons/Icon";
import { isOk } from "@/lib/auth/can";
import type { BaseFont } from "@/lib/config/keys";
import { TITLE_MAX } from "@/lib/config/limits";
import { find_posts, get_post, list_boards, post_create, post_update, type BoardItem, type DraftData, type PostDetail } from "@/lib/data";
import { POSTING_DEFAULTS, readBody, readCover, readPosting } from "@/lib/data/posting";
import { boardTargetOf, postTargetOf } from "@/lib/data/targets";
import { defaultVis } from "@/lib/data/vis";
import { useCan, useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { reachOf } from "@/lib/media/reach";
import { EMPTY_BLOCKS, type Blocks } from "@/lib/richtext/blocks";
import { ROUTES } from "@/lib/routes";
import { useDocTitle } from "@/lib/shell/title";
import { useNarrow } from "@/lib/shell/useNarrow";
import { stampText } from "@/lib/text/date";
import { visLabel } from "@/lib/text/labels";
import { VIS_FIELD } from "@/lib/text/list";
import { SAVE_FAILED } from "@/lib/text/login";
import { FIELD_NAME, SET, VIEW, WRITE } from "@/lib/text/posting";
import { reasonText } from "@/lib/text/reasons";
import { LookBox } from "../look";
import { SettingsPanel, type SettingsValue } from "./SettingsPanel";
import { useAutosave } from "@/components/common/useAutosave";
import styles from "./write.module.css";

export function PostWriter({ board, postId }: { board: BoardItem; postId: string | null }) {
  const pathname = usePathname();
  const ask = useCan();
  const post = useDoor<PostDetail>("get_post", [postId], () => get_post(postId ?? ""), !!postId);
  useDocTitle(postId ? WRITE.editTitle : WRITE.newTitle);

  if (postId) {
    if (!post.data) return null;
    const p = post.data.ok && post.data.data.board_id === board.id ? post.data.data : null;
    if (!p || !isOk(ask("post.edit", postTargetOf(p, board)))) {
      // 못 읽거나 남의 글 — 고치기는 "없는 것처럼"(쓴 사람이 아닌 사람에게 고치기 화면은 없어요)
      return (
        <main>
          <DoorGate error="notfound" next={pathname ?? ROUTES.edit(board.id, postId)} />
        </main>
      );
    }
    return <Writer key={p.id} board={board} post={p} />;
  }
  if (!isOk(ask("post.create", boardTargetOf(board)))) {
    return (
      <main>
        <DoorGate error="forbidden" next={pathname ?? ROUTES.write(board.id)} />
      </main>
    );
  }
  return <Writer key={board.id} board={board} post={null} />;
}

type Form = SettingsValue & { title: string; blocks: Blocks; font: BaseFont | null };

function fromPost(p: PostDetail): Form {
  const s = readPosting(p.data);
  return { title: p.title, blocks: readBody(p.data) ?? EMPTY_BLOCKS, font: s.font, tags: [...p.tags], vis: p.vis, pw: "", cover: readCover(p.cover), settings: s, related: p.related };
}

function blank(board: BoardItem): Form {
  return { title: "", blocks: EMPTY_BLOCKS, font: null, tags: [], vis: defaultVis("posting", board.view), pw: "", cover: null, settings: POSTING_DEFAULTS, related: [] };
}

function Writer({ board, post }: { board: BoardItem; post: PostDetail | null }) {
  const router = useRouter();
  const ask = useCan();
  const toast = useToast();
  const guard = useSaveGuard();
  const refresh = useRefreshDoors();
  const narrow = useNarrow();
  const mode = post ? "edit" : "new";
  const boards = useDoor<BoardItem[]>("list_boards", [], list_boards);
  const writable = (boards.data?.ok ? boards.data.data : []).filter((b) => b.t === "board" && b.kind === "posting" && isOk(ask("post.create", boardTargetOf(b))));
  const [boardId, setBoardId] = useState(board.id);
  const target = writable.find((b) => b.id === boardId) ?? board;

  const draft = useDraft(target.id, post?.id ?? null);
  const [form, setForm] = useState<Form>(() => (post ? fromPost(post) : blank(board)));
  const [editorKey, setEditorKey] = useState(0);
  const [preview, setPreview] = useState(false);
  const [setOpen, setSetOpen] = useState(false);
  const [titleError, setTitleError] = useState(""); // 빈 제목 · 너무 긴 제목(F23 나-04)
  const [pwError, setPwError] = useState<string | undefined>();
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const patch = (p: Partial<Form>) => setForm((f) => ({ ...f, ...p }));

  const draftInput = () => ({
    title: form.title,
    vis: form.vis,
    tags: form.tags,
    body: "",
    blocks: form.blocks,
    posting: { settings: { ...form.settings, font: form.font }, cover: form.cover, related: form.related.map((r) => r.id) },
  });
  const snapshot = JSON.stringify([target.id, form.title, form.vis, form.tags, form.blocks, form.font, form.cover, form.settings, form.related.map((r) => r.id)]);
  const auto = useAutosave(snapshot, () => draft.save(draftInput()), !!draft.pending || busy);

  async function resume() {
    const d: DraftData | null = draft.resume();
    if (!d) return;
    const ps = d.posting;
    setForm((f) => ({
      ...f,
      title: d.title,
      vis: d.vis ?? f.vis,
      tags: d.tags,
      blocks: d.blocks ?? EMPTY_BLOCKS,
      ...(ps ? { settings: ps.settings, font: ps.settings.font, cover: ps.cover, related: [] } : {}),
    }));
    setEditorKey((k) => k + 1); // 편집기를 쓰던 내용으로 새로 그려요
    // 묶어 둔 글의 제목을 받아요(내가 읽을 수 있는 것만 — 그사이 못 보게 된 글은 빠져요)
    if (ps?.related.length) {
      const found = await find_posts({ ids: ps.related }).catch(() => null);
      if (found?.ok) setForm((f) => ({ ...f, related: found.data }));
    }
  }

  async function saveNow() {
    const ok = await draft.save(draftInput());
    if (ok) auto.markSaved();
    toast.show(ok ? WRITE.savedJust : SAVE_FAILED);
  }

  async function submit() {
    setProblem("");
    setPwError(undefined);
    if (!form.title.trim() || [...form.title.trim()].length > TITLE_MAX) {
      setTitleError(form.title.trim() ? WRITE.titleLong : WRITE.titleEmpty);
      setSetOpen(false);
      return;
    }
    setBusy(true);
    const input = {
      title: form.title,
      vis: form.vis,
      tags: form.tags,
      blocks: form.blocks,
      password: form.pw,
      posting: { settings: { ...form.settings, font: form.font }, cover: form.cover, related: form.related.map((r) => r.id) },
    };
    const res = await guard(() => (post ? post_update(post.id, input) : post_create(target.id, input)));
    setBusy(false);
    if (!res) return; // 못 닿음 — 알림은 guard가 · 쓰던 내용은 그대로
    if (res.ok) {
      auto.stop();
      toastAfterNav(post ? WRITE.updated : WRITE.posted);
      refresh();
      router.push(ROUTES.post(target.id, res.data.id));
      return;
    }
    if (res.error === "invalid") {
      if (res.fields?.includes("password")) setPwError(VIS_FIELD.pwShort);
      if (res.fields?.includes("title")) setTitleError(res.long?.includes("title") ? WRITE.titleLong : WRITE.titleEmpty); // 문이 "너무 김"을 따로 알려 줘요(D9 3장 12번 · 백엔드 B6)
      setProblem(WRITE.fixList((res.fields ?? []).map((x) => FIELD_NAME[x] ?? x)));
    } else if (res.error === "blocked" && res.reason === "board_narrower") {
      setProblem(reasonText("board_narrower", { boardView: target.view })); // F23 나-01 — 까닭을 그대로
    } else setProblem(WRITE.failed);
  }

  /** 게시판을 바꿈 — 고른 공개 범위를 새 게시판에서 못 고르면 그 게시판의 처음 값으로 바꾸고 한 줄로 알려요(F23 나-01 · D4 3-5) */
  function changeBoard(id: string) {
    setBoardId(id);
    const next = writable.find((b) => b.id === id);
    if (!next || isOk(ask("post.vis_choice", { board: boardTargetOf(next), vis: form.vis }))) return;
    const vis = defaultVis("posting", next.view);
    patch({ vis });
    toast.show(WRITE.visMoved(visLabel(vis, next.view)));
  }

  const reach = reachOf(target.view, form.vis);
  const savedLine = draft.savedAt ? WRITE.savedAt(stampText(draft.savedAt)) : "";
  const backHref = post ? ROUTES.post(board.id, post.id) : ROUTES.board(target.id);
  const settingsValue: SettingsValue = { tags: form.tags, vis: form.vis, pw: form.pw, cover: form.cover, settings: form.settings, related: form.related };
  const summary = [
    ...form.tags.map((t) => `#${t}`),
    visLabel(form.vis, target.view),
    SET.bgSummary[form.settings.bg.mode],
    ...(form.settings.frame ? [] : [SET.summaryFrameOff]),
    ...(form.cover ? [SET.summaryCover] : []),
  ].join(" · ");

  const panel = (
    <SettingsPanel board={target} value={settingsValue} onChange={(p) => patch(p)} mode={mode} pwError={pwError} postId={post?.id ?? null} reach={reach} />
  );
  const submitLabel = post ? WRITE.saveEdit : WRITE.submit;
  const problemLine = problem && (
    <p className={styles.warn} role="alert" data-testid="write-problem">
      {problem}
    </p>
  );

  return (
    <main className={styles.page} data-testid="post-writer" data-mode={mode}>
      {/* 폰 머리줄(시안 2-6) */}
      <header className={styles.mHead}>
        <Link href={backHref} className={styles.ib} aria-label={post ? WRITE.cancelEdit : WRITE.close}>
          <Icon name="close" size={20} />
        </Link>
        <strong className={styles.mTitle}>{post ? WRITE.editTitle : WRITE.newTitle}</strong>
        <button type="button" className={styles.lnk} onClick={() => void saveNow()}>
          {WRITE.save}
        </button>
        <button type="button" className={[styles.btn, styles.solid].join(" ")} onClick={() => setSetOpen(true)}>
          {WRITE.next}
        </button>
      </header>

      <div className={styles.top}>
        <Link href={backHref} className={styles.back}>
          <Icon name="arrowLeft" size={16} />
          {post ? WRITE.cancelEdit : VIEW.back(target.name)}
        </Link>
        <div className={styles.topBtns}>
          <span className={styles.saved} aria-live="polite" data-testid="draft-saved">
            {savedLine}
          </span>
          <button type="button" className={styles.lnk} onClick={() => void saveNow()}>
            {WRITE.save}
          </button>
          <button type="button" className={styles.lnk} aria-pressed={preview} onClick={() => setPreview((x) => !x)}>
            {preview ? WRITE.backToEdit : WRITE.preview}
          </button>
        </div>
      </div>
      <p className={styles.mSaved} aria-hidden="true">
        {savedLine}
      </p>

      {draft.pending && <DraftBanner mode={mode} savedAt={draft.pending.saved_at} onResume={() => void resume()} onDiscard={() => void draft.discard()} />}
      {post && <p className={styles.editNote}>{WRITE.editingNote}</p>}

      <section className={styles.sheet} aria-label={post ? WRITE.editTitle : WRITE.newTitle}>
        <div className={styles.headFields}>
          <label className={styles.boardSel}>
            <span className={styles.lab}>{WRITE.board}</span>
            <select value={target.id} onChange={(e) => changeBoard(e.target.value)} disabled={!!post || writable.length < 2}>
              {(writable.length ? writable : [board]).map((b) => (
                <option key={b.id} value={b.id}>
                  {WRITE.boardOption(b.name)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className={styles.titleWrap}>
          <span className="sr-only">{WRITE.title}</span>
          <input
            className={styles.titleInput}
            placeholder={WRITE.title}
            value={form.title}
            maxLength={TITLE_MAX}
            aria-invalid={!!titleError}
            aria-describedby={titleError ? "title-err" : undefined}
            onChange={(e) => {
              patch({ title: e.target.value });
              if (e.target.value.trim()) setTitleError("");
            }}
          />
        </label>
        {titleError && (
          <p id="title-err" className={styles.warn} role="alert">
            {titleError}
          </p>
        )}
        {preview ? (
          <LookBox bg={form.settings.bg} frame={form.settings.frame} className={styles.previewBox} testId="write-preview">
            <h2 className={styles.previewTitle}>{form.title}</h2>
            <RichView value={form.blocks} font={form.font} baseLineHeight={form.settings.lh} video />
          </LookBox>
        ) : (
          <LookBox bg={form.settings.bg} frame={false} className={styles.editorBox}>
            <RichEditor
              key={editorKey}
              value={form.blocks}
              onChange={(blocks) => patch({ blocks })}
              font={form.font}
              onFont={(font) => patch({ font })}
              reach={reach}
              video
              placeholder={WRITE.bodyPlaceholder}
            />
          </LookBox>
        )}
      </section>

      {/* PC: 접는 글 설정 · 폰: [다음]으로 여는 창 */}
      <div className={styles.setBar}>
        <button type="button" className={styles.setToggle} aria-expanded={setOpen && !narrow} onClick={() => setSetOpen((x) => !x)} data-testid="settings-toggle">
          <span>
            <strong>{WRITE.settings}</strong> <span className={styles.summary}>{summary}</span>
          </span>
          <span>{setOpen && !narrow ? WRITE.settingsClose : WRITE.settingsOpen}</span>
        </button>
        {!(setOpen && !narrow) && (
          <button type="button" className={[styles.btn, styles.solid].join(" ")} onClick={() => void submit()} disabled={busy}>
            {submitLabel}
          </button>
        )}
      </div>
      {problemLine}

      {setOpen && !narrow && (
        <section className={styles.setPanel} aria-label={WRITE.settings}>
          {panel}
          <div className={styles.setFoot}>
            <button type="button" className={styles.lnk} onClick={() => setSetOpen(false)}>
              {WRITE.settingsFold}
            </button>
            <button type="button" className={[styles.btn, styles.solid].join(" ")} onClick={() => void submit()} disabled={busy}>
              {submitLabel}
            </button>
          </div>
        </section>
      )}

      {narrow && (
        <Dialog
          open={setOpen}
          onClose={() => setSetOpen(false)}
          title={WRITE.settings}
          wide
          keepOnOutside
          testId="settings-dialog"
          footer={
            <button type="button" className={[styles.btn, styles.solid].join(" ")} onClick={() => void submit()} disabled={busy}>
              {submitLabel}
            </button>
          }
        >
          {panel}
          {problemLine}
        </Dialog>
      )}
    </main>
  );
}
