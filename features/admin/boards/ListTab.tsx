"use client";

/**
 * 제어판 › 게시판 › 목록 모양(시안 12-3 목록 모양 카드).
 *
 * - 목록 테마: 포스팅 셋 · 페어 다섯 · 투두 넷(+ 투두 / 위시) · TRPG 다섯 · 프로필은 카드 비율 셋 · 앨범 · 메모는 "모양이 하나".
 * - 포스팅은 목록 테마를 바꾸면 한 쪽 개수도 그 모양의 처음 값으로(직접 고친 값이면 그대로 — 시안 12-3).
 * - 투두 / 위시는 내용 글씨 크기 하나(게시판 전체 · TODO_BODY_SIZE · 2026-12-16).
 * - 한 쪽 개수(PC · 모바일 따로 · PER_PAGE 4 ~ 48) — TRPG와 페어 띠지형은 쪽을 안 나눠서 칸이 없어요.
 * - 목록 글꼴(프로필 이름 · 글 / 페어 목록 글자) — 시안 12-3에 없고 목록 화면의 [글꼴] 창(F10) · /dev/pair 흉내(F11)가 하던 일을 여기서도.
 */

import { Card, Row, Segs } from "@/features/admin/home/parts";
import { BASE_FONTS, type BaseFont } from "@/lib/config/keys";
import { PER_PAGE, TODO_BODY_SIZE } from "@/lib/config/limits";
import { hasListFont, hasPaging, listThemesOf, perDefault } from "@/lib/data/boards";
import type { CardFont } from "@/lib/data/card";
import { ADMIN } from "@/lib/text/admin";
import { ADMIN_BOARDS as T } from "@/lib/text/adminBoards";
import { WT } from "@/lib/world/text";
import { useBoardDraft, type BoardRow } from "./boardDraft";
import home from "@/features/admin/home/home.module.css";
import styles from "./boards.module.css";

type FontKey = BaseFont | "theme";

export function ListTab({ board: b }: { board: BoardRow }) {
  const d = useBoardDraft();
  if (b.t === "link") return <p className={home.hint}>{T.noList}</p>;
  if (b.kind === "world") return <p className={home.hint}>{WT.admin.boardListNote}</p>;
  const kind = b.kind;
  const themes = listThemesOf(kind);
  const names = (kind && T.themes[kind]) || {};
  const theme = b.list_theme ?? themes[0] ?? null;
  const paging = hasPaging(kind, theme);
  const note = kind ? T.themeNote[kind] : undefined;

  const pickTheme = (x: string) => {
    const patch: Parameters<typeof d.set>[1] = { list_theme: x };
    if (kind === "posting" && b.per_pc === perDefault(kind, theme).pc) patch.per_pc = perDefault(kind, x).pc;
    d.set(b.id, patch);
  };
  const step = (k: "per_pc" | "per_mob", by: number) => d.set(b.id, { [k]: Math.max(PER_PAGE.min, Math.min(PER_PAGE.max, b[k] + by)) });

  const font: CardFont = b.list_font ?? { name: null, body: null };
  const fontItems: [FontKey, string][] = [["theme", T.fontTheme], ...BASE_FONTS.map((k) => [k, ADMIN.look.fonts[k]] as [FontKey, string])];
  const setFont = (part: "name" | "body", v: FontKey) => d.set(b.id, { list_font: { ...font, [part]: v === "theme" ? null : v } });

  return (
    <div className={styles.stack}>
      <Card title={T.listCard} testId="board-list-tab">
        {kind === "card" ? (
          <Row label={T.ratioLab}>
            <Segs label={T.ratioLab} items={themes.map((x) => [x, names[x] ?? x] as [string, string])} value={theme ?? ""} onPick={(x) => d.set(b.id, { list_theme: x })} testId="board-ratio" />
          </Row>
        ) : themes.length ? (
          <Row label={T.themeLab} hint={note}>
            <Segs label={T.themeLab} items={themes.map((x) => [x, names[x] ?? x] as [string, string])} value={theme ?? ""} onPick={pickTheme} testId="board-theme" />
          </Row>
        ) : (
          <p className={home.hint}>{T.oneLook}</p>
        )}
        {kind === "todo" ? (
          <Row label={T.todoLab}>
            <Segs
              label={T.todoLab}
              items={[
                ["todo", T.todoModes.todo],
                ["wish", T.todoModes.wish],
              ]}
              value={b.todo_mode ?? "todo"}
              onPick={(x) => d.set(b.id, { todo_mode: x })}
              testId="board-todo-mode"
            />
          </Row>
        ) : null}
        {kind === "todo" ? (
          <Row label={T.fsLab} hint={T.fsHint}>
            <div className={styles.pers}>
              <span className={styles.stp} role="group" aria-label={T.fsLab}>
                <button type="button" className={styles.ib} aria-label={T.fsDn} disabled={b.body_fs <= TODO_BODY_SIZE.min} onClick={() => d.set(b.id, { body_fs: b.body_fs - 1 })}>
                  −
                </button>
                <b aria-live="polite" data-testid="board-body-fs">
                  {b.body_fs}
                </b>
                <button type="button" className={styles.ib} aria-label={T.fsUp} disabled={b.body_fs >= TODO_BODY_SIZE.max} onClick={() => d.set(b.id, { body_fs: b.body_fs + 1 })}>
                  +
                </button>
              </span>
              <span className={styles.fsSample} style={{ fontSize: b.body_fs }} data-testid="board-body-fs-sample">
                {T.fsSample}
              </span>
            </div>
          </Row>
        ) : null}
        {paging ? (
          <Row label={T.perLab} hint={T.perHint(kind === "album")}>
            <div className={styles.pers}>
              {(
                [
                  ["per_pc", T.pc],
                  ["per_mob", T.mobile],
                ] as const
              ).map(([k, w]) => (
                <span key={k} className={styles.per}>
                  <span className={home.hint}>{w}</span>
                  <span className={styles.stp}>
                    <button type="button" className={styles.ib} aria-label={T.perDn(w)} disabled={b[k] <= PER_PAGE.min} onClick={() => step(k, -1)}>
                      −
                    </button>
                    <b aria-live="polite" data-testid={`board-${k}`}>
                      {b[k]}
                    </b>
                    <button type="button" className={styles.ib} aria-label={T.perUp(w)} disabled={b[k] >= PER_PAGE.max} onClick={() => step(k, 1)}>
                      +
                    </button>
                  </span>
                </span>
              ))}
            </div>
          </Row>
        ) : (
          <p className={home.hint}>{T.noPer}</p>
        )}
      </Card>
      {hasListFont(kind) && kind ? (
        <Card title={T.fontLab[kind] ?? ""}>
          {kind === "card" ? (
            <Row label={T.fontName}>
              <Segs label={`${T.fontLab[kind]} · ${T.fontName}`} items={fontItems} value={font.name ?? "theme"} onPick={(v) => setFont("name", v)} testId="board-font-name" />
            </Row>
          ) : null}
          <Row label={kind === "card" ? T.fontBody : (T.fontLab[kind] ?? "")} hint={T.fontNote}>
            <Segs label={`${T.fontLab[kind]} · ${T.fontBody}`} items={fontItems} value={font.body ?? "theme"} onPick={(v) => setFont("body", v)} testId="board-font-body" />
          </Row>
        </Card>
      ) : null}
    </div>
  );
}
