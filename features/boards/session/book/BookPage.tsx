"use client";

/**
 * 리플레이북 PDF 내보내기(F15 · 시안 9-7 PC · 9-8 폰 · D4 4-7) — 주소 `/b/<게시판>/<세션>/log/book`.
 *
 * - 누가: **그 세션을 쓴 사람만**(post.edit — D4 4-7 "그 세션을 고칠 수 있는 사람에게만" · D2 4-2). 못 읽거나 남의 세션이면 "글을 찾을 수 없어요".
 * - 위 번호 탭 넷(1 판형 · 여백 / 2 글 · 색 / 3 장 · 표지 / 4 내보내기) · 가운데 미리보기 · 오른쪽 책 정보 + 점검표 · 아래 [취소] · 쪽 수 · [샘플] · [PDF 내보내기].
 *   폰은 번호 탭 → 미리보기(위에 붙어 따라옴 · 접기) → 설정 → 점검표 → 아래 [샘플] · [PDF 내보내기].
 * - **PDF는 이 기기 안에서 만들어요**(lib/book/pdf.ts — [PDF 내보내기]를 누를 때만 불러와요). 미리보기와 PDF는 같은 쪽 나누기를 써요.
 * - 책 글꼴 셋(본명조 · 나눔명조 · 고운돋움)의 글꼴 규칙은 이 화면에서만 불러와요(이 파일이 따로 불리는 덩어리 — SessionLog의 dynamic).
 */

import "@fontsource/noto-serif-kr/400.css";
import "@fontsource/noto-serif-kr/700.css";
import "@fontsource/nanum-myeongjo/400.css";
import "@fontsource/nanum-myeongjo/700.css";
import "@fontsource/gowun-dodum/400.css";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, ButtonLink } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { DoorGate } from "@/components/common/Gate";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { useTheme } from "@/components/shell/ThemeProvider";
import { isOk } from "@/lib/auth/can";
import type { CoverImage } from "@/lib/book/settings";
import { loadWholeLog } from "../log/loadWhole";
import { get_post, type BoardItem, type LogDetail, type PostDetail } from "@/lib/data";
import { postTargetOf } from "@/lib/data/targets";
import { readSession } from "@/lib/data/trpg";
import { useCan, useDoor } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { useDocTitle } from "@/lib/shell/title";
import { useNarrow } from "@/lib/shell/useNarrow";
import { BOOK } from "@/lib/text/book";
import { FROM_LABEL } from "@/lib/text/log";
import { Aside } from "./Aside";
import { MakeDialog, useMaker, type MakeInput } from "./MakeDialog";
import { Stage } from "./Stage";
import { TabCover } from "./TabCover";
import { TabExport } from "./TabExport";
import { TabSize } from "./TabSize";
import { TabText } from "./TabText";
import { useBook, type Tab } from "./useBook";
import { useBookPlan } from "./useBookPlan";
import s from "./book.module.css";

export function BookPage({ board, postId }: { board: BoardItem; postId: string }) {
  const pathname = usePathname();
  const ask = useCan();
  const pq = useDoor<PostDetail>("get_post", [postId], () => get_post(postId));
  const post = pq.data?.ok && pq.data.data.board_id === board.id && pq.data.data.kind === "session" ? pq.data.data : null;
  const editable = !!post && isOk(ask("post.edit", postTargetOf(post, board)));
  const lq = useDoor<LogDetail>("get_log", [postId, "whole"], () => loadWholeLog(postId), editable); // 줄이 다 있어야 해서 나눠 받아 하나로(백엔드 B9)
  useDocTitle(post && editable ? `${BOOK.title} · ${post.title}` : null);
  if (!pq.data) return null;
  if (!post || !editable) {
    const err = pq.data.ok ? "notfound" : pq.data.error === "forbidden" ? "forbidden" : "notfound";
    return (
      <main>
        <DoorGate error={err} next={pathname ?? ROUTES.sessionLogBook(board.id, postId)} />
      </main>
    );
  }
  if (!lq.data) return null;
  const log = lq.data.ok ? lq.data.data : null;
  if (!log || !log.lines.length) {
    return (
      <main className={s.page} data-testid="book-empty">
        <div className={s.empty}>
          <h1>{BOOK.noLog}</h1>
          <p>{BOOK.noLogSub}</p>
          <ButtonLink href={ROUTES.sessionLogImport(board.id, post.id)} tone="solid">
            {BOOK.toImport}
          </ButtonLink>
        </div>
      </main>
    );
  }
  return <BookMaker key={post.id} board={board} post={post} log={log} />;
}

function BookMaker({ board, post, log }: { board: BoardItem; post: PostDetail; log: LogDetail }) {
  const router = useRouter();
  const narrow = useNarrow();
  const { colors } = useTheme();
  const sess = readSession(post.data);
  const fromText = log.from ? `${FROM_LABEL[log.from]!.src} 로그` : "TRPG 로그";
  const copyFrom = log.from === "ccfolia" ? "코코포리아 로그 출력" : log.from === "roll20" ? "Roll20 채팅 기록" : "붙여 넣은 로그";
  const api = useBook(log, { title: post.title, sub: [sess.rule, fromText].filter(Boolean).join(" · ") });
  const pl = useBookPlan(log, api.s, api.cover, api.custom, copyFrom);
  const [fold, setFold] = useState(false);
  const [leave, setLeave] = useState(false);
  const back = ROUTES.sessionLog(board.id, post.id);
  const go = () => (api.touched ? setLeave(true) : router.push(back));

  // 세션 카드 그림(표지 사진으로 고를 수 있어요 — 그 세션을 읽을 수 있는 사람에게 문이 주는 주소)
  const card = useImageUrl(sess.card.img);
  const cardImg: CoverImage | null = card.status === "ok" ? { url: card.image.url, w: card.image.w, h: card.image.h, label: "세션 카드 그림", from: "card" } : null;

  const errors = useMemo(() => pl.checks.filter((c) => c.cls === "err"), [pl.checks]);
  const input: MakeInput = { plan: pl.plan, s: pl.settings, cover: pl.cover, geo: pl.geo, measure: pl.measure, custom: api.custom, sampleN: api.sampleN, errors };
  const latest = useRef<MakeInput>(input);
  useEffect(() => {
    latest.current = input;
  });
  const getInput = useCallback(() => latest.current, []);
  const maker = useMaker(getInput);
  const totalLbl = useMemo(() => pl.plan.volumes.map((v) => `${v.total}쪽`).join(" · "), [pl.plan]);
  const spineMm = pl.settings.cov_mode === "sep" && pl.settings.cov_shape === "spread" && pl.settings.bind === "perfect" ? `${Math.round(pl.plan.spine * 10) / 10}mm` : null;

  const tabBody = () => {
    if (api.tab === 1) return <TabSize api={api} />;
    if (api.tab === 2) return <TabText api={api} />;
    if (api.tab === 3) return <TabCover api={api} plan={pl.plan} accent={colors?.ac ?? "#c4553f"} cardImg={cardImg} />;
    return <TabExport api={api} plan={pl.plan} onSample={() => maker.start(true)} />;
  };
  const stage = <Stage api={api} plan={pl.plan} s={pl.settings} cover={pl.cover} geo={pl.geo} measure={pl.measure} ready={pl.ready} narrow={narrow} fold={fold} onFold={() => setFold((f) => !f)} />;
  const aside = <Aside api={api} plan={pl.plan} st={pl.settings} checks={pl.checks} nErr={pl.nErr} nWarn={pl.nWarn} chapters={pl.content.chapters.length} />;

  return (
    <main className={s.page} data-testid="book-page-root">
      <header className={s.hd}>
        <button type="button" className={s.bk} onClick={go}>
          {BOOK.back}
        </button>
        <h1>
          {BOOK.title}
          <span className={s.hdSess}> · {post.title}</span>
        </h1>
        <p>{narrow ? BOOK.leadM : BOOK.lead}</p>
      </header>
      <nav className={s.stp} aria-label={BOOK.title}>
        {BOOK.tabs.map((t, i) => {
          const n = (i + 1) as Tab;
          const on = api.tab === n;
          return (
            <button
              key={t}
              type="button"
              data-on={on || undefined}
              aria-current={on ? "step" : undefined}
              aria-label={`${n} · ${t}`}
              onClick={() => {
                api.setTab(n);
                if (n === 3) api.setView("cover");
                else if (api.view === "cover" && n < 3) api.setView("open");
              }}
            >
              <i>{n}</i>
              <em className={s.tl}>{t}</em>
            </button>
          );
        })}
      </nav>
      <div className={s.body}>
        {narrow ? (
          <>
            {stage}
            <section className={s.main} aria-live="polite">
              {tabBody()}
            </section>
            {aside}
          </>
        ) : (
          <>
            <section className={s.main} aria-live="polite">
              {tabBody()}
            </section>
            {stage}
            {aside}
          </>
        )}
      </div>
      <footer className={s.ft}>
        {!narrow && <Button onClick={go}>{BOOK.cancel}</Button>}
        <span className={s.sp} data-testid="book-total">
          {pl.ready ? totalLbl : ""}
        </span>
        <Button onClick={() => maker.start(true)} disabled={!pl.ready}>
          {BOOK.sample(api.sampleN)}
        </Button>
        <Button tone="solid" onClick={() => maker.start(false)} disabled={!pl.ready}>
          {BOOK.export}
        </Button>
      </footer>
      <MakeDialog maker={maker} errors={errors} spineMm={spineMm} split={{ on: pl.settings.split, maxP: pl.settings.max_p }} onSplit={(n) => api.set({ split: true, max_p: n })} />
      <Dialog
        open={leave}
        onClose={() => setLeave(false)}
        title={BOOK.leaveAsk}
        footer={
          <>
            <Button onClick={() => setLeave(false)}>{BOOK.leaveNo}</Button>
            <Button tone="danger" onClick={() => router.push(back)}>
              {BOOK.leaveYes}
            </Button>
          </>
        }
      >
        <p>{BOOK.leaveNote}</p>
      </Dialog>
    </main>
  );
}
