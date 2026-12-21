"use client";

/**
 * 글꼴 창(시안 6-1 목록 · 6-3 보기의 [글꼴]) — 탭 "이름·제목" / "본문" · 테마 기본 + 기본 글꼴 넷.
 * 목록에서는 게시판 전체(주인 · [게시판 설정]만 — D4 11장 8번), 보기에서는 이 카드만이에요.
 * 고르는 순간 바뀌어요(값을 돌려주면 부르는 쪽이 저장 — 저절로 저장).
 * 구글 폰트 · 올린 글꼴은 여기서 따로 고르지 않고 "테마 기본"으로 따라가요 — 테마 글꼴(제어판 › 홈 · 테마)을
 * 구글 폰트나 올린 글꼴로 정하면 목록도 그 글꼴이 돼요(결정 2026-12-08 · F23 다-06 · 게시판마다 글꼴 파일이 늘지 않게).
 */

import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { BASE_FONTS, type BaseFont } from "@/lib/config/keys";
import type { CardFont } from "@/lib/data/card";
import { BASE_FONT_VAR } from "@/lib/shell/theme";
import { FONT_NAME, FONT_SHEET } from "@/lib/text/card";
import styles from "./card.module.css";

type Props = { open: boolean; onClose: () => void; value: CardFont; onChange: (v: CardFont) => void; scope: "list" | "card" };

export function CardFontDialog({ open, onClose, value, onChange, scope }: Props) {
  const [tab, setTab] = useState<"name" | "body">("name");
  const cur = value[tab];
  const opts: { key: BaseFont | null; name: string; sub: string; css: string }[] = [
    { key: null, name: FONT_SHEET.theme, sub: FONT_SHEET.themeSub, css: tab === "name" ? "var(--font-title)" : "inherit" },
    ...BASE_FONTS.map((f) => ({ key: f, name: FONT_NAME[f], sub: FONT_SHEET.sample, css: BASE_FONT_VAR[f] })),
  ];
  return (
    <Dialog open={open} onClose={onClose} title={FONT_SHEET.title} wide testId="card-font" footer={<Button onClick={onClose}>{FONT_SHEET.close}</Button>}>
      <div className={styles.fontTabs} role="tablist" aria-label={FONT_SHEET.title}>
        {(["name", "body"] as const).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={styles.fontTab} onClick={() => setTab(k)}>
            {FONT_SHEET.tabs[k]}
          </button>
        ))}
      </div>
      <div className={styles.fontList} role="group" aria-label={FONT_SHEET.tabs[tab]}>
        {opts.map((o) => (
          <button key={o.key ?? "theme"} type="button" className={styles.fontOpt} aria-pressed={cur === o.key} style={{ fontFamily: o.css }} onClick={() => onChange({ ...value, [tab]: o.key })}>
            {o.name}
            <small>{o.sub}</small>
          </button>
        ))}
      </div>
      <p className={styles.soft}>{scope === "list" ? FONT_SHEET.forList : FONT_SHEET.forCard}</p>
      <p className={styles.soft}>{FONT_SHEET.more}</p>
    </Dialog>
  );
}

/** 글꼴 값 → CSS 변수(목록 · 보기가 같이 씀) */
export function fontVars(f: CardFont | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (f?.name) out["--card-name"] = BASE_FONT_VAR[f.name];
  if (f?.body) out["--card-body"] = BASE_FONT_VAR[f.body];
  return out;
}
