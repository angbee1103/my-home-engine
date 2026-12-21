"use client";

/**
 * 제어판 › 홈 · 테마 › 테마 목록(F20 · 시안 12-1 p_home_themes · D4 3-1 다 갈래 "테마 지우기").
 *
 * - [고치기] = 그 테마를 "고치는 테마"로 하고 색 · 글꼴 탭으로 · [대표로] = 고치는 값([저장]을 눌러야 대표가 바뀜 — 시안 mkRep).
 * - [복제] · [+ 지금 홈을 새 테마로] = 바로(시안 "만들기 · 복제 · 지우기는 바로 돼요") — 문 theme_copy(F18 ①과 같은 문).
 * - [지우기] = 확인 창 "되돌릴 수 없어요" 뒤 바로(문 theme_delete). 대표 테마 · 마지막 하나는 흐리고 까닭(시안 delWhy).
 * - 테마 파일 가져오기 · 내보내기(F20 ②) = ThemePack.tsx.
 */

import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useTheme } from "@/components/shell/ThemeProvider";
import { THEMES_MAX } from "@/lib/config/limits";
import { theme_copy, theme_delete } from "@/lib/data";
import { useRefreshDoors } from "@/lib/data/useDoor";
import { themeFontPick } from "@/lib/media/fonts";
import { ADMIN } from "@/lib/text/admin";
import { useAdminDraft } from "../draft";
import { fontName } from "./LookTab";
import { ThemePackButtons } from "./ThemePack";
import styles from "./home.module.css";

const T = ADMIN.themes;

export function ThemesTab({ goLook }: { goLook: () => void }) {
  const d = useAdminDraft();
  const t = useTheme();
  const toast = useToast();
  const refresh = useRefreshDoors();
  const [del, setDel] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const themes = [...d.themes].sort((a, b) => a.ord - b.ord);
  const single = themes.length < 2;

  async function copy(fromId: string, fromHome: boolean) {
    if (busy) return;
    if (themes.length >= THEMES_MAX) {
      toast.show(T.full(THEMES_MAX));
      return;
    }
    setBusy(true);
    const r = await theme_copy(fromId);
    setBusy(false);
    if (!r.ok) {
      toast.show(r.error === "blocked" ? T.full(THEMES_MAX) : ADMIN.saveFailed);
      return;
    }
    await refresh();
    d.setEdId(r.data.id);
    toast.show(fromHome ? T.fromHome(r.data.name) : T.copied(r.data.name));
  }

  return (
    <div data-testid="admin-themes">
      <div className={styles.bh}>
        <h2>{T.head(themes.length)}</h2>
        <span className={styles.hint}>{T.headHint}</span>
      </div>
      <div className={styles.thl}>
        {themes.map((row) => {
          const e = d.theme(row.id)!;
          const isMain = row.id === d.main;
          const lockedMain = row.id === t.mainId || isMain;
          const why = lockedMain ? T.mainNoDel : single ? T.lastNoDel : "";
          return (
            <div key={row.id} className={styles.thr} aria-current={row.id === d.edId} data-testid={`admin-theme-${row.id}`}>
              <span className={styles.sw4} aria-hidden="true">
                <i style={{ background: e.colors.bg }} />
                <i style={{ background: e.colors.sf }} />
                <i style={{ background: e.colors.tx }} />
                <i style={{ background: e.colors.ac }} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div className={styles.tn}>
                  {e.name || row.name}
                  {isMain ? <span className={`${styles.chip} ${styles.chipAc}`}>{T.main}</span> : null}
                </div>
                <div className={styles.td}>
                  {T.fontLine(fontName(themeFontPick(e.font.body)))}
                  {why ? ` · ${why}` : ""}
                </div>
              </div>
              <div className={styles.thb}>
                <Button
                  tone="solid"
                  className={styles.btnSm}
                  onClick={() => {
                    d.setEdId(row.id);
                    goLook();
                  }}
                >
                  {T.edit}
                </Button>
                {!isMain ? (
                  <Button className={styles.btnSm} onClick={() => d.setMain(row.id)} data-testid={`admin-main-${row.id}`}>
                    {T.makeMain}
                  </Button>
                ) : null}
                <Button className={styles.btnSm} disabled={busy} onClick={() => void copy(row.id, false)}>
                  {T.copy}
                </Button>
                <Button tone="danger" className={styles.btnSm} disabled={lockedMain || single} title={why || undefined} onClick={() => setDel({ id: row.id, name: e.name || row.name })}>
                  {T.del}
                </Button>
              </div>
            </div>
          );
        })}
      </div>
      {d.main !== t.mainId ? (
        <p className={styles.hint} role="status" style={{ marginTop: 10 }}>
          {T.mainPending}
        </p>
      ) : null}
      <div className={`${styles.lk} ${styles.foot}`}>
        <Button disabled={busy} onClick={() => void copy(t.mainId, true)} data-testid="admin-theme-from-home">
          {T.newFromHome}
        </Button>
        <ThemePackButtons />
      </div>
      <p className={styles.hint} style={{ marginTop: 10 }}>
        {T.note}
      </p>
      <p className={styles.hint}>{ADMIN.pack.hint}</p>

      <Dialog
        open={!!del}
        onClose={() => setDel(null)}
        alert
        title={del ? T.delTitle(del.name) : ""}
        testId="admin-theme-del"
        footer={
          <>
            <Button onClick={() => setDel(null)}>취소</Button>
            <Button
              tone="dangerSolid"
              disabled={busy}
              onClick={async () => {
                if (!del) return;
                setBusy(true);
                const r = await theme_delete(del.id);
                setBusy(false);
                const id = del.id;
                setDel(null);
                if (!r.ok) {
                  toast.show(r.error === "blocked" ? (r.reason === "theme_last" ? T.lastNoDel : T.mainNoDel) : ADMIN.saveFailed);
                  return;
                }
                d.dropTheme(id);
                await refresh();
                toast.show(T.deleted);
              }}
            >
              {T.delOk}
            </Button>
          </>
        }
      >
        <p>{T.delBody}</p>
      </Dialog>
    </div>
  );
}
