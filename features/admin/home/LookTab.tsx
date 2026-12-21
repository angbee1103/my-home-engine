"use client";

/**
 * 제어판 › 홈 · 테마 › 색 · 글꼴(F20 · 시안 12-1 p_home_look).
 * 고치는 테마 · 테마 이름 · 색 4개(색 칸 + 색 코드 · 대비 안내 · 샘플 컬러칩 8) · 본문 / 제목 글꼴 · 위젯 · 창 그림자 · 미리보기.
 *
 * - 글꼴은 시안의 셋(고딕 · 바탕 · 손글씨)에 엔진 기본 글꼴 도트를 더해 넷 + [다른 글꼴…](구글 폰트 이름 · 글꼴 파일 — F5 · F11에서 넘긴 일).
 * - 색 코드는 #rrggbb만(틀리면 빨간 칸 + 저장 줄 "고칠 곳"). 대비는 글자 ↔ 표면 · 바탕 4.5 · 강조 ↔ 표면 3(CONTRAST)을 봐요.
 */

import { useState } from "react";
import { Button } from "@/components/common/Button";
import { useFontFaces } from "@/components/common/fonts/useFontFaces";
import { THEME_CHIPS } from "@/lib/config/swatches";
import { BASE_FONTS, SHADOWS, THEME_COLOR_KEYS, type BaseFont, type Shadow } from "@/lib/config/keys";
import { CONTRAST, THEME_NAME_MAX } from "@/lib/config/limits";
import type { ThemeRow } from "@/lib/data/types";
import { fontCss, pickToThemeFont, themeFontPick, type FontPick } from "@/lib/media/fonts";
import { contrast, onAccent } from "@/lib/shell/theme";
import { ADMIN } from "@/lib/text/admin";
import { useAdminDraft, type ThemeEdit } from "../draft";
import { FontDialog } from "./FontDialog";
import { Card, Row, Segs, TextRow } from "./parts";
import styles from "./home.module.css";
import ls from "./look.module.css";

const T = ADMIN.look;
const HEX = /^#[0-9a-fA-F]{6}$/;

/** 글꼴의 보일 이름(기본 넷 · 구글 이름 · 올린 파일 이름) */
export function fontName(p: FontPick | null): string {
  if (!p) return T.fonts.sans;
  if ("base" in p) return T.fonts[p.base];
  if ("google" in p) return p.google;
  return p.name;
}

export function ThemePicker({ id }: { id: string }) {
  const d = useAdminDraft();
  const themes = [...d.themes].sort((a, b) => a.ord - b.ord);
  return (
    <div className={styles.row}>
      <label className={styles.lab} htmlFor={`edt-${id}`}>
        {T.editing}
      </label>
      <select id={`edt-${id}`} className={styles.inp} value={d.edId} onChange={(e) => d.setEdId(e.target.value)} data-testid="admin-edit-theme">
        {themes.map((t) => (
          <option key={t.id} value={t.id}>
            {(d.theme(t.id)?.name || t.name) + (t.id === d.main ? T.mainMark : "")}
          </option>
        ))}
      </select>
    </div>
  );
}

function ColorRow({ k, th, set }: { k: (typeof THEME_COLOR_KEYS)[number]; th: ThemeEdit; set: (c: ThemeRow["colors"]) => void }) {
  const [label, desc] = T.colors[k];
  const v = th.colors[k];
  const ok = HEX.test(v);
  return (
    <div className={ls.cr}>
      <span className={ls.cl}>{label}</span>
      <label className={ls.cbox} style={{ background: ok ? v : "transparent" }}>
        <span className="sr-only">{T.pickAria(label)}</span>
        <input type="color" value={ok ? v : "#000000"} onChange={(e) => set({ ...th.colors, [k]: e.target.value.toLowerCase() })} />
      </label>
      <input
        className={ls.hexin}
        value={v}
        maxLength={7}
        aria-label={T.hexAria(label)}
        aria-invalid={!ok || undefined}
        onChange={(e) => {
          let x = e.target.value.trim();
          if (x && x[0] !== "#") x = `#${x}`;
          set({ ...th.colors, [k]: x.slice(0, 7) });
        }}
        data-testid={`admin-hex-${k}`}
      />
      <span className={ls.cd}>{desc}</span>
    </div>
  );
}

/** 글꼴 고르기 줄(기본 넷 + 지금 고른 다른 글꼴 + [다른 글꼴…]) */
function FontRow({ which, label, th, onPick }: { which: "body" | "title"; label: string; th: ThemeEdit; onPick: (p: FontPick) => void }) {
  const [open, setOpen] = useState(false);
  const cur = themeFontPick(th.font[which]) ?? { base: which === "body" ? "sans" : "serif" };
  const curKey = "base" in cur ? cur.base : "other";
  const items: [string, string][] = BASE_FONTS.map((f) => [f, T.fonts[f]]);
  if (curKey === "other") items.push(["other", fontName(cur)]);
  return (
    <Row label={label}>
      <div className={styles.lk}>
        <Segs label={label} items={items} value={curKey} onPick={(k) => (k === "other" ? undefined : onPick({ base: k as BaseFont }))} testId={`admin-font-${which}`} />
        <Button className={styles.btnSm} onClick={() => setOpen(true)} data-testid={`admin-font-more-${which}`}>
          {T.moreFont}
        </Button>
      </div>
      <FontDialog open={open} onClose={() => setOpen(false)} title={T.fontSheet(label)} value={cur} onPick={onPick} />
    </Row>
  );
}

export function LookTab() {
  const d = useAdminDraft();
  const th = d.theme(d.edId);
  useFontFaces(th ? [themeFontPick(th.font.body), themeFontPick(th.font.title)] : []);
  if (!th) return null;
  const set = (p: Partial<ThemeEdit>) => d.setTheme(d.edId, p);
  const okC = THEME_COLOR_KEYS.every((k) => HEX.test(th.colors[k]));
  const c = th.colors;
  const r1 = okC ? contrast(c.tx, c.sf) : 0;
  const r2 = okC ? contrast(c.tx, c.bg) : 0;
  const r3 = okC ? contrast(c.ac, c.sf) : 0;
  const low = Math.min(r1, r2);
  const good = okC && low >= CONTRAST.body && r3 >= CONTRAST.large;
  const conTxt = !okC ? "" : low < CONTRAST.body ? T.conLow(r1 < r2 ? "표면" : "바탕", low.toFixed(1)) : r3 < CONTRAST.large ? T.conAc(r3.toFixed(1)) : T.conGood(low.toFixed(1));
  const pv = okC ? c : { bg: "#ffffff", sf: "#ffffff", tx: "#111111", ac: "#111111" };
  const shadowPx = `${th.shadow}px`;
  const pick = (which: "body" | "title") => (p: FontPick) => set({ font: { ...th.font, [which]: pickToThemeFont(p) } });

  return (
    <div className={styles.g3} data-testid="admin-look">
      <Card title={T.colorsCard}>
        <ThemePicker id="look" />
        <TextRow
          label={T.name}
          value={th.name}
          onChange={(v) => set({ name: v })}
          max={THEME_NAME_MAX}
          err={!th.name.trim() ? ADMIN.fix.themeName("") : null}
          testId="admin-theme-name"
        />
        {THEME_COLOR_KEYS.map((k) => (
          <ColorRow key={k} k={k} th={th} set={(colors) => set({ colors })} />
        ))}
        {okC ? (
          <div className={`${ls.con} ${good ? "" : ls.conBad}`} role={good ? undefined : "status"} data-testid="admin-contrast">
            {conTxt}
          </div>
        ) : null}
        <div className={styles.row} style={{ margin: "14px 0 0" }}>
          <p className={styles.lab}>{T.chipsLab}</p>
          <div className={ls.chips}>
            {THEME_CHIPS.map((x) => (
              <button
                key={x.name}
                type="button"
                className={ls.cp}
                aria-pressed={c.bg === x.bg && c.sf === x.sf && c.tx === x.tx && c.ac === x.ac}
                onClick={() => set({ colors: { bg: x.bg, sf: x.sf, tx: x.tx, ac: x.ac } })}
              >
                <span className={ls.sw} aria-hidden="true">
                  <i style={{ background: x.bg }} />
                  <i style={{ background: x.sf }} />
                  <i style={{ background: x.tx }} />
                  <i style={{ background: x.ac }} />
                </span>
                {x.name}
              </button>
            ))}
          </div>
        </div>
      </Card>
      <div className={styles.col}>
        <Card title={T.fontCard}>
          <FontRow which="body" label={T.body} th={th} onPick={pick("body")} />
          <FontRow which="title" label={T.title} th={th} onPick={pick("title")} />
          <Row label={T.shadow}>
            <Segs label={T.shadow} items={SHADOWS.map((s) => [s, T.shadows[s]] as [Shadow, string])} value={th.shadow} onPick={(s) => set({ shadow: s })} testId="admin-shadow" />
          </Row>
        </Card>
        <Card title={T.previewCard}>
          <div className={ls.pv} style={{ backgroundColor: pv.bg }} data-testid="admin-preview">
            <div
              className={ls.pvw}
              style={{ background: pv.sf, color: pv.tx, borderColor: pv.tx, boxShadow: `${shadowPx} ${shadowPx} 0 ${pv.tx}`, fontFamily: fontCss(themeFontPick(th.font.body), "var(--font-sans)") }}
            >
              <h3 style={{ fontFamily: fontCss(themeFontPick(th.font.title), "var(--font-serif)") }}>{d.home?.name || ADMIN.title}</h3>
              <p>{T.previewBody}</p>
              <span className={ls.pvb} style={{ background: pv.ac, color: onAccent(pv.ac), borderColor: pv.ac }}>
                {T.previewPick}
              </span>
              <span className={ls.pvb} style={{ borderColor: pv.tx }}>
                {T.previewPlain}
              </span>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
