"use client";

/**
 * 프로필 쓰기(시안 6-5 PC · 6-6 모바일 · D4 4-5) — 새로 쓰기 `/b/<게시판>/write` · 고치기 `/b/<게시판>/<카드>/edit`.
 *
 * - 새로 쓰기 = 그 게시판에 쓸 수 있는 사람 · 고치기 = 쓴 사람만(주인도 남의 카드는 못 고침 — D2 4-2).
 * - 차례(시안): 전신 그림 → 이름과 태그 → 탭 구성 → 얼굴과 기본 정보 → 소개 쓰기 → [접는 칸] 로그 · 관계 · 다른 버전 · 캐릭터 브금 · 화면 효과 → 올리기.
 * - 〈쓰던 글이 있어요〉 / 〈고치던 내용이 있어요〉 줄(F3) · 쓰는 동안 저절로 임시저장(DRAFT_AUTOSAVE) · [임시저장] · [미리보기].
 * - [올리기]: 이름이 비었으면 빨간 글로 알리고 멈춤 · 되면 그 카드 보기로. 고치기는 [고친 내용 저장] · [고치지 않고 돌아가기].
 * - 서버에 못 닿으면 〈저장하지 못했어요〉 · 쓰던 내용은 그대로(useSaveGuard).
 * - 폰에서 아래쪽 [올리기] · [저장] 단추는 누르는 순간 글 칸의 초점을 안 뺏어요(F9 — 글자 꾸미기 줄이 내려가며 단추가 밀려 헛누르는 일).
 */

import Link from "@/components/common/Link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type MouseEvent } from "react";
import { DraftBanner } from "@/components/common/DraftBanner";
import { DoorGate } from "@/components/common/Gate";
import { toastAfterNav } from "@/components/common/toast/afterNav";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { useAutosave } from "@/components/common/useAutosave";
import { useDraft } from "@/components/common/useDraft";
import { Icon } from "@/components/icons/Icon";
import { isOk } from "@/lib/auth/can";
import { card_create, card_update, find_cards, find_posts, get_post, type BoardItem, type DraftData, type LinkedPost, type PostDetail } from "@/lib/data";
import { cardDefaults, cardRatioOf, readCard, type CardData, type CardVersion } from "@/lib/data/card";
import { boardTargetOf, postTargetOf } from "@/lib/data/targets";
import { defaultVis } from "@/lib/data/vis";
import { useCan, useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { reachOf } from "@/lib/media/reach";
import { ROUTES } from "@/lib/routes";
import { useDocTitle } from "@/lib/shell/title";
import { stampText } from "@/lib/text/date";
import { FIELD_NAME, VIEW, WRITE } from "@/lib/text/card";
import { VIS_FIELD } from "@/lib/text/list";
import { SAVE_FAILED } from "@/lib/text/login";
import { CardPanel } from "../view/CardPanel";
import { CardStage } from "../view/CardStage";
import type { CardEditApi } from "../view/useCardEdit";
import { FoldSections } from "./FoldSections";
import { IntroSection } from "./IntroSection";
import { BasicsSection, NamesSection, TabsSection, type Basics } from "./InfoSections";
import { ShotSection } from "./ShotSection";
import styles from "./write.module.css";
import viewCss from "../view/view.module.css";

export function CardWriter({ board, postId }: { board: BoardItem; postId: string | null }) {
  const pathname = usePathname();
  const ask = useCan();
  const post = useDoor<PostDetail>("get_post", [postId], () => get_post(postId ?? ""), !!postId);
  useDocTitle(postId ? WRITE.editTitle : WRITE.newTitle);

  if (postId) {
    if (!post.data) return null;
    const p = post.data.ok && post.data.data.board_id === board.id && post.data.data.kind === "card" ? post.data.data : null;
    if (!p || !isOk(ask("post.edit", postTargetOf(p, board)))) {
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

type Form = Basics & { card: CardData; logs: LinkedPost[]; versions: CardVersion[] };

function fromPost(p: PostDetail): Form {
  return { title: p.title, tags: [...p.tags], vis: p.vis, pw: "", card: readCard(p.data), logs: p.card?.logs ?? [], versions: (p.card?.versions ?? []).filter((v) => v.id !== p.id) };
}

function blank(board: BoardItem): Form {
  return { title: "", tags: [], vis: defaultVis("card", board.view), pw: "", card: cardDefaults(), logs: [], versions: [] };
}

/** 미리보기 · 쓰기 화면이 보기 화면의 부품을 그대로 쓰도록 — 고치지 않는 손잡이 */
function staticEdit(f: Form): CardEditApi {
  const noop = () => undefined;
  return { on: false, start: noop, stop: noop, value: { title: f.title, card: f.card, logs: f.logs, versions: f.versions }, commit: noop, local: noop, saving: false, changed: false, revert: async () => undefined, rev: 0, remount: noop };
}

function Writer({ board, post }: { board: BoardItem; post: PostDetail | null }) {
  const router = useRouter();
  const toast = useToast();
  const guard = useSaveGuard();
  const refresh = useRefreshDoors();
  const mode = post ? "edit" : "new";
  const draft = useDraft(board.id, post?.id ?? null);
  const [form, setForm] = useState<Form>(() => (post ? fromPost(post) : blank(board)));
  const [gen, setGen] = useState(0);
  const [preview, setPreview] = useState(false);
  const [nameError, setNameError] = useState(false);
  const [pwError, setPwError] = useState<string | undefined>();
  const [bgmError, setBgmError] = useState(false);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const patch = (p: Partial<Form>) => setForm((f) => ({ ...f, ...p }));
  const setCard = (card: CardData) => patch({ card });

  const draftInput = () => ({ title: form.title, vis: form.vis, tags: form.tags, body: "", card: { data: form.card, logs: form.logs.map((l) => l.id), versions: form.versions.map((v) => v.id) } });
  const snapshot = JSON.stringify([form.title, form.vis, form.tags, form.card, form.logs.map((l) => l.id), form.versions.map((v) => v.id)]);
  const auto = useAutosave(snapshot, () => draft.save(draftInput()), !!draft.pending || busy);

  async function resume() {
    const d: DraftData | null = draft.resume();
    if (!d) return;
    const c = d.card;
    setForm((f) => ({ ...f, title: d.title, vis: d.vis ?? f.vis, tags: d.tags, ...(c ? { card: readCard(c.data), logs: [], versions: [] } : {}) }));
    setGen((g) => g + 1); // 칸들을 쓰던 내용으로 새로 그려요
    // 담아 둔 글 · 이어붙인 카드의 제목을 받아요(내가 읽을 수 있는 것 · 내 카드만 — 그사이 못 보게 된 것은 빠져요)
    if (c?.logs.length) {
      const found = await find_posts({ ids: c.logs }).catch(() => null);
      if (found?.ok) setForm((f) => ({ ...f, logs: found.data }));
    }
    if (c?.versions.length) {
      const found = await find_cards({ exclude: post?.id ?? null }).catch(() => null);
      if (found?.ok) setForm((f) => ({ ...f, versions: c.versions.map((id) => found.data.find((x) => x.id === id)).filter((x): x is CardVersion => !!x) }));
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
    setBgmError(false);
    if (!form.title.trim()) {
      setNameError(true);
      setPreview(false);
      return;
    }
    setBusy(true);
    const input = { title: form.title, vis: form.vis, tags: form.tags, password: form.pw, card: form.card, logs: form.logs.map((l) => l.id), versions: form.versions.map((v) => v.id) };
    const res = await guard(() => (post ? card_update(post.id, { ...input, fromWriter: true }) : card_create(board.id, input)));
    setBusy(false);
    if (!res) return;
    if (res.ok) {
      auto.stop();
      toastAfterNav(post ? WRITE.updated : WRITE.posted);
      void refresh();
      router.push(ROUTES.post(board.id, res.data.id));
      return;
    }
    if (res.error === "invalid") {
      const fields = res.fields ?? [];
      if (fields.includes("password")) setPwError(VIS_FIELD.pwShort);
      if (fields.includes("title")) setNameError(true);
      if (fields.includes("bgm")) setBgmError(true);
      setProblem(WRITE.fixList(fields.map((x) => FIELD_NAME[x] ?? x)));
    } else setProblem(WRITE.failed);
  }

  const reach = reachOf(board.view, form.vis);
  const ratio = cardRatioOf(board.list_theme);
  const savedLine = draft.savedAt ? WRITE.savedAt(stampText(draft.savedAt)) : "";
  const backHref = post ? ROUTES.post(board.id, post.id) : ROUTES.board(board.id);
  const keepFocus = (e: MouseEvent) => e.preventDefault();

  return (
    <main className={styles.page} data-testid="card-writer" data-mode={mode}>
      <div className={styles.top}>
        <Link href={backHref} className={styles.back}>
          <Icon name="arrowLeft" size={16} />
          {post ? WRITE.cancelEdit : VIEW.back}
        </Link>
        <div className={styles.topBtns}>
          <span className={styles.saved} aria-live="polite" data-testid="draft-saved">
            {savedLine}
          </span>
          <button type="button" className={styles.lnk} onMouseDown={keepFocus} onClick={() => void saveNow()}>
            {WRITE.save}
          </button>
          <button type="button" className={styles.lnk} aria-pressed={preview} onClick={() => setPreview((x) => !x)}>
            {preview ? WRITE.backToEdit : WRITE.preview}
          </button>
        </div>
      </div>

      {draft.pending && <DraftBanner mode={mode} savedAt={draft.pending.saved_at} onResume={() => void resume()} onDiscard={() => void draft.discard()} />}
      {post && <p className={styles.editNote}>{WRITE.editingNote}</p>}

      {preview ? (
        <div className={[viewCss.view, styles.preview].join(" ")} style={{ ["--cc" as string]: form.card.color, minHeight: 0 }} data-testid="card-preview">
          <div className={viewCss.row} style={{ height: "min(80vh, 720px)" }}>
            <CardStage card={form.card} title={form.title} postId={post?.id ?? "new"} versions={[]} narrow={false} editing={false} onPickFull={() => undefined} onAddVersion={() => undefined} />
            <aside className={viewCss.panel}>
              <CardPanel edit={staticEdit(form)} tags={form.tags} reach={reach} onPickHead={() => undefined} onPickRel={() => undefined} onAddLog={() => undefined} />
            </aside>
          </div>
        </div>
      ) : (
        <div key={gen}>
          <ShotSection card={form.card} onChange={setCard} ratio={ratio} reach={reach} />
          <NamesSection
            board={board}
            value={form}
            onValue={(p) => {
              patch(p);
              if (p.title?.trim()) setNameError(false);
            }}
            card={form.card}
            onCard={setCard}
            mode={mode}
            savedVis={post?.vis}
            nameError={nameError}
            pwError={pwError}
          />
          <TabsSection card={form.card} onCard={setCard} />
          {form.card.tabs.profile && <BasicsSection card={form.card} onCard={setCard} reach={reach} />}
          {form.card.tabs.profile && <IntroSection card={form.card} onCard={setCard} reach={reach} />}
          <FoldSections
            card={form.card}
            onCard={setCard}
            logs={form.logs}
            onLogs={(logs) => patch({ logs })}
            versions={form.versions}
            onVersions={(versions) => patch({ versions })}
            self={post?.id ?? null}
            reach={reach}
            bgmError={bgmError}
          />
        </div>
      )}

      {problem && (
        <p className={styles.warn} role="alert" data-testid="write-problem">
          {problem}
        </p>
      )}
      <div className={styles.foot}>
        <Link href={backHref} className={styles.lnk}>
          {post ? WRITE.cancelEdit : WRITE.quit}
        </Link>
        <button type="button" className={[styles.btn, styles.solid].join(" ")} onMouseDown={keepFocus} onClick={() => void submit()} disabled={busy} data-testid="card-submit">
          {post ? WRITE.saveEdit : WRITE.submit}
        </button>
      </div>
    </main>
  );
}
