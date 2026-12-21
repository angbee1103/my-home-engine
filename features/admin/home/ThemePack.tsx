"use client";

/**
 * 테마 팩 가져오기 · 내보내기(F20 ② · 시안 12-1 테마 목록 아래 [테마 파일 가져오기] · ["○○" 내보내기] · D5 5-1).
 *
 * - 내보내기: 작은 창(만든 사람 · 이용 조건 · 받은 곳 — 비워도 돼요 + "올린 그림 · 글꼴 · 소리가 같이 들어가요" 확인) → [내보내기] →
 *   문 theme_export → 이 기기에서 .theme(zip)으로 묶어 내려받기. 빠진 것(앨범 사진 · 주소)이 있으면 알림.
 *   내보내는 테마 = "고치는 테마"(시안 expL). 저장하지 않은 고친 값은 안 들어가요(저장한 값으로 — 한 줄 안내).
 * - 가져오기: 파일 고르기 → 검사(lib/pack/packFile openPackFile — 크기 · zip · 겉봉 · 지문 · 진짜 내용) → 요약 창
 *   (팩 이름 · 만든 사람이 적은 글(글자로만 — 주소도 누를 수 없는 글자) · 들어 있는 것 · 빼고 가져올 것) → [가져오기] →
 *   파일을 하나씩 올림 → 문 theme_import → 새 테마 하나 + 알림(뺀 것은 이어 붙여 한 줄로).
 * 누가: theme.manage(이 탭이 그 사람에게만 보여요 · 문이 한 번 더 봐요).
 */

import { useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { CREDIT_MAX, THEME_WIDGETS_MAX } from "@/lib/config/limits";
import { theme_export, theme_import } from "@/lib/data";
import { useRefreshDoors } from "@/lib/data/useDoor";
import { buildPackFile, openPackFile, uploadPackFiles, type PackOpened } from "@/lib/pack/packFile";
import { packFileName, type PackCredit, type PackNote } from "@/lib/pack/themePack";
import { ADMIN } from "@/lib/text/admin";
import { KINDS } from "@/lib/widgets/kinds";
import { themeEditOf, useAdminDraft } from "../draft";
import { TextRow } from "./parts";
import styles from "./home.module.css";

const P = ADMIN.pack;

export function noteText(n: PackNote): string {
  if (n.kind === "widget_kind") return P.note.widget_kind(n.what);
  if (n.kind === "layout") return P.note.layout(KINDS[n.what as keyof typeof KINDS]?.label ?? n.what);
  if (n.kind === "effects") return P.note.effects(n.n);
  if (n.kind === "files") return P.note.files(n.n);
  if (n.kind === "widgets") return P.note.widgets(n.n, THEME_WIDGETS_MAX);
  return P.note.stickers(n.n);
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const EMPTY: PackCredit = { by: "", terms: "", from: "" };

export function ThemePackButtons() {
  const d = useAdminDraft();
  const toast = useToast();
  const refresh = useRefreshDoors();
  const input = useRef<HTMLInputElement | null>(null);
  const [exp, setExp] = useState(false);
  const [credit, setCredit] = useState<PackCredit>(EMPTY);
  const [busy, setBusy] = useState<string | null>(null);
  const [opened, setOpened] = useState<PackOpened | null>(null);
  const th = d.themes.find((x) => x.id === d.edId) ?? null;
  const name = th?.name ?? "";
  const unsaved = th ? JSON.stringify(d.theme(th.id)) !== JSON.stringify(themeEditOf(th)) : false;

  async function doExport() {
    if (!th) return;
    setBusy(P.making);
    try {
      const r = await theme_export(th.id);
      if (!r.ok) throw new Error("door");
      const built = await buildPackFile(r.data, credit);
      const file = packFileName(r.data.title);
      download(built.blob, file);
      setExp(false);
      setCredit(EMPTY);
      const extra = [r.data.dropped.album || r.data.dropped.urls ? P.dropped(r.data.dropped.album, r.data.dropped.urls) : "", built.missing ? P.missing(built.missing) : ""].filter(Boolean);
      toast.show([P.exported(file), ...extra].join(" · "));
    } catch {
      toast.show(P.expFail);
    } finally {
      setBusy(null);
    }
  }

  async function pick(f: File | undefined) {
    if (input.current) input.current.value = "";
    if (!f) return;
    setBusy(P.opening);
    const r = await openPackFile(f);
    setBusy(null);
    if (!r.ok) {
      toast.show(r.why === "engine" ? P.openFail.engine(r.need ?? "") : P.openFail[r.why]);
      return;
    }
    setOpened(r);
  }

  async function doImport() {
    if (!opened) return;
    setBusy(P.importing(0, opened.good.length));
    try {
      const up = await uploadPackFiles(opened.good, (n, all) => setBusy(P.importing(n, all)));
      const r = await theme_import({ data: opened.data, title: opened.manifest.title, files: up.map });
      if (!r.ok) throw new Error("door");
      await refresh();
      d.setEdId(r.data.theme.id);
      const notes = r.data.notes.map(noteText);
      if (opened.badFiles + up.failed) notes.push(P.note.files(opened.badFiles + up.failed));
      setOpened(null);
      toast.show([P.imported(r.data.theme.name), ...Array.from(new Set(notes))].join(" · "));
    } catch {
      toast.show(P.impFail);
    } finally {
      setBusy(null);
    }
  }

  const credits = opened ? ([["by", P.by], ["terms", P.terms], ["from", P.from]] as const).filter(([k]) => opened.manifest.credit[k]) : [];
  const skips = opened ? [...opened.notes.map(noteText), ...(opened.badFiles ? [P.note.files(opened.badFiles)] : [])] : [];

  return (
    <>
      <Button disabled={!!busy} onClick={() => input.current?.click()} data-testid="admin-pack-import">
        {P.import}
      </Button>
      <input ref={input} type="file" accept=".theme,application/zip" hidden onChange={(e) => void pick(e.target.files?.[0])} data-testid="admin-pack-file" />
      {th ? (
        <Button disabled={!!busy} onClick={() => setExp(true)} data-testid="admin-pack-export">
          {P.exportOf(name)}
        </Button>
      ) : null}
      {busy ? (
        <span className={styles.hint} role="status">
          {busy}
        </span>
      ) : null}

      <Dialog
        open={exp}
        onClose={() => setExp(false)}
        title={P.expTitle(name)}
        keepOnOutside
        testId="admin-pack-export-dlg"
        footer={
          <>
            <Button onClick={() => setExp(false)}>{P.cancel}</Button>
            <Button tone="solid" disabled={!!busy} onClick={() => void doExport()} data-testid="admin-pack-export-ok">
              {P.expOk}
            </Button>
          </>
        }
      >
        {unsaved ? (
          <p className={styles.warnLine} role="status">
            {P.unsaved}
          </p>
        ) : null}
        <p className={styles.hint}>{P.creditLead}</p>
        <TextRow label={P.by} value={credit.by} max={CREDIT_MAX.by} onChange={(v) => setCredit((c) => ({ ...c, by: v }))} testId="admin-pack-by" />
        <TextRow label={P.terms} value={credit.terms} max={CREDIT_MAX.terms} placeholder={P.termsPh} onChange={(v) => setCredit((c) => ({ ...c, terms: v }))} testId="admin-pack-terms" />
        <TextRow label={P.from} value={credit.from} max={CREDIT_MAX.from} placeholder={P.fromPh} onChange={(v) => setCredit((c) => ({ ...c, from: v }))} last testId="admin-pack-from" />
        <p className={styles.warnLine}>{P.expWarn}</p>
        <p className={styles.hint}>{P.expNot}</p>
      </Dialog>

      <Dialog
        open={!!opened}
        onClose={() => (busy ? undefined : setOpened(null))}
        title={P.sumTitle}
        keepOnOutside
        testId="admin-pack-summary"
        footer={
          <>
            <Button disabled={!!busy} onClick={() => setOpened(null)}>
              {P.impStop}
            </Button>
            <Button tone="solid" disabled={!!busy} onClick={() => void doImport()} data-testid="admin-pack-import-ok">
              {P.impOk}
            </Button>
          </>
        }
      >
        {opened ? (
          <dl className={styles.sum}>
            <dt>{P.sumName}</dt>
            <dd data-testid="admin-pack-name">{opened.name}</dd>
            {credits.length ? (
              <>
                <dt>{P.sumCredit}</dt>
                <dd>
                  {credits.map(([k, l]) => (
                    <span key={k} className={styles.sumLine} data-testid={`admin-pack-credit-${k}`}>
                      {l} · {opened.manifest.credit[k]}
                    </span>
                  ))}
                </dd>
              </>
            ) : null}
            <dt>{P.sumHas}</dt>
            <dd data-testid="admin-pack-counts">{P.sumCounts(opened.counts)}</dd>
            {skips.length ? (
              <>
                <dt>{P.sumSkip}</dt>
                <dd data-testid="admin-pack-skips">
                  {skips.map((s) => (
                    <span key={s} className={styles.sumLine}>
                      {s}
                    </span>
                  ))}
                </dd>
              </>
            ) : null}
          </dl>
        ) : null}
        <p className={styles.hint}>{P.sumNew}</p>
        {busy ? (
          <p className={styles.hint} role="status">
            {busy}
          </p>
        ) : null}
      </Dialog>
    </>
  );
}
