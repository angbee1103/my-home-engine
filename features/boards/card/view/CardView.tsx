"use client";

/**
 * 프로필 보기(시안 6-3 PC · 6-4 모바일 · D4 4-5) — 주소 `/b/<게시판>/<카드>`.
 *
 * - 문(get_post)이 읽을 수 있다고 준 카드만 그려요. 비밀번호 카드면 비밀번호 창, 못 읽는 · 지운 · 없는 카드는
 *   똑같은 "글을 찾을 수 없어요"(D4 3-7).
 * - 위 줄: ← 프로필 목록으로 · 게시판 이름 · ‹ 앞 글 · 다음 글 ›(읽을 수 있는 카드끼리만) · [편집](쓴 사람만) · 정보 패널 열고 닫기.
 * - 편집 중 위 줄: "편집 중" · "공개 범위 · ○○"(바꾸려면 [쓰기 화면]에서) · [글꼴](이 카드만) · [쓰기 화면] · [되돌리기] · [완료].
 *   고친 것은 저절로 저장돼요(useCardEdit).
 * - [그림이 마우스를 피하는 효과] 켜고 끄기(시안 6-3 · 6-4) — 마우스가 있는 기기에서만 보이고, 동작 줄이기 · 모션 끄기면 안 보여요.
 * - 화면 효과는 F19에서 그려요(값만 있음). 페이지 제목은 이 카드를 읽을 수 있을 때만 카드 이름(X1-05).
 */

import Link from "@/components/common/Link";
import { usePathname } from "next/navigation";
import { useRef, useState, type CSSProperties } from "react";
import { PageFx } from "@/components/effects/ThemeEffects";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { DoorGate } from "@/components/common/Gate";
import { PasswordDialog } from "@/components/common/PasswordDialog";
import { ImagePicker, type PickValue } from "@/components/common/media/ImagePicker";
import { useToast } from "@/components/common/toast/ToastProvider";
import { Icon } from "@/components/icons/Icon";
import { isOk } from "@/lib/auth/can";
import { get_post, type BoardItem, type PostDetail } from "@/lib/data";
import { CARD_RATIO, faceOf, type CardVersion } from "@/lib/data/card";
import { postTargetOf } from "@/lib/data/targets";
import { useCan, useDoor } from "@/lib/data/useDoor";
import { reachOf } from "@/lib/media/reach";
import { ROUTES } from "@/lib/routes";
import { useDocTitle } from "@/lib/shell/title";
import { useNarrow } from "@/lib/shell/useNarrow";
import { REVERT, VIEW, WRITE } from "@/lib/text/card";
import { visLabel } from "@/lib/text/labels";
import { CardFontDialog, fontVars } from "../CardFontDialog";
import { LogPicker, VersionPicker } from "../CardPickers";
import { CardPanel } from "./CardPanel";
import { CardStage } from "./CardStage";
import { BackEdit, BgmEdit } from "./StageEdit";
import { useCardEdit } from "./useCardEdit";
import styles from "./view.module.css";

export function CardView({ board, postId }: { board: BoardItem; postId: string }) {
  const pathname = usePathname();
  const q = useDoor<PostDetail>("get_post", [postId], () => get_post(postId));
  const [asking, setAsking] = useState(false);
  const p = q.data?.ok && q.data.data.board_id === board.id && q.data.data.kind === "card" ? q.data.data : null;
  useDocTitle(p ? p.title : null);

  if (!q.data) return null;
  if (!p) {
    const f = q.data.ok ? null : q.data;
    if (f?.error === "locked" && f.lock?.lock === "password") {
      return (
        <main className={styles.lockedPage} data-testid="card-locked">
          <Link href={ROUTES.board(board.id)} className={styles.back}>
            <Icon name="arrowLeft" size={16} />
            {VIEW.back}
          </Link>
          <h1 className={styles.lockedTitle}>{f.lock.title}</h1>
          <p className={styles.soft}>{VIEW.locked}</p>
          <p>
            <Button tone="solid" onClick={() => setAsking(true)}>
              {VIEW.lockedButton}
            </Button>
          </p>
          <PasswordDialog open={asking} postId={postId} onClose={() => setAsking(false)} onOpened={() => setAsking(false)} />
        </main>
      );
    }
    const err = f?.error === "forbidden" ? "forbidden" : "notfound";
    return (
      <main>
        <DoorGate error={err} next={pathname ?? ROUTES.post(board.id, postId)} />
      </main>
    );
  }
  return <Readable key={p.id} post={p} board={board} />;
}

type Pick = { kind: "full" } | { kind: "head" } | { kind: "rel"; i: number } | { kind: "ver" };

function Readable({ post: p, board }: { post: PostDetail; board: BoardItem }) {
  const ask = useCan();
  const narrow = useNarrow();
  const toast = useToast();
  const edit = useCardEdit(p);
  const [panel, setPanel] = useState(true);
  const [pick, setPick] = useState<Pick | null>(null);
  const [logPick, setLogPick] = useState(false);
  const [verPick, setVerPick] = useState(false);
  const [fontOpen, setFontOpen] = useState(false);
  const [revertAsk, setRevertAsk] = useState(false);
  // 그림이 마우스를 피하는 효과 — 처음엔 켜짐(시안 6-3) · 이 화면에서만 기억
  const [dodge, setDodge] = useState(true);
  const viewRef = useRef<HTMLElement | null>(null);
  const canEdit = isOk(ask("post.edit", postTargetOf(p, board)));
  const c = edit.value.card;
  const reach = reachOf(board.view, p.vis);

  // 다른 버전 줄 — 편집 중에는 고치는 값으로(이 카드 먼저)
  const self: CardVersion = { id: p.id, board_id: p.board_id, title: edit.value.title, name: c.ver.name, face: faceOf(c) };
  // 편집 중에는 이어진 카드가 없어도 이 카드의 동그라미를 보여요(이름 · 그림을 고치게)
  const versions = edit.on ? [self, ...edit.value.versions] : (p.card?.versions ?? []);

  function picked(v: PickValue) {
    if (!pick) return;
    if (pick.kind === "full") edit.commit({ card: { ...c, full: v.img } });
    else if (pick.kind === "head") edit.commit({ card: { ...c, head: { img: v.img, crop: v.crops.head! } } });
    else if (pick.kind === "ver") edit.commit({ card: { ...c, ver: { ...c.ver, face: { from: v.from === true, img: v.from ? null : v.img, crop: v.crops.face! } } } });
    else edit.commit({ card: { ...c, rels: c.rels.map((r, k) => (k === pick.i ? { ...r, face: { img: v.img, crop: v.crops.face! } } : r)) } });
    setPick(null);
  }
  const myFace = faceOf(c);
  const pickValue: PickValue | null =
    pick?.kind === "ver"
      ? myFace
        ? { img: myFace.img, crops: { face: myFace.crop }, from: c.ver.face ? c.ver.face.from : true }
        : null
      : pick?.kind === "full" && c.full
      ? { img: c.full, crops: {} }
      : pick?.kind === "head" && c.head
        ? { img: c.head.img, crops: { head: c.head.crop } }
        : pick?.kind === "rel" && c.rels[pick.i]?.face
          ? { img: c.rels[pick.i]!.face!.img, crops: { face: c.rels[pick.i]!.face!.crop } }
          : null;
  const slots =
    pick?.kind === "full"
      ? [{ key: "full", label: VIEW.fullPick, ratio: null }]
      : pick?.kind === "ver"
        ? [{ key: "face", label: WRITE.verFace, ratio: CARD_RATIO.face }]
        : pick?.kind === "head"
        ? [{ key: "head", label: VIEW.headPick, ratio: CARD_RATIO.head }]
        : [{ key: "face", label: VIEW.relFace(pick?.kind === "rel" ? (c.rels[pick.i]?.name ?? "") : ""), ratio: CARD_RATIO.face }];

  const style = { ["--cc" as string]: c.color, ...fontVars(c.font) } as CSSProperties;

  return (
    <>
      {/* 화면 효과(F19 ②) — 이 카드의 칸(테마 따라가기 / 끄기 / 직접 고르기) · 고치는 동안은 쉬어요 */}
      <PageFx fx={c.fx} host={viewRef} front calm={edit.on} />
      <main ref={viewRef} className={styles.view} style={style} data-testid="card-view" data-editing={edit.on ? "1" : "0"} data-panel={panel ? "1" : "0"}>
      <div className={styles.top}>
        <Link href={ROUTES.board(board.id)} className={styles.ib} aria-label={VIEW.back} title={VIEW.back}>
          <Icon name="arrowLeft" size={18} />
        </Link>
        <span className={styles.boardName}>{board.name}</span>
        <div className={styles.topEnd}>
          {!edit.on && (
            <>
              {p.prev ? (
                <Link href={ROUTES.post(board.id, p.prev.id)} className={styles.pv} aria-label={`${VIEW.prev} · ${p.prev.title}`}>
                  <Icon name="chevronLeft" size={16} />
                  <span className={styles.pvText}>{p.prev.title}</span>
                </Link>
              ) : null}
              {p.next ? (
                <Link href={ROUTES.post(board.id, p.next.id)} className={styles.pv} aria-label={`${VIEW.next} · ${p.next.title}`}>
                  <span className={styles.pvText}>{p.next.title}</span>
                  <Icon name="chevronRight" size={16} />
                </Link>
              ) : null}
            </>
          )}
          {canEdit && !edit.on && (
            <button type="button" className={styles.etx} onClick={edit.start} aria-label={VIEW.editAria} data-testid="card-edit">
              {VIEW.edit}
            </button>
          )}
          {edit.on && (
            <span className={styles.editBar} role="group" aria-label={VIEW.editing} data-testid="card-edit-bar">
              <span className={styles.etxSt}>{edit.saving ? VIEW.saving : VIEW.editing}</span>
              <span className={styles.etxSt} title={VIEW.visHint}>
                {VIEW.vis(visLabel(p.vis, board.view))}
              </span>
              <button type="button" className={styles.etx} onClick={() => setFontOpen(true)}>
                {VIEW.font}
              </button>
              <Link href={ROUTES.edit(board.id, p.id)} className={styles.etx}>
                {VIEW.writer}
              </Link>
              <button type="button" className={styles.etx} disabled={!edit.changed} onClick={() => setRevertAsk(true)} data-testid="card-revert-button">
                {VIEW.revert}
              </button>
              <button type="button" className={[styles.etx, styles.etxSolid].join(" ")} onClick={edit.stop}>
                {VIEW.done}
              </button>
            </span>
          )}
          <button
            type="button"
            className={[styles.icb, styles.dodgeBtn].join(" ")}
            aria-pressed={dodge}
            aria-label={dodge ? VIEW.dodgeOn : VIEW.dodgeOff}
            title={dodge ? VIEW.dodgeOn : VIEW.dodgeOff}
            data-testid="card-dodge-toggle"
            onClick={() => {
              setDodge(!dodge);
              toast.show(dodge ? VIEW.dodgeSaidOff : VIEW.dodgeSaidOn);
            }}
          >
            <Icon name="dodge" size={19} />
          </button>
          <button type="button" className={styles.icb} aria-pressed={panel} aria-label={VIEW.panel} onClick={() => setPanel((x) => !x)}>
            <Icon name="menu" size={18} />
          </button>
        </div>
      </div>
      {edit.on && <p className={styles.autoNote}>{VIEW.autosave}</p>}

      <div className={styles.row}>
        <CardStage card={c} title={edit.value.title} postId={p.id} versions={versions} narrow={narrow} editing={edit.on}
          onPickFull={() => setPick({ kind: "full" })}
          onAddVersion={() => setVerPick(true)}
          onPickVerFace={() => setPick({ kind: "ver" })}
          live
          dodge={dodge}
          tools={
            edit.on ? (
              <>
                <BackEdit key={`back-${edit.rev}`} edit={edit} reach={reach} narrow={narrow} />
                <BgmEdit key={`bgm-${edit.rev}`} edit={edit} narrow={narrow} />
              </>
            ) : null
          }
        />
        {panel && (
          <aside className={styles.panel} aria-label={edit.value.title} data-testid="card-panel">
            <CardPanel edit={edit} tags={p.tags} reach={reach} onPickHead={() => setPick({ kind: "head" })} onPickRel={(i) => setPick({ kind: "rel", i })} onAddLog={() => setLogPick(true)} />
          </aside>
        )}
      </div>

      {edit.on && (
        <>
          <ImagePicker
            open={!!pick}
            onClose={() => setPick(null)}
            title={slots[0]!.label}
            slots={slots}
            value={pickValue}
            onPick={picked}
            reach={reach}
            source={pick?.kind === "ver" ? { label: WRITE.verFaceFrom, img: c.full, hint: WRITE.verFaceHint } : undefined}
          />
          <LogPicker open={logPick} onClose={() => setLogPick(false)} value={edit.value.logs} onChange={(logs) => edit.commit({ logs })} self={p.id} />
          <VersionPicker open={verPick} onClose={() => setVerPick(false)} value={edit.value.versions} onChange={(versions) => edit.commit({ versions })} self={p.id} />
          <CardFontDialog open={fontOpen} onClose={() => setFontOpen(false)} value={c.font} onChange={(font) => edit.commit({ card: { ...c, font } })} scope="card" />
          <Dialog
            open={revertAsk}
            onClose={() => setRevertAsk(false)}
            title={REVERT.title}
            testId="card-revert"
            footer={
              <>
                <Button onClick={() => setRevertAsk(false)}>{REVERT.keep}</Button>
                <Button
                  tone="solid"
                  onClick={() => {
                    setRevertAsk(false);
                    void edit.revert().then(() => toast.show(REVERT.done));
                  }}
                >
                  {REVERT.go}
                </Button>
              </>
            }
          >
            <p>{REVERT.card}</p>
          </Dialog>
        </>
      )}
      </main>
    </>
  );
}
