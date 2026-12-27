"use client";

/**
 * 메뉴 안에 들어가는 칸들 — PC 메뉴줄과 모바일 머리줄이 같은 칸을 써요.
 * (모바일 홈의 "메뉴 · 게시판 · 위젯" 탭은 HomeTabs.tsx가 같은 목록을 줄 모양으로 그려요.)
 */

import { useCallback } from "react";
import { useDrawer } from "@/features/widgets/drawer/DrawerProvider";
import { WidgetMenuItems } from "@/features/widgets/WidgetMenu";
import { Icon } from "@/components/icons/Icon";
import { setDevicePref, useDevicePref } from "@/lib/shell/device";
import { FX_PREF, SHELL, SOUND } from "@/lib/text/shell";
import { useBgm } from "./bgm/BgmProvider";
import { MenuAction, MenuCheck, MenuExternal, MenuLink, MenuNote, MenuRadio, MenuSep } from "./Dropdown";
import { useTheme } from "./ThemeProvider";
import type { Entry } from "./useShell";
import styles from "./shell.module.css";

export function EntryItems({ entries, onDone }: { entries: Entry[]; onDone: () => void }) {
  return (
    <>
      {entries.map((e) => {
        if (e.kind === "link") return <MenuLink key={e.key} label={e.label} sub={e.sub} href={e.href} onDone={onDone} />;
        if (e.kind === "external") return <MenuExternal key={e.key} label={e.label} sub={e.sub} href={e.href} newTab={e.newTab} onDone={onDone} />;
        if (e.kind === "action") return <MenuAction key={e.key} label={e.label} onSelect={() => void e.run()} onDone={onDone} />;
        return <MenuNote key={e.key}>{e.label}</MenuNote>;
      })}
    </>
  );
}

/** 테마 색 넷을 작은 띠로(이름만으로 고르기 어려워서 — 시안 8-21 "목록" 모양) */
export function Swatches({ colors }: { colors: { bg: string; sf: string; tx: string; ac: string } }) {
  return (
    <span className={styles.swatches} aria-hidden="true">
      {[colors.bg, colors.sf, colors.tx, colors.ac].map((c, i) => (
        <span key={i} style={{ background: c }} />
      ))}
    </span>
  );
}

export function ThemeItems({ onDone }: { onDone: () => void }) {
  const t = useTheme();
  const asMain = useDrawer().mode !== null;
  return (
    <>
      <MenuNote>{SHELL.themeHint(t.canManage, asMain)}</MenuNote>
      {t.themes.map((th) => (
        <MenuRadio
          key={th.id}
          label={th.name}
          sub={th.id === t.mainId ? SHELL.themeMain : undefined}
          checked={t.current?.id === th.id}
          before={<Swatches colors={th.colors} />}
          onSelect={() => void t.choose(th.id, asMain)}
          onDone={onDone}
        />
      ))}
      {t.viewing && (
        <>
          <MenuSep />
          <MenuAction label={SHELL.themeBack} onSelect={t.backToMain} onDone={onDone} />
        </>
      )}
      <MenuSep />
      <EffectPrefItems />
    </>
  );
}

/** 이 기기에서 화면 효과 · 커서 효과 끄기 — 보는 사람 누구나(테마 설정은 그대로 · 이 브라우저에만) */
function EffectPrefItems() {
  const fxOff = useDevicePref("fxOff");
  const cursorOff = useDevicePref("cursorOff");
  return (
    <>
      <MenuCheck label={FX_PREF.fxOff} checked={fxOff} stateLabel={fxOff ? FX_PREF.offWord : FX_PREF.on} onToggle={() => setDevicePref("fxOff", !fxOff)} />
      <MenuCheck label={FX_PREF.cursorOff} checked={cursorOff} stateLabel={cursorOff ? FX_PREF.offWord : FX_PREF.on} onToggle={() => setDevicePref("cursorOff", !cursorOff)} />
      <MenuNote>{FX_PREF.note}</MenuNote>
    </>
  );
}

/** 위젯 메뉴(F16) — 꺼낸 위젯 찾기 · 닫았던 위젯 다시 열기 · [위젯 서랍] */
export function WidgetItems({ onDone }: { onDone: () => void }) {
  return <WidgetMenuItems onDone={onDone} />;
}

/** 소리 메뉴(시안 1-1 · 1-2 + 지금 곡 · 틀기 / 멈추기) */
export function SoundItems() {
  const bgm = useBgm();
  const bgmOff = useDevicePref("bgmOff");
  const sfxOff = useDevicePref("sfxOff");
  const slotRef = useCallback((el: HTMLDivElement | null) => bgm.registerSlot(el), [bgm.registerSlot]); // eslint-disable-line react-hooks/exhaustive-deps

  const has = bgm.status !== "none";
  const showVideo = has && !bgmOff && (bgm.status === "playing" || bgm.status === "paused" || bgm.status === "loading");
  const playing = bgm.status === "playing";

  return (
    <>
      {showVideo && <div ref={slotRef} className={styles.videoSlot} data-testid="bgm-slot" />}
      {has && !bgmOff && (
        <p className={styles.soundTitle}>
          {bgm.source === "post" ? `${SOUND.postBgm} · ` : ""}
          {bgm.title ?? (bgm.status === "loading" ? SOUND.loading : SOUND.homeBgm)}
        </p>
      )}
      {!has && <MenuNote>{SOUND.noBgmLine}</MenuNote>}
      {has && bgmOff && <MenuNote>{SOUND.offLine}</MenuNote>}
      {bgm.status === "error" && !bgmOff && <MenuNote>{SOUND.error}</MenuNote>}
      {has && !bgmOff && (
        <>
          <button type="button" role="menuitem" tabIndex={-1} className={styles.di} onClick={playing ? bgm.pause : bgm.play}>
            <span className={styles.diLabel}>
              <Icon name={playing ? "pause" : "play"} size={14} />
              {playing ? SOUND.pause : SOUND.play}
            </span>
          </button>
          {playing && (
            <button type="button" role="menuitem" tabIndex={-1} className={styles.di} onClick={bgm.next}>
              <span className={styles.diLabel}>
                <Icon name="next" size={14} />
                {SOUND.next}
              </span>
            </button>
          )}
          <MenuSep />
        </>
      )}
      <MenuCheck label={SOUND.bgmOff} checked={bgmOff} stateLabel={bgmOff ? SOUND.offWord : SOUND.on} onToggle={() => setDevicePref("bgmOff", !bgmOff)} />
      <MenuCheck label={SOUND.sfxOff} checked={sfxOff} stateLabel={sfxOff ? SOUND.offWord : SOUND.on} onToggle={() => setDevicePref("sfxOff", !sfxOff)} />
      <MenuNote>{SOUND.note}</MenuNote>
      {has && !bgmOff && bgm.status === "waiting" && <MenuNote>{SOUND.firstTap}</MenuNote>}
    </>
  );
}
