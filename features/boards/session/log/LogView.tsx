"use client";

/**
 * 백업 로그 보기(F14 · 시안 9-3 PC · 9-4 폰 · D4 4-7) — 주소 `/b/<게시판>/<세션>/log`.
 *
 * - 누가: 그 세션을 읽을 수 있는 사람(글과 같은 규칙 — 비밀번호 세션은 이 자리에서 비밀번호 창 · 못 읽거나 없으면 "글을 찾을 수 없어요").
 * - 머리: [← TRPG 세션 목록] · 시나리오 제목(크게) · "룰 · 어디서 가져왔나" · PLAY TIME(날짜별 시간의 합 · 날짜) ·
 *   [로그 편집] · [리플레이북 만들기](쓴 사람만 — D4 4-7 · D2 4-2).
 * - PC 옆 칸(접고 펼 수 있음): 찾기([다음 ▾]) · 목차(지금 읽는 장 표시 · 장마다 줄 수) · 등장인물 세로 목록. 위에 읽은 만큼 막대.
 * - 폰: 머리는 굴리면 올라가고, 도구 줄(목차 · 찾기 / 로그 편집 / 리플레이북)이 위에 붙어요 · ▴ ▾로 접으면 PLAY TIME만.
 * - 오른쪽 아래 [맨 위로] [맨 아래로](PC · 폰).
 * - 보기 방식 · 잡담 · 주사위 카드 · 판정 색 · 글 모양은 **쓴 사람이 가져올 때 정한 〈처음 보일 모습〉 그대로** — 보는 사람은 못 바꿔요
 *   (D5 7-7 · 고침 2026-12-04). 접힌 잡담 하나하나를 펼쳐 보는 것만 돼요.
 * - 긴 로그는 **앞쪽 묶음부터** 받아요(백엔드 B9 · 24 문서 8장 ⑤): 내려가면 다음 묶음 · 목차의 장으로 가면 그 장까지 ·
 *   찾기 · [맨 아래로]는 남은 것을 다 받은 뒤에. 목차 · 등장인물은 처음부터 다 보여요(로그의 머리).
 */

import Link from "@/components/common/Link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ButtonLink } from "@/components/common/Button";
import { Icon } from "@/components/icons/Icon";
import { Dialog } from "@/components/common/Dialog";
import { DoorGate } from "@/components/common/Gate";
import { PasswordDialog } from "@/components/common/PasswordDialog";
import { useTheme } from "@/components/shell/ThemeProvider";
import { isOk } from "@/lib/auth/can";
import { get_log, get_post, type BoardItem, type LogDetail, type PostDetail } from "@/lib/data";
import { hoursText } from "@/lib/data/log";
import { postTargetOf } from "@/lib/data/targets";
import { readSession } from "@/lib/data/trpg";
import { useCan, useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { gradeColors, luminance } from "@/lib/log/colors";
import { logTypeVars } from "@/lib/log/type";
import { ROUTES } from "@/lib/routes";
import { useDocTitle } from "@/lib/shell/title";
import { useNarrow } from "@/lib/shell/useNarrow";
import { FROM_LABEL, VIEW } from "@/lib/text/log";
import { LogItems } from "./LogItems";
import { CastList, FindBox, TocList } from "./LogSide";
import { useLogItems } from "./useLogItems";
import { useLogParts } from "./useLogParts";
import s from "./logView.module.css";
import { scrollMotion } from "@/lib/shell/motion";

export function LogViewPage({ board, postId }: { board: BoardItem; postId: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const refresh = useRefreshDoors();
  const pq = useDoor<PostDetail>("get_post", [postId], () => get_post(postId));
  const lq = useDoor<LogDetail>("get_log", [postId], () => get_log(postId));
  const post = pq.data?.ok && pq.data.data.board_id === board.id && pq.data.data.kind === "session" ? pq.data.data : null;
  useDocTitle(post ? `${VIEW.title} · ${post.title}` : null);
  if (!pq.data || (post && !lq.data)) return null;
  if (pq.data.ok === false && pq.data.error === "locked") {
    return (
      <main className={s.page}>
        <PasswordDialog open postId={postId} onClose={() => router.push(ROUTES.board(board.id))} onOpened={() => void refresh()} />
      </main>
    );
  }
  if (!post || !lq.data?.ok) {
    const err = pq.data.ok ? "notfound" : pq.data.error === "forbidden" ? "forbidden" : "notfound";
    return (
      <main>
        <DoorGate error={err} next={pathname ?? ROUTES.sessionLog(board.id, postId)} />
      </main>
    );
  }
  return <LogReader key={`${post.id}:${lq.data.data.rev}`} board={board} post={post} log={lq.data.data} />;
}

function useCurrentChapter(ids: string[]): string | null {
  const [cur, setCur] = useState<string | null>(null);
  useEffect(() => {
    let raf = 0;
    const on = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        let c: string | null = null;
        for (const id of ids) {
          const el = document.getElementById(id);
          if (el && el.getBoundingClientRect().top <= 140) c = id;
        }
        setCur(c);
        const bar = document.getElementById("log-progress");
        const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        if (bar) bar.style.width = `${Math.min(100, (window.scrollY / max) * 100).toFixed(1)}%`;
      });
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => {
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [ids]);
  return cur;
}

function LogReader({ board, post, log }: { board: BoardItem; post: PostDetail; log: LogDetail }) {
  const narrow = useNarrow();
  const ask = useCan();
  const { colors: tc } = useTheme();
  const canEdit = isOk(ask("post.edit", postTargetOf(post, board)));
  const sess = readSession(post.data);
  const view = log.view;
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [hitI, setHitI] = useState(-1);
  const [sheet, setSheet] = useState(false);
  const [tools, setTools] = useState(true);
  const [sideOpen, setSideOpen] = useState(true);
  const parts = useLogParts(post.id, log, view.chat);
  const { items, hits } = useLogItems(parts.lines, log.speakers, view, q);
  // 목차는 로그의 머리에서(아직 안 받은 장도 보여요 — 누르면 그 장까지 받아요)
  const chapters = useMemo(() => log.toc.map((t) => ({ id: `lc-${t.ord}`, title: t.title, n: t.n })), [log.toc]);
  const chapIds = useMemo(() => chapters.map((c) => c.id), [chapters]);
  // 받은 뒤에 갈 곳(장 · 찾은 곳 · 맨 아래) — 그려진 다음에 옮겨요
  const [pendingGo, setPendingGo] = useState<string | null>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const cur = useCurrentChapter(chapIds);
  const total = sess.dates.reduce((a, d) => a + d.min, 0);
  const daysText = VIEW.days(sess.dates.length, sess.dates.map((d) => d.d.slice(5).replace("-", ".")).join(" / "));
  const from = log.from ? FROM_LABEL[log.from] : null;
  const colors = gradeColors(view.dice_color, tc?.ac ?? "#c4553f", tc?.bg ?? "#ebe6dd");
  const dark = luminance(tc?.bg ?? "#ebe6dd") < 0.3;
  const colStyle = logTypeVars(view) as CSSProperties;
  // 제목도 로그 글꼴을 따라가요(확정 2026-12-04 — 글꼴은 전부 설정대로)
  const rootStyle = { "--r-ex": colors.ex, "--r-hd": colors.hd, "--r-ok": colors.ok, "--r-fb": colors.fb, "--lt-font": (colStyle as Record<string, string>)["--lt-font"] } as CSSProperties;
  const toolsRef = useRef<HTMLDivElement>(null);

  const goTo = useCallback((id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ block: "start", behavior: scrollMotion() });
  }, []);
  const goEnd = (top: boolean) => {
    if (!top && !parts.complete) {
      void parts.all().then(() => setPendingGo("end"));
      return;
    }
    window.scrollTo({ top: top ? 0 : document.documentElement.scrollHeight, behavior: scrollMotion() });
  };
  const goChapter = (id: string) => {
    if (document.getElementById(id)) return goTo(id);
    const ord = Number(id.slice(3));
    void parts.upTo(ord).then(() => setPendingGo(id));
  };
  // 찾기는 남은 묶음을 다 받은 뒤에(24 문서 8장 ⑤)
  const { complete, all: loadAll, more: loadMore } = parts;
  useEffect(() => {
    if (q.trim() && !complete) void loadAll();
  }, [q, complete, loadAll]);
  // 받은 줄이 그려진 다음에 옮겨요
  useEffect(() => {
    if (!pendingGo) return;
    const raf = requestAnimationFrame(() => {
      if (pendingGo === "end") window.scrollTo({ top: document.documentElement.scrollHeight, behavior: scrollMotion() });
      else goTo(pendingGo);
      setPendingGo(null);
    });
    return () => cancelAnimationFrame(raf);
  }, [pendingGo, items, goTo]);
  // 아래 끝이 가까워지면 다음 묶음
  useEffect(() => {
    const el = moreRef.current;
    if (!el || complete || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && void loadMore(), { rootMargin: "1200px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [complete, loadMore, items.length]);

  const nextHit = () => {
    if (!hits.length) return;
    const i = (hitI + 1) % hits.length;
    setHitI(i);
    const id = hits[i]!;
    if (id.startsWith("lf-")) setOpen((o) => ({ ...o, [id]: true }));
    setSheet(false);
    requestAnimationFrame(() => goTo(id));
  };
  const book = ROUTES.sessionLogBook(board.id, post.id);
  const empty = log.total === 0 && log.lines.length === 0;

  const side = (
    <>
      <FindBox q={q} onQ={(v) => (setQ(v), setHitI(-1))} onNext={nextHit} hits={hits.length} />
      <TocList chapters={chapters} current={cur} onGo={(id) => (setSheet(false), requestAnimationFrame(() => goChapter(id)))} />
      <CastList speakers={log.speakers} />
    </>
  );

  return (
    <main className={s.page} style={rootStyle} data-dark={dark || undefined} data-testid="log-view">
      <header className={s.hd}>
        <div className={s.hdMain}>
          <Link className={s.bk} href={ROUTES.board(board.id)}>
            {VIEW.back}
          </Link>
          <h1>{post.title}</h1>
          <div className={s.src}>
            {sess.rule ? <b>{sess.rule}</b> : null}
            {from ? <span>{`${sess.rule ? " · " : ""}${from.src} · ${from.fmt}`}</span> : null}
          </div>
        </div>
        {(!narrow || tools) && (
          <div className={s.meta}>
            <div className={s.mt}>
              <small>{VIEW.playTime}</small>
              <b>{hoursText(total)}</b>
              <span>{daysText}</span>
            </div>
            {!narrow && canEdit && (
              <div className={s.hbtn}>
                <Link href={ROUTES.sessionLogImport(board.id, post.id)}>{VIEW.fix}</Link>
                <Link href={book} data-pri>
                  {VIEW.book}
                </Link>
              </div>
            )}
          </div>
        )}
      </header>

      {narrow && (
        <div className={s.mtools} ref={toolsRef}>
          <div className={s.mrow}>
            {tools ? (
              <>
                <button type="button" onClick={() => setSheet(true)}>
                  {VIEW.tocFind}
                </button>
                {canEdit && <Link href={ROUTES.sessionLogImport(board.id, post.id)}>{VIEW.fix}</Link>}
                {canEdit && <Link href={book}>{VIEW.bookShort}</Link>}
              </>
            ) : (
              <span className={s.msum}>
                <span>{VIEW.playTime}</span>
                <b>{hoursText(total)}</b>
              </span>
            )}
            <button type="button" className={s.mfold} aria-expanded={tools} aria-label={tools ? VIEW.toolsClose : VIEW.toolsOpen} onClick={() => setTools((t) => !t)}>
              {tools ? "▴" : "▾"}
            </button>
          </div>
          <div className={s.prog} aria-hidden>
            <i id="log-progress" />
          </div>
        </div>
      )}

      <div className={s.body}>
        {!narrow &&
          (sideOpen ? (
            <aside className={s.toc} aria-label={VIEW.sheet} data-testid="log-side">
              <button type="button" className={s.sideBtn} onClick={() => setSideOpen(false)} aria-expanded>
                <Icon name="chevronLeft" size={14} />
                {VIEW.sideClose}
              </button>
              {side}
            </aside>
          ) : (
            <div className={s.rail}>
              <button type="button" className={s.railBtn} onClick={() => setSideOpen(true)} aria-expanded={false} aria-label={VIEW.sideOpen} title={VIEW.sideOpen}>
                <Icon name="chevronRight" size={16} />
              </button>
            </div>
          ))}
        <div className={s.scr}>
          {!narrow && (
            <div className={s.prog} aria-hidden>
              <i id="log-progress" />
            </div>
          )}
          <div className={s.col} data-dice={view.dice} style={colStyle} data-testid="log-col">
            {empty ? (
              <div className={s.empty}>
                <p>{VIEW.noLog}</p>
                {canEdit && (
                  <>
                    <p className={s.note}>{VIEW.noLogWriter}</p>
                    <ButtonLink href={ROUTES.sessionLogImport(board.id, post.id)} tone="solid">
                      {VIEW.importNow}
                    </ButtonLink>
                  </>
                )}
              </div>
            ) : (
              <>
                <LogItems items={items} mode={view.mode} open={open} onFold={(id) => setOpen((o) => ({ ...o, [id]: !o[id] }))} />
                {!parts.complete && (
                  <div ref={moreRef} className={s.more} aria-busy={parts.busy || undefined} data-testid="log-more">
                    {parts.failed ? (
                      <>
                        <span>{VIEW.moreFail}</span>
                        <button type="button" onClick={() => void parts.more()}>
                          {VIEW.moreRetry}
                        </button>
                      </>
                    ) : (
                      <span>{VIEW.moreLoading}</span>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {!empty && (
        <nav className={s.jump} aria-label={`${VIEW.top} · ${VIEW.bottom}`}>
          <button type="button" onClick={() => goEnd(true)} aria-label={VIEW.top} title={VIEW.top}>
            <Icon name="arrowUp" size={18} />
          </button>
          <button type="button" onClick={() => goEnd(false)} aria-label={VIEW.bottom} title={VIEW.bottom}>
            <Icon name="arrowDown" size={18} />
          </button>
        </nav>
      )}

      <Dialog open={sheet} onClose={() => setSheet(false)} title={VIEW.sheet}>
        <div className={s.sheetBody}>{side}</div>
      </Dialog>
    </main>
  );
}
