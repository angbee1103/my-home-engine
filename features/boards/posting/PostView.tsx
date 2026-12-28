"use client";

/**
 * 포스팅 글 보기(시안 2-3 PC · 2-4 모바일 · D4 4-1) — 주소 `/b/<게시판>/<글>`.
 *
 * - 문(get_post)이 읽을 수 있다고 준 글만 그려요. 비밀번호 글이면 비밀번호 창(13-1), 못 읽는 글 · 지운 글 · 없는 글은
 *   똑같은 "글을 찾을 수 없어요"(D4 3-7).
 * - 위 줄: "← (게시판) 목록" · ‹ 이전 글 · 다음 글 › (읽을 수 있는 글끼리만 — D4 11장 3번) · [연관 포스트 N].
 * - [수정](쓴 사람) · [삭제](쓴 사람 · 주인 · 공동 작성자 — 주인의 글은 빼고) — 폰은 ⋯ 창.
 *   삭제 = "이 글과 댓글이 지워져요." → 목록으로 + 알림 + [되돌리기].
 * - 글 배경 · 겉 테두리 · 글꼴 · 줄 간격은 글 설정 그대로(look.tsx). 화면 효과는 F19에서 그려요(값만 있음).
 * - 페이지 제목은 이 글을 읽을 수 있을 때만 글 제목(X1-05).
 */

import Link from "@/components/common/Link";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState, type MouseEvent } from "react";
import { PageFx } from "@/components/effects/ThemeEffects";
import { Dialog } from "@/components/common/Dialog";
import { DoorGate } from "@/components/common/Gate";
import { PasswordDialog } from "@/components/common/PasswordDialog";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { RichView } from "@/components/common/editor/RichView";
import { Icon } from "@/components/icons/Icon";
import { isOk } from "@/lib/auth/can";
import { get_post, post_trash, trash_restore, type BoardItem, type PostDetail } from "@/lib/data";
import { readBody, readPosting } from "@/lib/data/posting";
import { postTargetOf } from "@/lib/data/targets";
import { toViewer, useCan, useDoor, useRefreshDoors, useViewer } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { useDocTitle } from "@/lib/shell/title";
import { useNarrow } from "@/lib/shell/useNarrow";
import { listDate } from "@/lib/text/date";
import { visLabel } from "@/lib/text/labels";
import { DEL, ROW, VIEW } from "@/lib/text/posting";
import { Comments } from "./comments/Comments";
import { BgPhoto, bgVars, hasBg, LookBox } from "./look";
import { PostBgm } from "./PostBgm";
import { RelatedAside, RelatedSheet } from "./Related";
import styles from "./view.module.css";
import sheetCss from "./sheet.module.css";

export function PostView({ board, postId }: { board: BoardItem; postId: string }) {
  const pathname = usePathname();
  const q = useDoor<PostDetail>("get_post", [postId], () => get_post(postId));
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const p = q.data?.ok && q.data.data.board_id === board.id ? q.data.data : null;
  useDocTitle(p ? p.title : null);

  if (leaving || !q.data) return null;
  if (!p) {
    const f = q.data.ok ? null : q.data;
    if (f?.error === "locked" && f.lock?.lock === "password") {
      return (
        <main className={styles.lockedPage} data-testid="post-locked">
          <Link href={ROUTES.board(board.id)} className={styles.back}>
            <Icon name="arrowLeft" size={16} />
            {VIEW.back(board.name)}
          </Link>
          <h1 className={styles.lockedTitle}>{f.lock.title}</h1>
          <p className={styles.soft}>{VIEW.lockedTitle}</p>
          <p>
            <button type="button" className={styles.btnSolid} onClick={() => setAsking(true)}>
              {VIEW.lockedButton}
            </button>
          </p>
          <PasswordDialog open={asking} postId={postId} onClose={() => setAsking(false)} onOpened={() => setAsking(false)} />
        </main>
      );
    }
    // 다른 게시판의 글 번호를 이 게시판 주소로 가져와도 "없는 것처럼"
    const err = f?.error === "forbidden" ? "forbidden" : "notfound";
    return (
      <main>
        <DoorGate error={err} next={pathname ?? ROUTES.post(board.id, postId)} />
      </main>
    );
  }
  return <Readable post={p} board={board} onLeave={() => setLeaving(true)} />;
}

function Readable({ post: p, board, onLeave }: { post: PostDetail; board: BoardItem; onLeave: () => void }) {
  const router = useRouter();
  const ask = useCan();
  const del = useDelete();
  const refresh = useRefreshDoors();
  const narrow = useNarrow();
  const viewer = useViewer();
  const me = toViewer(viewer.data?.ok ? viewer.data.data : undefined);
  const [relPc, setRelPc] = useState(true);
  const [relMob, setRelMob] = useState(false);
  const [sheet, setSheet] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const s = readPosting(p.data);
  const body = readBody(p.data);
  const t = postTargetOf(p, board);
  const canEdit = isOk(ask("post.edit", t));
  const canTrash = isOk(ask("post.trash", t));
  const fullBg = !s.frame && hasBg(s.bg);

  function askTrash(anchor: HTMLElement | null) {
    del.ask({
      kind: "trash",
      anchor,
      verb: "삭제",
      lines: [DEL.withComments],
      count: 1,
      unit: "개",
      run: () => post_trash([p.id]),
      restore: () => trash_restore([p.id]),
      leave: () => {
        onLeave();
        router.push(ROUTES.board(board.id));
      },
      after: refresh,
    });
  }

  const nav = (to: PostDetail["prev"], label: string, icon: "chevronLeft" | "chevronRight", none: string) =>
    to ? (
      <Link href={ROUTES.post(board.id, to.id)} className={styles.sq} aria-label={`${label} · ${to.title}`} title={label}>
        <Icon name={icon} size={18} />
      </Link>
    ) : (
      <span className={[styles.sq, styles.sqOff].join(" ")} aria-label={none} title={none} role="img">
        <Icon name={icon} size={18} />
      </span>
    );

  return (
    <div className={styles.area} style={fullBg ? bgVars(s.bg) : undefined} data-testid="post-view" data-bg={fullBg ? "1" : undefined} data-frame={s.frame ? "1" : "0"}>
      {fullBg && <BgPhoto bg={s.bg} />}
      <PageFx fx={s.fx} host={wrapRef} />
      <div ref={wrapRef} className={styles.wrap}>
        <main className={styles.main}>
          <div className={styles.top}>
            <Link href={ROUTES.board(board.id)} className={styles.back}>
              <Icon name="arrowLeft" size={16} />
              {VIEW.back(board.name)}
            </Link>
            <div className={styles.topBtns}>
              {nav(p.prev, VIEW.prev, "chevronLeft", VIEW.noPrev)}
              {nav(p.next, VIEW.next, "chevronRight", VIEW.noNext)}
              {p.related.length > 0 && (
                <button
                  type="button"
                  className={styles.btn}
                  aria-expanded={narrow ? relMob : relPc}
                  onClick={() => (narrow ? setRelMob(true) : setRelPc((x) => !x))}
                  data-testid="related-toggle"
                >
                  {VIEW.related(p.related.length)}
                </button>
              )}
              {(canEdit || canTrash) && (
                <button type="button" className={[styles.sq, styles.moreBtn].join(" ")} aria-label={VIEW.manage} onClick={() => setSheet(true)}>
                  <Icon name="more" size={20} />
                </button>
              )}
            </div>
          </div>

          <LookBox bg={s.bg} frame={s.frame} testId="post-article">
            <article aria-labelledby="post-title">
              <div className={styles.chips}>
                {p.tags.map((tag) => (
                  <span key={tag} className={styles.chip}>
                    #{tag}
                  </span>
                ))}
                <span className={[styles.chip, styles.chipOn].join(" ")}>{visLabel(p.vis, board.view)}</span>
              </div>
              <h1 id="post-title" className={styles.title}>
                {p.title}
              </h1>
              <div className={styles.meta}>
                <span className={styles.soft}>
                  {p.author_name ?? ROW.leftAuthor} · {listDate(p.created_at)}
                </span>
                {(canEdit || canTrash) && (
                  <span className={styles.metaActs}>
                    {canEdit && (
                      <Link href={ROUTES.edit(board.id, p.id)} className={styles.lnk}>
                        {ROW.edit}
                      </Link>
                    )}
                    {canTrash && (
                      <button type="button" className={styles.lnk} onClick={(e: MouseEvent<HTMLButtonElement>) => askTrash(e.currentTarget)}>
                        {ROW.del}
                      </button>
                    )}
                  </span>
                )}
              </div>
              <PostBgm url={s.bgm.url} show={s.bgm.show} />
              <RichView value={body} font={s.font} baseLineHeight={s.lh} video className={styles.prose} testId="post-body" />
            </article>
          </LookBox>

          <div className={s.frame ? styles.cmFramed : styles.cmBare}>
            <Comments post={p} board={board} role={me.role} narrow={narrow} />
          </div>
        </main>
        {!narrow && relPc && p.related.length > 0 && <RelatedAside items={p.related} current={p.id} onFold={() => setRelPc(false)} />}
      </div>

      {narrow && <RelatedSheet open={relMob} items={p.related} current={p.id} onClose={() => setRelMob(false)} />}
      <Dialog open={sheet} onClose={() => setSheet(false)} title={p.title} testId="post-sheet">
        <div className={sheetCss.sheet}>
          {canEdit && (
            <Link href={ROUTES.edit(board.id, p.id)} className={sheetCss.sheetBtn}>
              {ROW.edit}
            </Link>
          )}
          {canTrash && (
            <button
              type="button"
              className={sheetCss.sheetBtn}
              onClick={() => {
                setSheet(false);
                askTrash(null);
              }}
            >
              {ROW.del}
            </button>
          )}
          <button type="button" className={sheetCss.sheetBtn} onClick={() => setSheet(false)}>
            {ROW.close}
          </button>
        </div>
      </Dialog>
    </div>
  );
}
