"use client";

/**
 * 로그 가져오기 · 로그 편집(F14 · 시안 9-5 PC · 9-6 폰 · D4 4-7) — 주소 `/b/<게시판>/<세션>/log/import`.
 *
 * - 누가: **그 세션을 쓴 사람만**(post.edit — D7 E14). 못 읽거나 남의 세션이면 "글을 찾을 수 없어요"(문도 거절해요).
 * - 로그가 없으면 새로 가져오기(1단계부터) · 있으면 로그 편집(3 · 4단계 — [처음부터 다시 가져오기]로 새 파일).
 * - 새로 가져올 때 〈처음 보일 모습〉의 글 모양은 내가 이 게시판에 기억해 둔 것으로 시작해요(log_style_mine — 본인 것만).
 * - 위 단계 표시를 눌러 오가요(파일이 있어야 2단계부터). 오른쪽 요약은 모든 단계에(폰은 단계 아래).
 * - [가져오기 끝내기] → 얼굴 그림 올리기 → 줄 나눠 보내기 → 로그 보기로 가서 〈로그를 가져왔어요〉.
 * - 고른 파일 · 고친 것은 이 화면에만 있어서, 무언가 있으면 [취소] · [← TRPG 세션 목록]이 한 번 물어요.
 */

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { DoorGate } from "@/components/common/Gate";
import { toastAfterNav } from "@/components/common/toast/afterNav";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { isOk } from "@/lib/auth/can";
import { LOG_LIMITS, SESSION_LIMITS } from "@/lib/config/limits";
import { loadWholeLog } from "../loadWhole";
import { get_post, log_speakers_known, log_style_mine, type BoardItem, type LogDetail, type PostDetail } from "@/lib/data";
import type { LogSpeaker, LogType } from "@/lib/data/log";
import { postTargetOf } from "@/lib/data/targets";
import { useCan, useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { finalLines } from "@/lib/log/build";
import { reachOf } from "@/lib/media/reach";
import { ROUTES } from "@/lib/routes";
import { useDocTitle } from "@/lib/shell/title";
import { IMPORT, S1, VIEW } from "@/lib/text/log";
import { ImportSummary } from "./ImportSummary";
import { sendLog } from "./send";
import { StepCast } from "./StepCast";
import { StepFiles } from "./StepFiles";
import { StepLines } from "./StepLines";
import { StepTabs } from "./StepTabs";
import { useImport, type Step } from "./useImport";
import s from "./import.module.css";

export function LogImportPage({ board, postId }: { board: BoardItem; postId: string }) {
  const pathname = usePathname();
  const ask = useCan();
  const pq = useDoor<PostDetail>("get_post", [postId], () => get_post(postId));
  const post = pq.data?.ok && pq.data.data.board_id === board.id && pq.data.data.kind === "session" ? pq.data.data : null;
  const editable = !!post && isOk(ask("post.edit", postTargetOf(post, board)));
  const lq = useDoor<LogDetail>("get_log", [postId, "whole"], () => loadWholeLog(postId), editable); // 줄이 다 있어야 해서 나눠 받아 하나로(백엔드 B9)
  const kq = useDoor<LogSpeaker[]>("log_speakers_known", [board.id], () => log_speakers_known(board.id), editable);
  const mq = useDoor<LogType | null>("log_style_mine", [board.id], () => log_style_mine(board.id), editable);
  useDocTitle(post && editable ? `${IMPORT.title} · ${post.title}` : null);
  if (!pq.data) return null;
  if (!post || !editable) {
    const err = pq.data.ok ? "notfound" : pq.data.error === "forbidden" ? "forbidden" : "notfound";
    return (
      <main>
        <DoorGate error={err} next={pathname ?? ROUTES.sessionLogImport(board.id, postId)} />
      </main>
    );
  }
  if (!lq.data || !kq.data || !mq.data) return null;
  const log = lq.data.ok ? lq.data.data : null;
  const known = kq.data.ok ? kq.data.data : [];
  const memory = mq.data.ok ? mq.data.data : null;
  return <Importer key={post.id} board={board} post={post} log={log} known={known} memory={memory} />;
}

type Loaded = { board: BoardItem; post: PostDetail; log: LogDetail | null; known: LogSpeaker[]; memory: LogType | null };

function Importer(p: Loaded) {
  const [mode, setMode] = useState<"new" | "fix">(p.log && p.log.lines.length ? "fix" : "new");
  return <ImportScreen key={mode} {...p} mode={mode} restart={() => setMode("new")} />;
}

function ImportScreen({ board, post, log, known, memory, mode, restart }: Loaded & { mode: "new" | "fix"; restart: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const guard = useSaveGuard();
  const refresh = useRefreshDoors();
  const api = useImport(mode, log, known, memory);
  const [leave, setLeave] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const fix = mode === "fix";
  const dirty = api.hasData && (!fix || Object.keys(api.edits.del).length + Object.keys(api.edits.merge).length + Object.keys(api.edits.text).length > 0);
  const go = (to: string) => (dirty ? setLeave(to) : router.push(to));
  const locked = (n: Step) => fix && n < 3;
  const canGo = (n: Step) => !locked(n) && (n === 1 || api.hasData);
  const next = () => api.setStep(Math.min(4, api.step + 1) as Step);
  const prev = () => api.setStep(Math.max(fix ? 3 : 1, api.step - 1) as Step);

  const finish = async () => {
    const lines = finalLines(api.rows);
    if (!lines.length || api.tooLong) return;
    const dates = api.fill
      ? api.days
          .filter((d) => d.min >= 1)
          .map((d) => ({ d: d.d, min: Math.min(SESSION_LIMITS.dayMin, d.min) }))
          .slice(0, SESSION_LIMITS.dates)
      : null;
    setBusy("…");
    const res = await guard(() =>
      sendLog({
        postId: post.id,
        lines,
        speakers: api.speakers,
        remember: api.rememberNames,
        forget: api.forgetNames,
        view: api.view,
        from: api.from,
        dates,
        rememberStyle: api.styleToSend,
        onProgress: (p) => setBusy(p.what === "faces" ? IMPORT.faces(p.done, p.total) : IMPORT.sending(p.done, p.total)),
      }),
    );
    setBusy(null);
    if (!res) return;
    if (!res.ok) {
      toast.show(res.error === "invalid" ? IMPORT.bad : IMPORT.failed);
      return;
    }
    await refresh();
    toastAfterNav(fix ? IMPORT.doneFix : IMPORT.done);
    router.push(ROUTES.sessionLog(board.id, post.id));
  };

  const Body = () => {
    if (api.step === 1) return <StepFiles api={api} title={post.title} />;
    if (api.step === 2) return <StepTabs api={api} />;
    if (api.step === 3) return <StepCast api={api} reach={reachOf(board.view, post.vis)} />;
    return <StepLines api={api} />;
  };

  return (
    <main className={s.page} data-testid="log-import">
      <header className={s.hd}>
        <button type="button" className={s.bk} onClick={() => go(ROUTES.board(board.id))}>
          {VIEW.back}
        </button>
        <h1>
          {fix ? IMPORT.fixTitle : IMPORT.title}
          <span className={s.hdSess}> · {post.title}</span>
        </h1>
        <p>{fix ? IMPORT.fixLead : IMPORT.lead}</p>
        {fix && (
          <Button onClick={restart} className={s.restart}>
            {IMPORT.restart}
          </Button>
        )}
      </header>
      <nav className={s.stp} aria-label={fix ? IMPORT.fixTitle : IMPORT.title}>
        {IMPORT.steps.map((t, i) => {
          const n = (i + 1) as Step;
          const on = api.step === n;
          const done = api.step > n;
          return (
            <button
              key={t}
              type="button"
              data-on={on || undefined}
              data-done={done || undefined}
              aria-current={on ? "step" : undefined}
              aria-disabled={!canGo(n) || undefined}
              title={locked(n) ? IMPORT.stepLocked : undefined}
              aria-label={`${n}단계 · ${t}`}
              onClick={() => canGo(n) && api.setStep(n)}
            >
              <i>{done ? "✓" : n}</i>
              <em className={s.tl}>{t}</em>
            </button>
          );
        })}
      </nav>
      <div className={s.body}>
        <section className={s.main} aria-live="polite">
          {api.tooLong && (
            <div className={s.bad} role="alert" data-testid="import-too-long">
              <p>{S1.tooLong(api.kept.length, LOG_LIMITS.lines)}</p>
            </div>
          )}
          {Body()}
        </section>
        <ImportSummary api={api} />
      </div>
      <footer className={s.ft}>
        <Button onClick={() => go(ROUTES.post(board.id, post.id))}>{IMPORT.cancel}</Button>
        <span className={s.sp}>{busy ?? ""}</span>
        {api.step > (fix ? 3 : 1) && <Button onClick={prev}>{IMPORT.prev}</Button>}
        {api.step < 4 ? (
          <Button tone="solid" onClick={next} disabled={!api.hasData}>
            {IMPORT.next}
          </Button>
        ) : (
          <Button tone="solid" onClick={() => void finish()} disabled={!!busy || !api.kept.length || api.tooLong}>
            {fix ? IMPORT.finishFix : IMPORT.finish}
          </Button>
        )}
      </footer>
      <Dialog
        open={leave !== null}
        onClose={() => setLeave(null)}
        title={IMPORT.leaveAsk}
        footer={
          <>
            <Button onClick={() => setLeave(null)}>{IMPORT.leaveNo}</Button>
            <Button tone="danger" onClick={() => leave && router.push(leave)}>
              {IMPORT.leaveYes}
            </Button>
          </>
        }
      >
        <p>{IMPORT.leaveNote}</p>
      </Dialog>
    </main>
  );
}
