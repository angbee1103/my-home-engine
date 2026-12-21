"use client";

/**
 * 페어 바로 편집(시안 5-15 PC · 5-16 모바일 · D4 4-4) — 주소 `/b/<게시판>/<페어>/edit`.
 *
 * - 쓴 사람만(post.edit — 못 고치면 "글을 찾을 수 없어요"). 고친 것은 저절로 저장돼요(usePairEdit · "자동 저장됨").
 * - 위 줄: ← 목록 · "편집 중 · 눌러서 채우기"(미리보기면 "미리보기 중") · 탭 [페어틀] / [목록 카드] ·
 *   페어틀 테마(페어틀 탭) / 목록 테마 미리보기(목록 카드 탭) · 공개 범위(+ 비밀번호) · 자동 저장됨 · [글꼴] · 〈[화면 효과]〉 · [미리보기] · [완료].
 *   폰은 세 줄(← · 제목 · [미리보기] · [완료] / 탭 · [글꼴] · 〈화면 효과〉 · 고르는 칸 / 공개 범위).
 * - [완료] → 고른 페어틀 테마의 페어 화면(페어틀 화면은 F12 — 지금은 자리 화면).
 * - 새 페어의 `/write` 주소로 오면 목록으로(새 페어는 목록의 [새 페어] 창에서 만들어요).
 */

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "@/components/common/Link";
import { useEffect, useState, type CSSProperties } from "react";
import { DoorGate } from "@/components/common/Gate";
import { useFontFaces } from "@/components/common/fonts/useFontFaces";
import { ImagePicker } from "@/components/common/media/ImagePicker";
import { useToast } from "@/components/common/toast/ToastProvider";
import { Icon } from "@/components/icons/Icon";
import { isOk } from "@/lib/auth/can";
import { PAIR_FRAMES } from "@/lib/config/keys";
import { get_home, get_post, list_posts, type BoardItem, type HomeInfo, type PostDetail } from "@/lib/data";
import { fontsIn, frameFonts, pairListTheme, type PairFrame, type PairListTheme } from "@/lib/data/pair";
import { postTargetOf } from "@/lib/data/targets";
import { useCan, useDoor } from "@/lib/data/useDoor";
import { reachOf } from "@/lib/media/reach";
import { fontCss } from "@/lib/media/fonts";
import { ROUTES } from "@/lib/routes";
import { baseOf, dropBase, holdBase, pairBaseId } from "@/lib/shell/editBase";
import { useDocTitle } from "@/lib/shell/title";
import { useNarrow } from "@/lib/shell/useNarrow";
import { EDIT, FRAME_NAME, LIST_THEME_NAME, SETTINGS } from "@/lib/text/pair";
import { LIST_THEMES } from "@/lib/config/keys";
import { CardTab } from "./CardTab";
import { PairFontDialog } from "./PairFontDialog";
import { PairTab, type PickRequest } from "./PairTab";
import { PairVisField } from "./PairVis";
import { FxDialog, RevertDialog } from "./Settings";
import { usePairEdit, type PairBase } from "./usePairEdit";
import styles from "./edit.module.css";

export function PairEditor({ board, postId }: { board: BoardItem; postId: string | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const ask = useCan();
  const post = useDoor<PostDetail>("get_post", [postId], () => get_post(postId ?? ""), !!postId);
  useDocTitle(EDIT.title);

  useEffect(() => {
    if (!postId) router.replace(ROUTES.board(board.id));
  }, [postId, router, board.id]);
  if (!postId) return null;
  if (!post.data) return null;
  const p = post.data.ok && post.data.data.board_id === board.id && post.data.data.kind === "pair" ? post.data.data : null;
  if (!p || !isOk(ask("post.edit", postTargetOf(p, board)))) {
    return (
      <main>
        <DoorGate error="notfound" next={pathname ?? ROUTES.edit(board.id, postId)} />
      </main>
    );
  }
  return <Editor key={p.id} board={board} post={p} />;
}

function Editor({ board, post }: { board: BoardItem; post: PostDetail }) {
  const router = useRouter();
  const toast = useToast();
  const narrow = useNarrow();
  const ed = usePairEdit(post);
  const home = useDoor<HomeInfo>("get_home", [], get_home);
  const count = useDoor("list_posts", [board.id, "count"], () => list_posts(board.id, { page: 1 }));
  // [숨은 칸] · [목록 카드](페어틀 편집 줄)로 오면 ?back=frame — 왼쪽 위가 [← 페어틀로](그 페어틀의 편집 중으로) · ?tab=card면 목록 카드 탭부터
  const search = useSearchParams();
  const [tab, setTab] = useState<"pair" | "card">(search.get("tab") === "card" ? "card" : "pair");
  const fromFrame = search.get("back") === "frame";
  const [view, setView] = useState(false);
  const [listTheme, setListTheme] = useState<PairListTheme>(pairListTheme(board.list_theme));
  const [font, setFont] = useState<null | "frame" | "card">(null);
  const [fxOpen, setFxOpen] = useState(false);
  const [picker, setPicker] = useState<PickRequest | null>(null);
  const [revert, setRevert] = useState(false);

  const { pair, vis } = ed.value;
  const editing = !view;
  // 이 화면에 들어온 때(= 마지막 [완료]) 모습을 페어틀의 [되돌리기] 기준으로 붙잡아요(이미 있으면 그대로)
  useEffect(() => {
    holdBase(pairBaseId(post.id), { title: post.title, tags: post.tags, pair: post.data });
  }, [post]);
  const frame = pair.frame;
  const ff = frameFonts(pair);
  useFontFaces([ff.name, ff.body, pair.card.name_font]);
  const homeName = home.data?.ok ? home.data.data.name_en || home.data.data.name : "";
  const total = count.data?.ok ? count.data.data.all : null;
  const rootStyle = { ["--efn" as string]: fontCss(ff.name, "var(--font-title)"), ["--efb" as string]: fontCss(ff.body, "inherit") } as CSSProperties;

  const tabs = (
    <div className={styles.tabs} role="tablist" aria-label={EDIT.title}>
      {(["pair", "card"] as const).map((t) => (
        <button key={t} type="button" role="tab" className={styles.tab} aria-selected={tab === t} onClick={() => setTab(t)}>
          {EDIT.tabs[t]}
        </button>
      ))}
    </div>
  );
  const selLabel = tab === "pair" ? EDIT.frameSel : EDIT.listSel;
  const select = (
    <select
      aria-label={selLabel}
      value={tab === "pair" ? frame : listTheme}
      onChange={(e) => {
        if (tab === "pair") {
          const f = e.target.value as PairFrame;
          ed.setPair((x) => ({ ...x, frame: f }));
          toast.show(EDIT.frameChanged(FRAME_NAME[f]));
        } else setListTheme(e.target.value as PairListTheme);
      }}
    >
      {(tab === "pair" ? PAIR_FRAMES : LIST_THEMES.pair).map((k) => (
        <option key={k} value={k}>
          {tab === "pair" ? FRAME_NAME[k as PairFrame] : LIST_THEME_NAME[k as PairListTheme]}
        </option>
      ))}
    </select>
  );
  // [완료] — 편집을 마쳐요([되돌리기]의 기준을 놓음 · 고침 2026-12-03)
  const done = () => {
    dropBase(pairBaseId(post.id));
    router.push(ROUTES.post(board.id, post.id));
  };

  return (
    <main className={styles.root} data-tab={tab} data-view={view ? "1" : "0"} style={rootStyle} data-testid="pair-editor">
      <div className={styles.bar} data-testid="pair-bar">
        <div className={styles.barRow}>
          {fromFrame ? (
            <Link href={`${ROUTES.post(board.id, post.id)}?edit=1`} className={styles.bb} aria-label={EDIT.backFrameAria} data-testid="pair-back-frame">
              {EDIT.backFrame}
            </Link>
          ) : (
            <Link href={ROUTES.board(board.id)} className={styles.bb} aria-label={EDIT.backAria}>
              {narrow ? <Icon name="arrowLeft" size={18} /> : EDIT.back}
            </Link>
          )}
          <strong className={styles.barTitle}>{view ? EDIT.previewing : EDIT.title}</strong>
          <button type="button" className={[styles.bb, styles.mobileOnly].join(" ")} onClick={() => setView((x) => !x)}>
            {view ? EDIT.backToEditShort : EDIT.preview}
          </button>
          <button type="button" className={[styles.bb, styles.solid, styles.mobileOnly].join(" ")} onClick={done}>
            {EDIT.done}
          </button>
        </div>
        <div className={styles.barRow}>
          {tabs}
          <button type="button" className={[styles.bb, styles.mobileOnly].join(" ")} onClick={() => setFont("frame")} disabled={!editing}>
            {EDIT.font}
          </button>
          <button type="button" className={[styles.bb, styles.mobileOnly].join(" ")} onClick={() => setFxOpen(true)} aria-label={EDIT.fx} title={EDIT.fx} disabled={!editing}>
            <Icon name="sparkle" size={18} />
          </button>
          <label className={styles.sel}>
            <span className={styles.wideOnly}>{selLabel}</span>
            {select}
          </label>
        </div>
        <PairVisField board={board} post={post} ed={ed} disabled={!editing} grow={narrow} />
        {tab === "pair" && (
          <span className={styles.note} data-testid="pair-all-hint">
            {EDIT.allHint(FRAME_NAME[frame])}
          </span>
        )}
        <span className={[styles.saveNote, styles.wideOnly].join(" ")} aria-live="polite">
          {ed.saving ? EDIT.saving : ed.saved ? EDIT.saved : ""}
        </span>
        <div className={[styles.barEnd, styles.wideOnly].join(" ")}>
          {/* 이 페어의 페어틀 화면(편집 중)으로 — 숨은 칸으로 바로 온 때도(2026-12-07 "페어틀로 돌아가는 버튼이 안 보여요") */}
          {!fromFrame && (
            <Link href={`${ROUTES.post(board.id, post.id)}?edit=1`} className={styles.bb} aria-label={EDIT.toFrameAria(FRAME_NAME[frame])} data-testid="pair-to-frame-screen">
              {EDIT.toFrame(FRAME_NAME[frame])}
            </Link>
          )}
          <button type="button" className={styles.bb} onClick={() => setRevert(true)} disabled={!editing}>
            {EDIT.revert}
          </button>
          <button type="button" className={styles.bb} onClick={() => setFont("frame")} disabled={!editing}>
            {EDIT.font}
          </button>
          <button type="button" className={styles.bb} onClick={() => setFxOpen(true)} disabled={!editing}>
            {EDIT.fx}
          </button>
          <button type="button" className={styles.bb} onClick={() => setView((x) => !x)}>
            {view ? EDIT.backToEdit : EDIT.preview}
          </button>
          <button type="button" className={[styles.bb, styles.solid].join(" ")} onClick={done}>
            {EDIT.done}
          </button>
        </div>
      </div>

      {tab === "pair" ? (
        <PairTab key={ed.rev} ed={ed} editing={editing} openPicker={setPicker} />
      ) : (
        <CardTab key={ed.rev} ed={ed} editing={editing} theme={listTheme} ctx={{ createdAt: post.created_at, homeName, count: total }} narrow={narrow} openPicker={setPicker} openNameFont={() => setFont("card")} />
      )}

      {font === "frame" && (
        <PairFontDialog open onClose={() => setFont(null)} scope="frame" used={fontsIn(pair)} value={ff} onChange={(v) => ed.setPair((x) => ({ ...x, fonts: { ...x.fonts, [x.frame]: v } }))} />
      )}
      {font === "card" && <PairFontDialog open onClose={() => setFont(null)} scope="card" used={fontsIn(pair)} value={pair.card.name_font} onChange={(v) => ed.setPair((x) => ({ ...x, card: { ...x.card, name_font: v } }))} />}
      <RevertDialog
        open={revert}
        onClose={() => setRevert(false)}
        onGo={() => {
          setRevert(false);
          const base = baseOf<PairBase>(pairBaseId(post.id));
          if (base) void ed.revert(base).then(() => toast.show(SETTINGS.done));
        }}
      />
      <FxDialog open={fxOpen} onClose={() => setFxOpen(false)} value={pair.fx} onChange={(v) => ed.setPair((x) => ({ ...x, fx: v }))} />
      {picker && (
        <ImagePicker
          open
          onClose={() => setPicker(null)}
          title={picker.title}
          slots={picker.slots}
          value={picker.value}
          reach={reachOf(board.view, vis)}
          onPick={(v) => {
            picker.onPick(v);
            setPicker(null);
          }}
        />
      )}
    </main>
  );
}
