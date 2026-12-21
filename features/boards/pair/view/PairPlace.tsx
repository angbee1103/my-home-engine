"use client";

/**
 * 페어 화면(주소 `/b/<게시판>/<페어>` — 시안 5-3 ~ 5-14 · D4 4-4).
 *
 * 그 페어가 고른 페어틀 테마의 화면을 그려요(`frames/registry.ts` — 여섯 틀 · 목록에 없는 틀이면 자리 화면).
 * `?as=full`이면 이 화면에서만 기본형으로 봐요(⋯ 메뉴 [자료로 보기 (기본형)] — 페어의 페어틀 테마는 그대로).
 *
 * 위 줄의 편집 묶음(틀마다 자리만 다름):
 * - 보기: [편집](쓴 사람만) · ‹ 이전 · 다음 ›(읽을 수 있는 앞뒤 페어 — 폰은 ‹ ›)
 * - 편집 중(PC): "편집 중" · [공개 범위 · ○○](작은 창) · [테마] · [글꼴] · [배경](풀스크린형 · 메신저 대화형) · [SD](RPG 정보창) ·
 *   [화면 효과] · [숨은 칸](→ 바로 편집) · [되돌리기] · [완료]
 * - 편집 중(폰): [⋯ 설정](편집 설정 창 — 공개 범위 · RPG는 [SD 토큰 넣기] · 메신저는 [배경 그림 넣기]도) · [완료]
 * - 자료로 보기(기본형 · ?as=full)인데 페어틀이 따로 있으면 맨 앞에 [← 그 페어틀](편집 중이면 편집 중 그대로 돌아가요).
 * 편집 중에는 글씨 · 그림을 눌러 바로 고쳐요(저절로 저장 — usePairEdit).
 * 비밀번호 페어면 비밀번호 창, 못 읽는 · 지운 · 없는 페어는 똑같은 "글을 찾을 수 없어요"(D4 3-7).
 * 페이지 제목은 이 페어를 읽을 수 있을 때만 페어 이름(X1-05).
 */

import Link from "@/components/common/Link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PageFx } from "@/components/effects/ThemeEffects";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { DoorGate } from "@/components/common/Gate";
import { useFontFaces } from "@/components/common/fonts/useFontFaces";
import { replaceQuery, useQueryParam } from "@/components/common/list/useListQuery";
import { ImagePicker } from "@/components/common/media/ImagePicker";
import { OriginalViewer } from "@/components/common/media/OriginalViewer";
import { PasswordDialog } from "@/components/common/PasswordDialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { isOk } from "@/lib/auth/can";
import { get_home, get_post, type BoardItem, type HomeInfo, type PostDetail } from "@/lib/data";
import { charName, fontsIn, frameFonts, readPair } from "@/lib/data/pair";
import { postTargetOf } from "@/lib/data/targets";
import { useCan, useDoor } from "@/lib/data/useDoor";
import { fontCss } from "@/lib/media/fonts";
import { reachOf } from "@/lib/media/reach";
import { ROUTES } from "@/lib/routes";
import { baseOf, dropBase, holdBase, pairBaseId } from "@/lib/shell/editBase";
import { useDocTitle } from "@/lib/shell/title";
import { useNarrow } from "@/lib/shell/useNarrow";
import { visLabel } from "@/lib/text/labels";
import { EDIT, FRAME_BAR, FRAME_NAME, SETTINGS } from "@/lib/text/pair";
import { CHAT, FRAME_TOP, RPG } from "@/lib/text/pairFrames";
import type { PickRequest } from "../edit/PairTab";
import { PairFontDialog } from "../edit/PairFontDialog";
import { PairVisField } from "../edit/PairVis";
import { EditSettingsDialog, FrameDialog, FxDialog, RevertDialog } from "../edit/Settings";
import { usePairEdit, type PairBase } from "../edit/usePairEdit";
import { pairFiles } from "../frames/images";
import { chatBgRequest } from "../frames/chat/Chat";
import { posterBgRequest } from "../frames/poster/Poster";
import { rpgSdRequest } from "../frames/rpg/Rpg";
import { FRAME_SCREENS } from "../frames/registry";
import type { FrameCtx, ViewImg } from "../frames/types";
import { useFrameTools } from "../frames/useFrameTools";
import fs from "../frames/frame.module.css";
import styles from "./place.module.css";

export function PairPlace({ board, postId }: { board: BoardItem; postId: string }) {
  const pathname = usePathname();
  const q = useDoor<PostDetail>("get_post", [postId], () => get_post(postId));
  const [asking, setAsking] = useState(false);
  const p = q.data?.ok && q.data.data.board_id === board.id && q.data.data.kind === "pair" ? q.data.data : null;
  useDocTitle(p ? p.title : null);

  if (!q.data) return null;
  if (!p) {
    const f = q.data.ok ? null : q.data;
    if (f?.error === "locked" && f.lock?.lock === "password") {
      return (
        <main className={styles.page} data-testid="pair-locked">
          <Link href={ROUTES.board(board.id)} className={styles.back}>
            {FRAME_BAR.back}
          </Link>
          <h1 className={styles.title}>{f.lock.title}</h1>
          <p className={styles.soft}>{FRAME_BAR.locked}</p>
          <p>
            <Button tone="solid" onClick={() => setAsking(true)}>
              {FRAME_BAR.lockedButton}
            </Button>
          </p>
          <PasswordDialog open={asking} postId={postId} onClose={() => setAsking(false)} onOpened={() => setAsking(false)} />
        </main>
      );
    }
    return (
      <main>
        <DoorGate error={f?.error === "forbidden" ? "forbidden" : "notfound"} next={pathname ?? ROUTES.post(board.id, postId)} />
      </main>
    );
  }
  return <PairView key={p.id} board={board} post={p} />;
}

type Open = null | "theme" | "font" | "more" | "revert" | "fx" | "vis";

function PairView({ board, post }: { board: BoardItem; post: PostDetail }) {
  const ask = useCan();
  const toast = useToast();
  const narrow = useNarrow();
  const mine = isOk(ask("post.edit", postTargetOf(post, board)));
  const ed = usePairEdit(post);
  const home = useDoor<HomeInfo>("get_home", [], get_home);
  const [editing, setEditing] = useState(false);
  // 바로 편집의 [← 페어틀로]에서 오면(?edit=1) 편집 중으로 열어요(쓴 사람만 — [완료]를 누르면 주소의 표시도 지움)
  const editParam = useQueryParam("edit") === "1";
  // [완료] — [되돌리기]의 기준을 놓아요(다음 [편집]은 그때 모습이 새 기준 — 고침 2026-12-03)
  const stopEditing = () => {
    setEditing(false);
    dropBase(pairBaseId(post.id));
    if (editParam) replaceQuery({ edit: null });
  };
  const [open, setOpen] = useState<Open>(null);
  const [picker, setPicker] = useState<PickRequest | null>(null);
  const [viewing, setViewing] = useState<{ images: ViewImg[]; start: number } | null>(null);
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const as = useQueryParam("as");
  const placeRef = useRef<HTMLElement | null>(null);

  const val = mine ? ed.value : { title: post.title, tags: post.tags, vis: post.vis, pair: readPair(post.data) };
  const pair = val.pair;
  const frame = as === "full" ? "full" : pair.frame;
  const entry = FRAME_SCREENS[frame];
  const ff = frameFonts(pair, frame);
  useFontFaces(fontsIn(pair));
  const tools = useFrameTools(val.title, pairFiles(pair), root);
  const homeName = home.data?.ok ? home.data.data.name : "";
  const isEditing = mine && (editing || editParam);
  // 편집을 시작하면 그때(= 마지막 [완료]) 모습을 [되돌리기]의 기준으로 붙잡아요(바로 편집에서 왔으면 그쪽이 붙잡은 것 그대로)
  useEffect(() => {
    if (isEditing) holdBase(pairBaseId(post.id), { title: ed.value.title, tags: ed.value.tags, pair: ed.value.pair } satisfies PairBase);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 편집을 시작한 때 한 번만
  }, [isEditing, post.id]);
  // [숨은 칸](기본 편집) — 기본형은 [목록 카드](목록 카드 탭부터 · 확정 2026-12-03). 돌아오는 길은 ?back=frame
  const hiddenHref = `${ROUTES.edit(board.id, post.id)}?${frame === "full" ? "tab=card&" : ""}back=frame`;
  // 자료로 보기(기본형)로 보는 중인데 이 페어의 페어틀은 따로 있으면 — 그 페어틀로 돌아가는 단추(2026-12-07 "페어틀로 돌아가는 버튼이 안 보여요")
  const asData = frame === "full" && pair.frame !== "full";
  const toFrame = asData && (
    <Link href={`${ROUTES.post(board.id, post.id)}${isEditing ? "?edit=1" : ""}`} className={[fs.etx, fs.b].join(" ")} aria-label={FRAME_BAR.toFrameAria(FRAME_NAME[pair.frame])} data-testid="pair-to-frame">
      {FRAME_BAR.toFrame(FRAME_NAME[pair.frame])}
    </Link>
  );

  const ctl = (
    <span className={fs.ctl} data-testid={isEditing ? "pair-frame-bar" : "pair-frame-ctl"}>
      {toFrame}
      {!isEditing && (
        <>
          {mine && (
            <button type="button" className={fs.etx} onClick={() => setEditing(true)} aria-label={FRAME_BAR.editAria}>
              {FRAME_BAR.edit}
            </button>
          )}
          {post.prev ? (
            <Link href={ROUTES.post(board.id, post.prev.id)} className={fs.etx} aria-label={FRAME_BAR.prevAria}>
              {narrow ? "‹" : FRAME_BAR.prev}
            </Link>
          ) : null}
          {post.next ? (
            <Link href={ROUTES.post(board.id, post.next.id)} className={fs.etx} aria-label={FRAME_BAR.nextAria}>
              {narrow ? "›" : FRAME_BAR.next}
            </Link>
          ) : null}
        </>
      )}
      {isEditing && (
        <>
          <span className={[fs.etx, fs.st, fs.wide].join(" ")}>{FRAME_BAR.editing}</span>
          {/* 공개 범위 · 화면 효과도 페어틀에서 바로(2026-12-07 — 전에는 숨은 칸에서만) */}
          <button type="button" className={[fs.etx, fs.wide].join(" ")} onClick={() => setOpen("vis")} title={FRAME_BAR.visTitle} data-testid="pair-vis-open">
            {FRAME_BAR.vis(visLabel(ed.value.vis, board.view))}
          </button>
          <button type="button" className={[fs.etx, fs.wide].join(" ")} onClick={() => setOpen("theme")}>
            {FRAME_BAR.theme}
          </button>
          <button type="button" className={[fs.etx, fs.wide].join(" ")} onClick={() => setOpen("font")}>
            {FRAME_BAR.font}
          </button>
          {frame === "poster" && (
            <button type="button" className={[fs.etx, fs.wide].join(" ")} onClick={() => setPicker(posterBgRequest(pair, ed.setPair))}>
              {FRAME_TOP.bg}
            </button>
          )}
          {frame === "chat" && (
            <button type="button" className={[fs.etx, fs.wide].join(" ")} onClick={() => setPicker(chatBgRequest(pair, ed.setPair))}>
              {CHAT.bgBtn}
            </button>
          )}
          {frame === "rpg" && (
            <button type="button" className={[fs.etx, fs.wide].join(" ")} onClick={() => setPicker(rpgSdRequest(pair, ed.setPair))}>
              {RPG.sdBtn}
            </button>
          )}
          <button type="button" className={[fs.etx, fs.wide].join(" ")} onClick={() => setOpen("fx")} data-testid="pair-fx-open">
            {FRAME_BAR.fx}
          </button>
          <Link href={hiddenHref} className={[fs.etx, fs.wide].join(" ")}>
            {frame === "full" ? FRAME_BAR.card : FRAME_BAR.hidden}
          </Link>
          <button type="button" className={[fs.etx, fs.wide].join(" ")} onClick={() => setOpen("revert")}>
            {FRAME_BAR.revert}
          </button>
          <button type="button" className={[fs.etx, fs.narrow].join(" ")} onClick={() => setOpen("more")} aria-label={FRAME_BAR.moreAria}>
            {FRAME_BAR.more}
          </button>
          <button type="button" className={[fs.etx, fs.b].join(" ")} onClick={stopEditing}>
            {FRAME_BAR.done}
          </button>
        </>
      )}
    </span>
  );

  const ctx: FrameCtx = {
    board,
    post,
    title: val.title,
    tags: val.tags,
    pair,
    homeName,
    editing: isEditing,
    narrow,
    setPair: mine ? ed.setPair : () => {},
    commit: mine ? ed.commit : () => {},
    pick: (r) => mine && setPicker(r),
    view: (images, start) => images.length && setViewing({ images, start }),
    ctl,
    tools,
    setRoot,
    font: { name: fontCss(ff.name, entry?.font.name ?? "inherit"), body: fontCss(ff.body, entry?.font.body ?? "inherit") },
  };

  return (
    <>
      {/* 화면 효과(F19 ②) — 이 페어의 칸(테마 따라가기 / 끄기 / 직접 고르기) · 페어틀 판 앞에 그려요 · 고치는 동안은 입자만(고른 효과를 바로 보게) */}
      <PageFx fx={pair.fx} host={placeRef} front calm={isEditing} />
      <main ref={placeRef} data-testid="pair-place" data-frame={frame}>
      {entry ? (
        <entry.Screen key={ed.rev} ctx={ctx} />
      ) : (
        <div className={styles.page} data-testid="pair-soon">
          <div className={styles.ctl}>
            <Link href={ROUTES.board(board.id)} className={styles.back}>
              {FRAME_BAR.back}
            </Link>
            {ctl}
          </div>
          <h1 className={styles.title}>{val.title}</h1>
          <p className={styles.who}>{pair.chars.map(charName).join(" × ")}</p>
          <p className={styles.frame}>{FRAME_NAME[pair.frame]}</p>
          <p>
            <Link href={`${ROUTES.post(board.id, post.id)}?as=full`} className={styles.back}>
              {FRAME_TOP.asData}
            </Link>
          </p>
        </div>
      )}

      <OriginalViewer open={!!viewing} onClose={() => setViewing(null)} images={viewing?.images ?? []} start={viewing?.start ?? 0} />

      {mine && (
        <>
          {picker && (
            <ImagePicker
              open
              onClose={() => setPicker(null)}
              title={picker.title}
              slots={picker.slots}
              value={picker.value}
              reach={reachOf(board.view, ed.value.vis)}
              onPick={(v) => {
                picker.onPick(v);
                setPicker(null);
              }}
            />
          )}
          <FrameDialog
            open={open === "theme"}
            onClose={() => setOpen(null)}
            value={pair.frame}
            onPick={(f) => {
              ed.setPair((x) => ({ ...x, frame: f }));
              setOpen(null);
              toast.show(EDIT.frameChanged(FRAME_NAME[f]));
            }}
          />
          {open === "font" && (
            <PairFontDialog open onClose={() => setOpen(null)} scope="frame" used={fontsIn(pair)} value={frameFonts(pair, frame)} onChange={(v) => ed.setPair((x) => ({ ...x, fonts: { ...x.fonts, [frame]: v } }))} />
          )}
          <EditSettingsDialog
            open={open === "more"}
            onClose={() => setOpen(null)}
            onTheme={() => setOpen("theme")}
            onFont={() => setOpen("font")}
            hiddenHref={hiddenHref}
            hiddenLabel={frame === "full" ? SETTINGS.card : undefined}
            onRevert={() => setOpen("revert")}
            onFx={() => setOpen("fx")}
            vis={<PairVisField board={board} post={post} ed={ed} grow />}
            extra={
              frame === "rpg"
                ? { label: RPG.sdSet, onClick: () => { setOpen(null); setPicker(rpgSdRequest(pair, ed.setPair)); } }
                : frame === "chat"
                  ? { label: CHAT.bgSet, onClick: () => { setOpen(null); setPicker(chatBgRequest(pair, ed.setPair)); } }
                  : null
            }
          />
          <RevertDialog
            open={open === "revert"}
            onClose={() => setOpen(null)}
            onGo={() => {
              setOpen(null);
              const base = baseOf<PairBase>(pairBaseId(post.id));
              if (base) void ed.revert(base).then(() => toast.show(SETTINGS.done));
            }}
          />
          <Dialog open={open === "vis"} onClose={() => setOpen(null)} title={FRAME_BAR.visTitle} testId="pair-vis-dialog" footer={<Button tone="solid" onClick={() => setOpen(null)}>{SETTINGS.close}</Button>}>
            <PairVisField board={board} post={post} ed={ed} grow />
          </Dialog>
          <FxDialog open={open === "fx"} onClose={() => setOpen(null)} value={pair.fx} onChange={(v) => ed.setPair((x) => ({ ...x, fx: v }))} />
        </>
      )}
      </main>
    </>
  );
}
