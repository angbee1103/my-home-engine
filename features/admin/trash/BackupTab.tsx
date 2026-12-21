"use client";

/**
 * 제어판 › 휴지통 · 백업 › [백업] 탭(F21 ② · 시안 12-7 p_t_backup · D2 4-6 · D5 8장 · D8 5장 · X1-03 · X1-10).
 *
 * - 홈 전체 백업: 마지막 백업 · [사진 원본도 넣기](크기 짐작) · (영상이 있으면) [영상도 넣기] · [백업 파일 만들기] → 경고 창
 *   (비공개 글도 들어가요 · 휴지통에 있는 것은 안 들어가요 · 공동 작성자면 주인에게 알림) → zip 내려받기 ·
 *   [한 달마다 백업 알려 주기]([저장] 줄 — backupDraft) · 백업 기록.
 * - 백업 가져오기: [백업 파일 고르기] → 살펴보기(lib/pack/backupFile) → 요약(파일 · 개수 · 같은 홈인지 · 글쓴이를 이어 줄 사람 · 뺀 것) →
 *   가져오는 방법(더하기 / 바꾸기 — 바꾸기는 X1-10 두 줄) → [가져오기] → 홈 이름을 그대로 써야 눌려요 → 직전에 자동 백업.
 * - 자동 백업: 가져오기 직전 · 일주일마다 — 날짜 · 갈래 · 크기만 보이고 내려받지 못해요. [되돌리기] → 두 줄 요약 · 홈 이름 쓰기.
 * - 관리 기록(주인만 · 백엔드 B3): 오른쪽 칸 맨 아래에 "백업 기록"과 같은 모양의 목록(AuditCard).
 * 누가: 만들기 · 기록 = backup.create / 가져오기 · 되돌리기 = backup.import(같은 스위치 "백업 · 휴지통 비우기") / 관리 기록 = audit.view(주인만) — 문이 한 번 더 봐요.
 */

import { useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { useToast } from "@/components/common/toast/ToastProvider";
import { Card, Segs, Toggle } from "@/features/admin/home/parts";
import { AskDialog, type AskSpec } from "@/features/admin/members/AskDialog";
import { isOk } from "@/lib/auth/can";
import { backup_import, backup_make, backup_preview, backup_restore, backup_restore_preview, get_home } from "@/lib/data";
import type { AutoBackupRow, BackupPreview, HomeInfo } from "@/lib/data/types";
import { useCan, useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { backupFileName, buildBackupFile, downloadBlob, openBackupFile, type BackupOpened } from "@/lib/pack/backupFile";
import { ADMIN_TRASH, sizeText } from "@/lib/text/adminTrash";
import { daysAgo, listDate, stampText } from "@/lib/text/date";
import { useBackupDraft } from "./backupDraft";
import { useHasWorldBoard } from "@/features/world/useWorldHome";
import { AuditCard } from "./AuditCard";
import home from "@/features/admin/home/home.module.css";
import styles from "./trash.module.css";

const T = ADMIN_TRASH.backup;
type Mode = "merge" | "replace";

export function BackupTab() {
  const ask = useCan();
  const toast = useToast();
  const refresh = useRefreshDoors();
  const bd = useBackupDraft();
  const isCo = !isOk(ask("backup.no_owner_note")); // 주인이 아니면 "주인에게 알림이 가요" — 판단은 can()에서만(F23 가-05)
  const hq = useDoor<HomeInfo>("get_home", [], get_home);
  const homeInfo = hq.data?.ok ? hq.data.data : null;
  const canImport = isOk(ask("backup.import"));
  const canAudit = isOk(ask("audit.view"));
  const hasWorld = useHasWorldBoard();
  const [photos, setPhotos] = useState(false);
  const [videos, setVideos] = useState(true);
  const [dlg, setDlg] = useState<AskSpec | null>(null);
  const st = bd.status;
  if (!bd.canBackup || !st) {
    // 백업 문이 아직 없는 동안(시험용 홈 · B3 ~ B14)에도 주인은 관리 기록을 봐요
    return canAudit ? (
      <div className={home.g2} data-testid="backup-tab-audit-only">
        <AuditCard />
      </div>
    ) : null;
  }

  const size = !photos ? T.sizeAddr(sizeText(st.size.base)) : videos || !st.size.video_n ? T.sizeAll(sizeText(st.size.base + st.size.photos + st.size.videos), st.size.photo_n) : T.sizeNoVideo(sizeText(st.size.base + st.size.photos), st.size.photo_n, st.size.video_n);
  const lastTxt = st.last_at ? T.last(listDate(st.last_at), daysAgo(st.last_at)) : T.never;

  const make = () =>
    setDlg({
      title: T.makeTitle,
      body: (
        <>
          <p>{T.makeBody(isCo)}</p>
          {hasWorld ? <p data-testid="backup-make-world">{T.makeWorld}</p> : null}
          <p>{T.makeTrash}</p>
        </>
      ),
      ok: T.makeOk,
      testId: "backup-make-ask",
      run: async () => {
        const r = await backup_make({ photos, videos });
        if (!r.ok) {
          toast.show(ADMIN_TRASH.failed);
          return false;
        }
        const name = backupFileName(homeInfo?.name_en ?? "");
        downloadBlob(buildBackupFile(r.data), name);
        await refresh();
        toast.show(isCo ? T.madeCo(name) : T.made(name));
        return true;
      },
    });

  return (
    <div className={home.g2} data-testid="backup-tab">
      <Card title={T.card}>
        <div className={styles.con} data-testid="backup-last">
          {lastTxt}
        </div>
        <Toggle on={photos} onChange={setPhotos} label={T.photos} sub={size} testId="backup-photos" />
        {photos && st.size.video_n > 0 ? <Toggle on={videos} onChange={setVideos} label={T.videos} sub={T.videosHint} testId="backup-videos" /> : null}
        <Button tone="solid" style={{ marginTop: 10 }} onClick={make} data-testid="backup-make">
          {T.make}
        </Button>
        <p className={home.hint} style={{ marginTop: 10 }}>
          {T.makeHint}
        </p>
        <Toggle on={bd.remind ?? true} onChange={bd.setRemind} label={T.remind} testId="backup-remind" />
        <h2 className={styles.h3}>{T.log}</h2>
        {st.log.length ? (
          st.log.slice(0, 8).map((r) => (
            <div key={r.id} className={styles.chk}>
              <span>
                {stampText(r.at)} · {r.by_name ?? T.gone}
              </span>
              <span>{T.logWhat[r.what]}</span>
            </div>
          ))
        ) : (
          <p className={home.hint}>{T.logEmpty}</p>
        )}
        <p className={home.hint} style={{ marginTop: 8 }}>
          {T.logHint}
        </p>
      </Card>

      {canImport || canAudit ? (
        <div className={styles.col}>
          {canImport ? <ImportCard homeName={homeInfo?.name ?? ""} setDlg={setDlg} /> : null}
          {canImport ? <AutoCard homeName={homeInfo?.name ?? ""} auto={st.auto} setDlg={setDlg} /> : null}
          {canAudit ? <AuditCard /> : null}
        </div>
      ) : null}
      <AskDialog spec={dlg} onClose={() => setDlg(null)} />
    </div>
  );
}

function ReplaceLines({ widen, trash }: { widen: number; trash: number }) {
  return (
    <div className={styles.lines} data-testid="backup-replace-lines">
      <p>{T.widenBack(widen)}</p>
      <p>{T.trashGone(trash)}</p>
    </div>
  );
}

function ImportCard({ homeName, setDlg }: { homeName: string; setDlg: (s: AskSpec | null) => void }) {
  const toast = useToast();
  const refresh = useRefreshDoors();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<{ name: string; opened: BackupOpened; pv: BackupPreview } | null>(null);
  const [mode, setMode] = useState<Mode>("merge");

  const reset = () => {
    setFile(null);
    setMode("merge");
    if (input.current) input.current.value = "";
  };

  const onPick = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    const opened = await openBackupFile(f);
    if (!opened.ok) {
      setBusy(false);
      toast.show(T.openFail[opened.why]);
      reset();
      return;
    }
    const pv = await backup_preview({ manifest: opened.manifest, data: opened.data, file_ids: opened.files.map((x) => x.id) });
    setBusy(false);
    if (!pv.ok) {
      toast.show(pv.error === "invalid" ? T.openFail.magic : ADMIN_TRASH.failed);
      reset();
      return;
    }
    setFile({ name: f.name, opened, pv: pv.data });
  };

  const go = () => {
    if (!file) return;
    const merge = mode === "merge";
    setDlg({
      title: T.importTitle(merge),
      body: (
        <>
          <p>{T.importBody(homeName)}</p>
          {merge ? null : <ReplaceLines widen={file.pv.widen_back} trash={file.pv.trash_gone} />}
        </>
      ),
      ok: T.go,
      danger: !merge,
      typed: homeName,
      testId: "backup-import-ask",
      run: async () => {
        const r = await backup_import({ manifest: file.opened.manifest, data: file.opened.data, files: file.opened.files, mode, confirm: homeName });
        if (!r.ok) {
          toast.show(ADMIN_TRASH.failed);
          return false;
        }
        reset();
        await refresh();
        toast.show(r.data.narrowed ? `${T.imported} · ${T.narrowed(r.data.narrowed)}` : T.imported);
        return true;
      },
    });
  };

  const pv = file?.pv;
  return (
    <Card title={T.importCard} testId="backup-import">
      <input ref={input} type="file" accept=".zip,application/zip" hidden onChange={(e) => void onPick(e.target.files?.[0])} data-testid="backup-file" />
      {!pv ? (
        <>
          <p className={home.hint} style={{ marginBottom: 10 }}>
            {T.importHint}
          </p>
          <Button onClick={() => input.current?.click()} disabled={busy} data-testid="backup-pick">
            {busy ? T.picking : T.pick}
          </Button>
        </>
      ) : (
        <>
          <div className={styles.con} data-testid="backup-summary">
            <b>{file!.name}</b>
            <span className={home.hint}>{T.sumLine(pv.counts, pv.made_with)}</span>
            <span className={home.hint}>{T.madeAt(listDate(pv.made_at))}</span>
            <span>{pv.same_home ? T.sameHome : T.otherHome}</span>
          </div>
          {!pv.same_home ? (
            <div className={styles.lines} data-testid="backup-link">
              <p>
                <b>{T.linkTitle}</b>
              </p>
              {!pv.authors_kept ? (
                <p>{T.linkCo}</p>
              ) : pv.link_people.length ? (
                <ul className={styles.people}>
                  {pv.link_people.map((p) => (
                    <li key={p.login_id}>{T.linkRow(p.login_id, p.nickname, p.posts)}</li>
                  ))}
                </ul>
              ) : (
                <p>{T.linkNone}</p>
              )}
            </div>
          ) : null}
          <div className={styles.lines}>
            {pv.skipped ? <p>{T.skipped(pv.skipped)}</p> : null}
            {file!.opened.badFiles ? <p>{T.badFiles(file!.opened.badFiles)}</p> : null}
            {pv.missing_photos ? <p>{T.missing(pv.missing_photos)}</p> : null}
          </div>
          <div className={home.row}>
            <p className={home.lab}>{T.how}</p>
            <Segs label={T.how} items={[["merge", T.modes.merge], ["replace", T.modes.replace]]} value={mode} onPick={setMode} testId="backup-mode" />
            <p className={home.hint}>{mode === "merge" ? T.mergeTxt : T.replaceTxt}</p>
            {mode === "replace" ? (
              <>
                <ReplaceLines widen={pv.widen_back} trash={pv.trash_gone} />
                <p className={home.hint}>{T.afterReplace}</p>
              </>
            ) : null}
          </div>
          <div className={home.lk}>
            <Button tone="solid" onClick={go} data-testid="backup-go">
              {T.go}
            </Button>
            <Button onClick={reset}>{T.stop}</Button>
          </div>
        </>
      )}
    </Card>
  );
}

function AutoCard({ homeName, auto, setDlg }: { homeName: string; auto: AutoBackupRow[]; setDlg: (s: AskSpec | null) => void }) {
  const toast = useToast();
  const refresh = useRefreshDoors();
  const open = async (id: string) => {
    const p = await backup_restore_preview(id);
    if (!p.ok) {
      await refresh();
      toast.show(ADMIN_TRASH.failed);
      return;
    }
    const date = stampText(p.data.at);
    setDlg({
      title: T.restoreTitle(date),
      body: (
        <>
          <p>{T.restoreBody(homeName)}</p>
          <ReplaceLines widen={p.data.widen_back} trash={p.data.trash_gone} />
        </>
      ),
      ok: T.restoreBtn,
      danger: true,
      typed: homeName,
      testId: "backup-restore-ask",
      run: async () => {
        const r = await backup_restore({ id, confirm: homeName });
        if (!r.ok) {
          toast.show(ADMIN_TRASH.failed);
          return false;
        }
        await refresh();
        toast.show(T.restored);
        return true;
      },
    });
  };
  return (
    <Card title={T.autoTitle} testId="backup-auto">
      <p className={home.hint} style={{ marginBottom: 8 }}>
        {T.autoHint}
      </p>
      {auto.length ? (
        auto.map((a, i) => (
          <div key={a.id} className={styles.auto} data-testid={`backup-auto-${i}`}>
            <span>{T.autoRow(stampText(a.at), T.autoKind[a.kind], sizeText(a.bytes))}</span>
            <Button className={home.btnSm} onClick={() => void open(a.id)} aria-label={T.restoreOf(stampText(a.at))}>
              {i === 0 ? T.restore : T.restoreBtn}
            </Button>
          </div>
        ))
      ) : (
        <p className={home.hint}>{T.autoEmpty}</p>
      )}
    </Card>
  );
}
