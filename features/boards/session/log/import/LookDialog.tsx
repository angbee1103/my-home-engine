"use client";

/**
 * 〈처음 보일 모습〉 창(F14 · D5 7-7 · 11장 9번 · 고침 2026-12-04) — 가져오기 4단계 오른쪽 요약의 [보기 · 글 모양 바꾸기].
 * **로그를 여는 모든 사람에게 이 모습으로 보여요** — 보는 사람은 못 바꿔요(쓴 사람만 이 화면에 들어와요).
 *
 * - 보기: 대본형 / 소설형 · 잡담(넣기 · 접기 · 빼기) · 주사위 카드(미니멀 · 한 줄 · HUD · 네온) · 판정 색(테마 색 · 구분 색)
 * - 글 모양: 글꼴(기본 · 고딕 · 명조 · 손글씨 · 도트) · 글자 크기 · 줄 간격 · 다른 종류 줄 사이 · 같은 종류 줄 사이(숫자 · 2026-12-08) · 양옆 여백 · 정렬
 *   — 칸마다 "기본"(보기 방식마다 처음 값)
 *   + [글 모양 모두 기본으로] + ☐ 이 게시판의 다음 로그에도 이 글 모양 쓰기(나만 쓰는 설정)
 * - 미리보기: 가져올 줄을 로그 보기와 같은 부품으로 그려요(PC는 옆 · 폰은 위). 폰 화면에서는 폰 값으로 보여요.
 *   한 쪽에 PREVIEW_LINES줄씩 · ‹ › 로 넘겨 뒷부분도 봐요(2026-12-08 — 전에는 앞 24줄만).
 */

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useTheme } from "@/components/shell/ThemeProvider";
import { LOG_TYPE } from "@/lib/config/limits";
import { BASE_FONTS, READ_ALIGNS } from "@/lib/config/keys";
import { LOG_TYPE_0, type LogView } from "@/lib/data/log";
import { finalLines } from "@/lib/log/build";
import { gradeColors } from "@/lib/log/colors";
import { logTypeVars } from "@/lib/log/type";
import { OPTS, SUM, TYPE } from "@/lib/text/log";
import { LogItems } from "../LogItems";
import { NumSeg, Seg } from "../LogSide";
import { useLogItems } from "../useLogItems";
import type { ImportApi } from "./useImport";
import lv from "../logView.module.css";
import s from "./import.module.css";

const PREVIEW_LINES = 24;
const DEF = "def";
const MID = 2;

/**
 * 숫자 · 열쇠 고르기를 Seg가 받는 글자 열쇠로 — "def" = 기본(null) · 값은 "v"를 붙여요
 * (숫자처럼 생긴 열쇠는 자바스크립트가 앞으로 당겨서 [기본]이 맨 뒤로 가요)
 */
const opts = <T extends string | number>(list: readonly T[], label: (v: T) => string, def: string) =>
  Object.fromEntries([[DEF, def], ...list.map((v) => [`v${v}`, label(v)])]) as Record<string, string>;
const keyOf = (v: string | number | null) => (v === null ? DEF : `v${v}`);
const valOf = (k: string) => (k === DEF ? null : k.slice(1));

export function LookDialog({ api, open, onClose }: { api: ImportApi; open: boolean; onClose: () => void }) {
  const { colors: tc } = useTheme();
  const [fold, setFold] = useState<Record<string, boolean>>({});
  const v = api.view;
  const set = (p: Partial<LogView>) => api.setView({ ...v, ...p });
  const d = LOG_TYPE[v.mode];

  const all = useMemo(() => (open ? finalLines(api.rows) : []), [open, api.rows]);
  const pages = Math.max(1, Math.ceil(all.length / PREVIEW_LINES));
  const [pv, setPv] = useState(0);
  const page = Math.min(pv, pages - 1);
  const lines = useMemo(() => all.slice(page * PREVIEW_LINES, (page + 1) * PREVIEW_LINES), [all, page]);
  const pvBox = useRef<HTMLDivElement | null>(null);
  // 쪽을 넘기면 미리보기 칸을 맨 위로
  useEffect(() => {
    if (pvBox.current) pvBox.current.scrollTop = 0;
  }, [page]);
  const { items } = useLogItems(lines, api.speakers, v, "");
  const colors = gradeColors(v.dice_color, tc?.ac ?? "#c4553f", tc?.bg ?? "#ebe6dd");
  const style = { "--r-ex": colors.ex, "--r-hd": colors.hd, "--r-ok": colors.ok, "--r-fb": colors.fb, ...logTypeVars(v) } as CSSProperties;

  // 걸음(0 ~ 4)은 "보통"이 기본이라 다섯만 — 보통을 고르면 기본(null)
  const steps = Object.fromEntries(TYPE.steps.map((t, i) => [String(i), i === MID ? `${t} (${TYPE.def})` : t])) as Record<string, string>;
  const stepOf = (x: number | null) => String(x ?? MID);
  const toStep = (k: string) => (Number(k) === MID ? null : Number(k));

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={SUM.look}
      wide
      className={s.lookDlg}
      testId="look-dialog"
      footer={
        <Button tone="solid" onClick={onClose}>
          {TYPE.done}
        </Button>
      }
    >
      <div className={s.lookGrid}>
        <div className={s.lookOpts}>
          <div className={lv.opts}>
            <Seg inline label={OPTS.mode} value={v.mode} options={OPTS.modes} onPick={(mode) => set({ mode })} />
            <Seg inline label={OPTS.chat} value={v.chat} options={OPTS.chats} onPick={(chat) => set({ chat })} />
            <Seg inline label={OPTS.dice} value={v.dice} options={OPTS.dices} onPick={(dice) => set({ dice })} />
            <Seg inline label={OPTS.color} value={v.dice_color} options={OPTS.colors} onPick={(dice_color) => set({ dice_color })} />
          </div>
          <h4 className={s.lookSub}>{TYPE.head}</h4>
          <div className={lv.opts}>
            <Seg inline label={TYPE.font} value={keyOf(v.font)} options={opts(BASE_FONTS, (f) => TYPE.fonts[f]!, TYPE.defFont(v.mode))} onPick={(k) => set({ font: valOf(k) as LogView["font"] })} />
            <Seg inline label={TYPE.size} value={keyOf(v.size)} options={opts(LOG_TYPE.size, (n) => String(n), TYPE.defNum(d.size))} onPick={(k) => set({ size: k === DEF ? null : Number(valOf(k)) })} />
            <Seg inline label={TYPE.lh} value={keyOf(v.lh)} options={opts(LOG_TYPE.lh, (n) => String(n), TYPE.defNum(d.lh))} onPick={(k) => set({ lh: k === DEF ? null : Number(valOf(k)) })} />
            <NumSeg inline label={TYPE.gap} value={v.gap} def={d.gap} min={LOG_TYPE.gap.min} max={LOG_TYPE.gap.max} step={LOG_TYPE.gap.step} defLabel={TYPE.def} onPick={(gap) => set({ gap })} help={TYPE.gapHelp} />
            <NumSeg inline label={TYPE.same} value={v.same} def={d.same} min={LOG_TYPE.same.min} max={LOG_TYPE.same.max} step={LOG_TYPE.same.step} defLabel={TYPE.def} onPick={(same) => set({ same })} help={TYPE.sameHelp} />
            <Seg inline label={TYPE.side} value={stepOf(v.side)} options={steps} onPick={(k) => set({ side: toStep(k) })} />
            <Seg inline label={TYPE.align} value={v.align ?? "justify"} options={Object.fromEntries(READ_ALIGNS.map((a) => [a, a === "justify" ? `${TYPE.aligns[a]} (${TYPE.def})` : TYPE.aligns[a]!])) as Record<(typeof READ_ALIGNS)[number], string>} onPick={(k) => set({ align: k === "justify" ? null : (k as LogView["align"]) })} />
          </div>
          <div className={s.lookFoot}>
            <Button onClick={() => set(LOG_TYPE_0)}>{TYPE.reset}</Button>
            <button type="button" className={s.tg} aria-pressed={api.rememberStyle} onClick={() => api.setRememberStyle(!api.rememberStyle)}>
              <span className={s.bx} aria-hidden>
                {api.rememberStyle ? "✓" : ""}
              </span>
              <span className={s.tgText}>{TYPE.remember}</span>
            </button>
            <p className={s.help}>{TYPE.rememberNote}</p>
          </div>
        </div>
        <div className={s.lookPv}>
          <div className={s.pvHead}>
            <span className={s.lb}>{TYPE.preview}</span>
            {all.length > PREVIEW_LINES && (
              <span className={s.pvNav} data-testid="look-preview-nav">
                <button type="button" className={s.pvBtn} aria-label={TYPE.pvPrev} disabled={page <= 0} onClick={() => setPv(page - 1)}>
                  ‹
                </button>
                <b className={s.pvNum} aria-live="polite" title={TYPE.pvLines(page * PREVIEW_LINES + 1, Math.min(all.length, (page + 1) * PREVIEW_LINES), all.length)}>
                  {TYPE.pvPage(page + 1, pages)}
                </b>
                <button type="button" className={s.pvBtn} aria-label={TYPE.pvNext} disabled={page >= pages - 1} onClick={() => setPv(page + 1)}>
                  ›
                </button>
              </span>
            )}
          </div>
          <div ref={pvBox} className={lv.pvBox} data-testid="look-preview">
            {lines.length ? (
              <div className={lv.col} data-dice={v.dice} style={style}>
                <LogItems items={items} mode={v.mode} open={fold} onFold={(id) => setFold((o) => ({ ...o, [id]: !o[id] }))} />
              </div>
            ) : (
              <p className={s.help}>{TYPE.previewEmpty}</p>
            )}
          </div>
          <p className={s.help}>{TYPE.previewNote}</p>
        </div>
      </div>
    </Dialog>
  );
}
