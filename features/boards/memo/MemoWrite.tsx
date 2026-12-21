"use client";

/**
 * 새 메모(시안 4-3 PC 창 · 4-4 모바일 · D4 4-3) — 주소 `/b/<게시판>/write`.
 * (고치기 주소 `/b/<게시판>/<타래>/edit`로 오면 그 타래로 보내요 — 메모는 타래 안에서 그 자리에서 고쳐요 · D4 4장 "사진 · 타래는 보는 화면에서")
 *
 * - 칸: 제목(목록에는 제목만) · 태그(하나 — 이 게시판의 태그 또는 [+ 새 태그]) · 첫 메모(굵게 · 사진 MEMO_PHOTOS · 바탕) ·
 *   공개 범위(F3 칸) · 상태(진행 중 / 완결) · 글 정렬(타래 전체) · 맨 앞에 고정 "(N/MEMO_PIN_MAX)".
 * - 쓰는 동안 저절로 임시저장(F7 useAutosave · DRAFT_AUTOSAVE) · 다시 열면 〈쓰던 글이 있어요 · [이어 쓰기] [새로 쓰기]〉(D4 3-4).
 * - [올리기] → "메모를 올렸어요" · [하나 더 쓰기] · [메모로 가기](그 타래로). [취소] → 메모 목록.
 * - 쓸 수 없는 사람(손님 · 승인 대기 · 권한 밖)은 못 들어가는 화면이에요.
 */

import Link from "@/components/common/Link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, ButtonLink } from "@/components/common/Button";
import { DraftBanner } from "@/components/common/DraftBanner";
import { DoorGate } from "@/components/common/Gate";
import { defaultVis, VisibilityField } from "@/components/common/VisibilityField";
import { useAutosave } from "@/components/common/useAutosave";
import { useDraft } from "@/components/common/useDraft";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { Icon } from "@/components/icons/Icon";
import { isOk } from "@/lib/auth/can";
import type { Visibility } from "@/lib/config/keys";
import { MEMO_PIN_MAX, TAG_MAX, TITLE_MAX } from "@/lib/config/limits";
import { list_posts, memo_create, type BoardItem, type DraftData } from "@/lib/data";
import type { MemoAlign, MemoStatus } from "@/lib/data/memo";
import { boardTargetOf } from "@/lib/data/targets";
import { useCan, useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { reachOf } from "@/lib/media/reach";
import type { ImageRef } from "@/lib/media/refs";
import { EMPTY_BLOCKS, isEmptyBlocks, type Blocks } from "@/lib/richtext/blocks";
import { ROUTES } from "@/lib/routes";
import { useDocTitle } from "@/lib/shell/title";
import { useNarrow } from "@/lib/shell/useNarrow";
import { stampText } from "@/lib/text/date";
import { VIS_FIELD } from "@/lib/text/list";
import { ALIGN, memoFailText, STATUS_LABEL, WRITE } from "@/lib/text/memo";
import { AlignPick } from "./AlignPick";
import { EntryFields } from "./EntryFields";
import styles from "./memo.module.css";

export function MemoWrite({ board, postId }: { board: BoardItem; postId: string | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const ask = useCan();
  useDocTitle(WRITE.title);
  useEffect(() => {
    if (postId) router.replace(ROUTES.post(board.id, postId));
  }, [postId, board.id, router]);
  if (postId) return null;
  if (!isOk(ask("post.create", boardTargetOf(board)))) {
    return (
      <main>
        <DoorGate error="forbidden" next={pathname ?? ROUTES.write(board.id)} />
      </main>
    );
  }
  return <Writer board={board} />;
}

type Form = { title: string; tag: string; body: Blocks; photos: ImageRef[]; bg: string | null; vis: Visibility; pw: string; status: MemoStatus; align: MemoAlign; pinned: boolean };

const blank = (board: BoardItem): Form => ({ title: "", tag: "", body: EMPTY_BLOCKS, photos: [], bg: null, vis: defaultVis("memo", board.view), pw: "", status: "open", align: "left", pinned: false });

function Writer({ board }: { board: BoardItem }) {
  const toast = useToast();
  const guard = useSaveGuard();
  const refresh = useRefreshDoors();
  const narrow = useNarrow();
  const draft = useDraft(board.id, null);
  const listQ = useDoor("list_posts", [board.id, "write"], () => list_posts(board.id, {}));
  const boardTags = listQ.data?.ok ? listQ.data.data.tags.map((x) => x.name) : [];
  const pins = listQ.data?.ok ? (listQ.data.data.pins ?? 0) : 0;

  const [form, setForm] = useState<Form>(() => blank(board));
  const [editorKey, setEditorKey] = useState(0);
  const [newTag, setNewTag] = useState<string | null>(null);
  const [errors, setErrors] = useState<{ title?: boolean; body?: boolean; pw?: string }>({});
  const [busy, setBusy] = useState(false);
  const [posted, setPosted] = useState<{ id: string; title: string; pinned: boolean } | null>(null);
  const patch = (p: Partial<Form>) => setForm((f) => ({ ...f, ...p }));

  const draftInput = () => ({ title: form.title, vis: form.vis, tags: form.tag ? [form.tag] : [], body: "", blocks: form.body, memo: { status: form.status, align: form.align, pinned: form.pinned, photos: form.photos, bg: form.bg } });
  const snapshot = JSON.stringify([form.title, form.tag, form.body, form.photos, form.bg, form.vis, form.status, form.align, form.pinned]);
  const auto = useAutosave(snapshot, () => draft.save(draftInput()), !!draft.pending || busy || !!posted);

  function resume() {
    const d: DraftData | null = draft.resume();
    if (!d) return;
    setForm((f) => ({
      ...f,
      title: d.title,
      tag: d.tags[0] ?? "",
      body: d.blocks ?? EMPTY_BLOCKS,
      vis: d.vis ?? f.vis,
      ...(d.memo ? { status: d.memo.status, align: d.memo.align ?? "left", pinned: d.memo.pinned, photos: d.memo.photos, bg: d.memo.bg } : {}),
    }));
    setEditorKey((k) => k + 1);
  }

  async function post() {
    const errs: typeof errors = {};
    if (!form.title.trim()) errs.title = true;
    if (isEmptyBlocks(form.body) && form.photos.length === 0) errs.body = true;
    setErrors(errs);
    if (errs.title || errs.body) return;
    setBusy(true);
    const res = await guard(() =>
      memo_create(board.id, {
        title: form.title,
        tags: form.tag ? [form.tag] : [],
        vis: form.vis,
        password: form.vis === "password" ? form.pw : undefined,
        status: form.status,
        align: form.align,
        pinned: form.pinned,
        first: { body: form.body, photos: form.photos, bg: form.bg },
      }),
    );
    setBusy(false);
    if (!res) return;
    if (!res.ok) {
      if (res.error === "invalid" && res.fields?.includes("password")) setErrors({ pw: VIS_FIELD.pwShort }); // 숫자는 POSTPW_MIN에서(F23 나-09)
      if (res.error === "invalid" && res.fields?.includes("title")) setErrors({ title: true });
      toast.show(memoFailText(res));
      return;
    }
    auto.stop();
    setPosted({ id: res.data.id, title: form.title.trim(), pinned: form.pinned });
    void refresh();
  }

  function again() {
    setPosted(null);
    setForm(blank(board));
    setErrors({});
    setEditorKey((k) => k + 1);
  }

  const listHref = ROUTES.board(board.id);
  if (posted) {
    return (
      <main className={styles.writePage}>
        <section className={[styles.panel, styles.postedPanel].join(" ")} role="status" data-testid="memo-posted">
          <strong className={styles.postedTitle}>{WRITE.posted}</strong>
          <p>{WRITE.postedLine(posted.title, posted.pinned)}</p>
          <div className={styles.postedBtns}>
            <Button onClick={again}>{WRITE.more}</Button>
            <ButtonLink href={ROUTES.post(board.id, posted.id)} tone="solid">
              {WRITE.goMemo}
            </ButtonLink>
          </div>
        </section>
      </main>
    );
  }

  const tagChoices = [...new Set([...boardTags, ...(form.tag && !boardTags.includes(form.tag) ? [form.tag] : [])])];
  const pinFull = !form.pinned && pins >= MEMO_PIN_MAX;
  return (
    <main className={styles.writePage}>
      <section className={styles.panel} aria-labelledby="memo-write-title" data-testid="memo-write">
        <div className={styles.ttl}>
          <span id="memo-write-title">{WRITE.title}</span>
        </div>
        {narrow && (
          <div className={styles.writeTop}>
            <Link href={listHref} className={styles.iconBtn} aria-label={WRITE.cancel}>
              <Icon name="arrowLeft" size={20} />
            </Link>
          </div>
        )}
        <div className={styles.writeBody}>
          {draft.pending && <DraftBanner mode="new" savedAt={draft.pending.saved_at} onResume={resume} onDiscard={() => void draft.discard()} />}

          <label className={styles.field}>
            <span className={styles.lab}>{WRITE.titleLabel}</span>
            <input
              className={styles.bigTitle}
              value={form.title}
              onChange={(e) => {
                patch({ title: e.target.value });
                if (errors.title) setErrors((x) => ({ ...x, title: false }));
              }}
              placeholder={WRITE.titlePlaceholder}
              maxLength={TITLE_MAX}
              aria-invalid={errors.title ? "true" : undefined}
              aria-describedby={errors.title ? "memo-title-err" : undefined}
            />
            {errors.title && (
              <span id="memo-title-err" className={styles.err}>
                {WRITE.titleEmpty}
              </span>
            )}
          </label>

          <div className={styles.field}>
            <span className={styles.lab}>{WRITE.tagLabel}</span>
            <div className={styles.tagRow} role="group" aria-label={WRITE.tagLabel}>
              <button type="button" className={styles.tg} aria-pressed={form.tag === ""} onClick={() => patch({ tag: "" })}>
                {WRITE.tagNone}
              </button>
              {tagChoices.map((x) => (
                <button key={x} type="button" className={styles.tg} aria-pressed={form.tag === x} onClick={() => patch({ tag: x })}>
                  #{x}
                </button>
              ))}
              {newTag === null ? (
                <button type="button" className={[styles.tg, styles.tgNew].join(" ")} onClick={() => setNewTag("")}>
                  + 새 태그
                </button>
              ) : (
                <form
                  className={styles.newTag}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const v = newTag.trim().replace(/^#+/, "");
                    if (v) patch({ tag: v });
                    setNewTag(null);
                  }}
                >
                  <input value={newTag} onChange={(e) => setNewTag(e.target.value)} maxLength={TAG_MAX.length} aria-label="새 태그 이름" autoFocus placeholder="새 태그" />
                  <Button type="submit">더하기</Button>
                </form>
              )}
            </div>
          </div>

          <div className={styles.field}>
            <span className={styles.lab}>{WRITE.firstLabel}</span>
            <EntryFields
              editorKey={editorKey}
              initial={form.body}
              onBody={(b) => {
                patch({ body: b });
                if (errors.body) setErrors((x) => ({ ...x, body: false }));
              }}
              photos={form.photos}
              onPhotos={(photos) => patch({ photos })}
              bg={form.bg}
              onBg={(bg) => patch({ bg })}
              reach={reachOf(board.view, form.vis)}
              label={WRITE.firstLabel}
              placeholder={WRITE.firstPlaceholder}
              onSubmit={() => void post()}
              align={form.align}
              testId="memo-first"
            />
            {errors.body && <span className={styles.err}>{WRITE.firstEmpty}</span>}
          </div>

          <div className={styles.optRow}>
            <div className={styles.optVis}>
              <VisibilityField kind="memo" board={boardTargetOf(board)} value={form.vis} onChange={(vis) => patch({ vis })} password={form.pw} onPassword={(pw) => patch({ pw })} pwError={errors.pw} />
            </div>
            <div className={styles.field}>
              <span className={styles.lab}>{WRITE.statusLabel}</span>
              <div className={styles.seg} role="group" aria-label={WRITE.statusLabel}>
                {(["open", "done"] as const).map((s) => (
                  <button key={s} type="button" aria-pressed={form.status === s} onClick={() => patch({ status: s })}>
                    {STATUS_LABEL[s]}
                  </button>
                ))}
              </div>
            </div>
            <div className={styles.field}>
              <span className={styles.lab}>{ALIGN.label}</span>
              <AlignPick value={form.align} onPick={(align) => patch({ align })} />
            </div>
            <div className={styles.field}>
              <span className={styles.lab}>{WRITE.listLabel}</span>
              <label className={styles.pinCheck}>
                <input type="checkbox" checked={form.pinned} disabled={pinFull} onChange={() => patch({ pinned: !form.pinned })} />
                {WRITE.pin} <span className={styles.soft}>{WRITE.pinCount(pins + (form.pinned ? 1 : 0))}</span>
              </label>
            </div>
          </div>
        </div>

        <div className={styles.writeFoot}>
          <span className={styles.soft} aria-live="polite">
            {draft.savedAt ? WRITE.savedNote(stampText(draft.savedAt)) : WRITE.saveNote}
          </span>
          <span className={styles.writeBtns}>
            <ButtonLink href={listHref}>{WRITE.cancel}</ButtonLink>
            <Button tone="solid" onMouseDown={(e) => e.preventDefault()} onClick={() => void post()} disabled={busy}>
              {WRITE.post}
            </Button>
          </span>
        </div>
      </section>
    </main>
  );
}
