"use client";

/**
 * PDF 만들기 창(F15 · 시안 9-7 dlg) — 오류가 있으면 "먼저 확인해 주세요"([돌아가서 고치기] [그래도 만들기]) → 만드는 중(진행 막대 · [그만두기]) →
 * 다 만든 책(파일마다 [내려받기] · 여럿이면 [모두 내려받기 (zip)] · [닫기]).
 * 책이 이 기기의 끝(BOOK_MAKE — 쪽마다 메모리가 들어요 · B9)보다 길면: 권 하나가 넘으면 [권 나누기]를 먼저 · 권들의 합이 넘으면 권을 하나씩 골라 만들어요.
 * **이 기기 안에서 만들어요** — 로그 · 사진 · 글꼴을 어디에도 보내지 않아요. 만든 파일은 이 창을 닫으면 지워져요(blob: 주소를 돌려줌).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import type { CheckRow } from "@/lib/book/checks";
import { coverBg, pieceBox, type CoverGeo } from "@/lib/book/cover";
import { BOOK_FAMILY, faceRules, SANS_FAMILY, type CustomFont } from "@/lib/book/fonts";
import { cropForPdf } from "@/lib/book/images";
import { makeCap, makeWay, pickItems } from "@/lib/book/makeCap";
import { outFiles, type BookPlan, type OutFile } from "@/lib/book/plan";
import type { BookSettings, CoverState, PieceKey } from "@/lib/book/settings";
import { sheetsFor } from "@/lib/book/sheets";
import type { Measure } from "@/lib/book/types";
import { makeZip, safeZipName } from "@/lib/media/zip";
import { BOOK_SPLIT } from "@/lib/config/limits";
import { MAKE, TEXT } from "@/lib/text/book";
import { sizeText } from "@/lib/text/media";
import s from "./book.module.css";

type Made = { name: string; url: string; bytes: Uint8Array; meta: string; pages: number };
type Pick = ReturnType<typeof pickItems>[number];
type Phase =
  | { k: "idle" }
  | { k: "err"; sample: boolean }
  | { k: "big"; pages: number; cap: number }
  | { k: "pick"; items: Pick[]; cap: number }
  | { k: "prog"; sample: boolean; what: string; pct: number }
  | { k: "done"; sample: boolean; files: Made[]; picked: boolean };

const f1 = (v: number) => String(Math.round(v * 10) / 10);

export type MakeInput = { plan: BookPlan; s: BookSettings; cover: CoverState; geo: CoverGeo; measure: Measure; custom: CustomFont | null; sampleN: number; errors: CheckRow[] };

function download(url: string, name: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function useMaker(get: () => MakeInput) {
  const [phase, setPhase] = useState<Phase>({ k: "idle" });
  const abort = useRef<AbortController | null>(null);
  const urls = useRef<string[]>([]);
  const toast = useToast();

  const clear = useCallback(() => {
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current = [];
  }, []);
  useEffect(() => () => {
    abort.current?.abort();
    clear();
  }, [clear]);

  /** only = 만들 파일의 차례(하나씩 고를 때) — 없으면 다 */
  const run = useCallback(
    async (sample: boolean, only?: readonly number[]) => {
      const inp = get();
      const { plan, s: st, cover, geo, measure, custom } = inp;
      clear();
      setPhase({ k: "idle" }); // 앞에 만든 파일(바이트)을 먼저 놓아 메모리를 비워요
      const ctrl = new AbortController();
      abort.current = ctrl;
      setPhase({ k: "prog", sample, what: MAKE.steps.fonts, pct: 0 });
      try {
        const { makePdf } = await import("@/lib/book/pdf");
        const sans = faceRules(SANS_FAMILY);
        const rules = st.font === "custom" && custom ? null : faceRules(BOOK_FAMILY[st.font === "custom" ? "gowun-batang" : st.font]);
        if (!sans.length || (rules && !rules.length)) throw new Error("fonts");
        const body = rules ? { rules } : { custom: custom! };
        const allFiles: OutFile[] = outFiles(plan, st, cover.title, sample ? inp.sampleN : null);
        const files = only ? allFiles.filter((_, i) => only.includes(i)) : allFiles;
        // 표지 사진(이번에 쓰는 것만) — 칸에 보이는 부분만 잘라 둬요
        const spread = st.cov_mode === "sep" && st.cov_shape === "spread";
        const needCover = files.some((f) => f.kind.startsWith("cover")) || (!sample && st.cov_mode === "merge" && files.some((f) => f.kind === "interior"));
        const images: Record<string, { bytes: Uint8Array; png: boolean }> = {};
        if (needCover) {
          setPhase({ k: "prog", sample, what: MAKE.steps.cover, pct: 2 });
          for (const k of (spread ? ["f", "b", "s", "w"] : ["f", "b"]) as PieceKey[]) {
            const p = cover.pieces[k];
            if (!p.img) continue;
            const box = pieceBox(k, cover, geo, 0, spread);
            images[k] = { bytes: await cropForPdf(p.img, box, p.zoom, p.x, p.y, geo.bw, coverBg(cover, geo)), png: false };
          }
        }
        // 쪽 그림은 파일마다 그때 만들어요(한꺼번에 다 만들어 두면 메모리를 많이 먹어요 · B9)
        const totalPages = files.reduce((a, f) => a + f.pages, 0) || 1;
        let donePages = 0;
        const made: Made[] = [];
        for (let i = 0; i < files.length; i++) {
          const f = files[i]!;
          const sheets = sheetsFor(f, plan, st, cover, geo, measure);
          const per = f.pages / Math.max(1, sheets.length);
          const bytes = await makePdf({
            sheets,
            bleed: st.bleed,
            marks: st.marks,
            title: cover.title || " ",
            fonts: { body, sans: { rules: sans } },
            images,
            signal: ctrl.signal,
            onPage: (d) => setPhase({ k: "prog", sample, what: f.kind.startsWith("cover") ? MAKE.steps.cover : MAKE.steps.pages, pct: Math.min(99, Math.round(((donePages + d * per) / totalPages) * 100)) }),
          });
          donePages += f.pages;
          const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
          urls.current.push(url);
          const size = sizeText(bytes.length);
          const color = st.color === "bw" ? TEXT.colors.bw : TEXT.colors.color;
          const meta = f.kind === "cover"
            ? MAKE.metaCover(`표지 펼침 ${f1(plan.covW + 2 * st.bleed)}×${f1(plan.H + 2 * st.bleed)}mm`, size)
            : f.kind.startsWith("cover-")
              ? MAKE.metaCover(`${f1(plan.W + 2 * st.bleed)}×${f1(plan.H + 2 * st.bleed)}mm`, size)
              : MAKE.meta(f.pages, size, `${f1(plan.W)}×${f1(plan.H)}mm`, color, st.out === "spread" ? " · 스프레드" : " · 낱장");
          made.push({ name: f.name, url, bytes, meta, pages: f.pages });
        }
        setPhase({ k: "done", sample, files: made, picked: !!only });
      } catch (e) {
        const aborted = (e as { name?: string })?.name === "AbortError";
        setPhase({ k: "idle" });
        toast.show(aborted ? MAKE.stopped : MAKE.failed);
      } finally {
        abort.current = null;
      }
    },
    [get, clear, toast],
  );

  /** 오류를 본 뒤 — 이 기기에서 한 번에 만들 수 있는 길이인지 보고 만들어요(샘플은 늘 짧아요) */
  const proceed = useCallback(
    (sample: boolean) => {
      if (sample) return void run(true);
      const { plan, s: st, cover } = get();
      const files = outFiles(plan, st, cover.title, null);
      const cap = makeCap();
      const way = makeWay(files, cap);
      clear();
      if (way.k === "big") setPhase(way);
      else if (way.k === "pick") setPhase({ k: "pick", items: pickItems(files), cap });
      else void run(false);
    },
    [get, run, clear],
  );

  /** [PDF 내보내기] · [샘플] — 오류가 있으면 먼저 묻기 */
  const start = useCallback(
    (sample: boolean) => {
      if (get().errors.length) setPhase({ k: "err", sample });
      else proceed(sample);
    },
    [get, proceed],
  );

  return { phase, setPhase, start, proceed, run, stop: () => abort.current?.abort(), clear };
}

/** [권 나누기 켜기]로 고를 한 권 최대 쪽(지금 값이 끝 안이면 그대로 · 아니면 끝 아래에서 가장 큰 값) */
export function splitPages(cur: number, cap: number): number {
  if (cur <= cap) return cur;
  const top = Math.min(cap, BOOK_SPLIT.max);
  return Math.max(BOOK_SPLIT.min, top - ((top - BOOK_SPLIT.min) % BOOK_SPLIT.step));
}

export function MakeDialog({
  maker,
  errors,
  spineMm,
  split,
  onSplit,
}: {
  maker: ReturnType<typeof useMaker>;
  errors: CheckRow[];
  spineMm: string | null;
  /** 지금 권 나누기(켜짐 · 한 권 최대 쪽) */
  split: { on: boolean; maxP: number };
  onSplit: (maxP: number) => void;
}) {
  const { phase } = maker;
  const close = () => {
    maker.setPhase({ k: "idle" });
    maker.clear();
  };
  if (phase.k === "idle") return null;
  if (phase.k === "err")
    return (
      <Dialog
        open
        alert
        onClose={close}
        title={MAKE.errTitle}
        testId="book-err"
        footer={
          <>
            <Button onClick={close}>{MAKE.goBack}</Button>
            <Button tone="solid" onClick={() => maker.proceed(phase.sample)}>
              {MAKE.goOn}
            </Button>
          </>
        }
      >
        <ul className={s.errList}>
          {errors.map((e, i) => (
            <li key={i}>
              <b>{e.t}</b>
              <br />
              {e.d}
            </li>
          ))}
        </ul>
        <p className={s.help}>{MAKE.errNote}</p>
      </Dialog>
    );
  if (phase.k === "big") {
    const canSplit = !split.on || split.maxP > phase.cap;
    const n = splitPages(split.maxP, phase.cap);
    return (
      <Dialog
        open
        alert
        onClose={close}
        title={MAKE.bigTitle}
        testId="book-big"
        footer={
          <>
            <Button onClick={close}>{MAKE.close}</Button>
            {canSplit && (
              <Button
                tone="solid"
                onClick={() => {
                  onSplit(n);
                  close();
                }}
              >
                {MAKE.bigSplit(n)}
              </Button>
            )}
          </>
        }
      >
        <p>{MAKE.bigBody(phase.pages, phase.cap)}</p>
        <p className={s.help}>{canSplit ? MAKE.bigSplitNote : MAKE.bigLong}</p>
      </Dialog>
    );
  }
  if (phase.k === "pick")
    return (
      <Dialog open onClose={close} title={MAKE.pickTitle} testId="book-pick" footer={<Button onClick={close}>{MAKE.close}</Button>}>
        <p className={s.help}>{MAKE.pickBody(phase.cap)}</p>
        <ul className={s.files}>
          {phase.items.map((it) => (
            <li key={it.label}>
              <div>
                <b>{it.label}</b>
                <span>{it.cover ? MAKE.pickCover : MAKE.pickPages(it.pages)}</span>
              </div>
              <Button onClick={() => void maker.run(false, it.idx)}>{MAKE.pickMake}</Button>
            </li>
          ))}
        </ul>
      </Dialog>
    );
  if (phase.k === "prog")
    return (
      <Dialog open keepOnOutside onClose={() => maker.stop()} title={MAKE.progTitle} testId="book-prog" footer={<Button onClick={() => maker.stop()}>{MAKE.stop}</Button>}>
        <div className={s.bar} role="progressbar" aria-valuenow={phase.pct} aria-valuemin={0} aria-valuemax={100} aria-label={MAKE.progTitle}>
          <i style={{ width: `${phase.pct}%` }} />
        </div>
        <p className={s.help}>{MAKE.prog(phase.what, phase.pct)}</p>
        <p className={s.help}>{MAKE.progNote}</p>
      </Dialog>
    );
  const many = phase.files.length > 1;
  return (
    <Dialog
      open
      onClose={close}
      title={phase.sample ? MAKE.doneSample(phase.files[0]?.pages ?? 0) : MAKE.doneTitle}
      testId="book-done"
      footer={
        <>
          {phase.picked && <Button onClick={() => maker.proceed(false)}>{MAKE.pickMore}</Button>}
          {many && (
            <Button
              onClick={() => {
                const zip = makeZip(phase.files.map((f) => ({ name: safeZipName(f.name), data: f.bytes })));
                const url = URL.createObjectURL(new Blob([zip as BlobPart], { type: "application/zip" }));
                download(url, `${phase.files[0]!.name.replace(/_[^_]*\.pdf$/, "")}.zip`);
                setTimeout(() => URL.revokeObjectURL(url), 60000);
              }}
            >
              {MAKE.dlAll}
            </Button>
          )}
          <Button tone="solid" onClick={close}>
            {MAKE.close}
          </Button>
        </>
      }
    >
      <ul className={s.files} data-testid="book-files">
        {phase.files.map((f) => (
          <li key={f.name}>
            <div>
              <b>{f.name}</b>
              <span>{f.meta}</span>
            </div>
            <a className={s.pb} href={f.url} download={f.name} data-testid="book-dl">
              {MAKE.dl}
            </a>
          </li>
        ))}
      </ul>
      <p className={s.help}>{phase.sample ? MAKE.noteSample : MAKE.noteFull + (spineMm ? MAKE.noteSpine(spineMm) : "")}</p>
    </Dialog>
  );
}
