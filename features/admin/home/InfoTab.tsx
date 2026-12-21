"use client";

/**
 * 제어판 › 홈 · 테마 › 홈 정보(F20 · 시안 12-1 p_home_info).
 * 홈 이름(꼭) · 영어 표기 · 한 줄 소개 · "홈 이름이 쓰이는 곳" · 움직임(모션) · 검색 엔진(B14 — 시안에 없는 조각 · 24 문서 8장 ②) ·
 * 로고(글자 / 그림) · 탭 아이콘 · 홈 화면에 추가했을 때(이름 · 아이콘).
 * 고친 값은 [저장]을 눌러야 적용돼요(draft.tsx). 그림은 고르는 순간 올리고, [저장] 때 꾸밈 그림이 돼요.
 */

import { useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { useToast } from "@/components/common/toast/ToastProvider";
import { APP_NAME_MAX, HOME_EN_MAX, HOME_INTRO_MAX, HOME_NAME_MAX } from "@/lib/config/limits";
import type { ImageRef } from "@/lib/media/refs";
import { appLetter, homeEnOk, homeNameOk, appNameOk } from "@/lib/shell/homeLook";
import { ADMIN } from "@/lib/text/admin";
import { useAdminDraft } from "../draft";
import { Card, Row, Segs, TextRow, Toggle } from "./parts";
import { uploadImage } from "./upload";
import styles from "./home.module.css";

const T = ADMIN.info;

function Pic({ img, className, alt }: { img: ImageRef | null; className?: string; alt: string }) {
  const u = useImageUrl(img);
  // eslint-disable-next-line @next/next/no-img-element -- 이 기기 안의 그림 주소(가짜) · 서명 주소(진짜)
  return u.status === "ok" ? <img className={className} src={u.image.url} alt={alt} /> : null;
}

/** 파일 고르기 단추 하나(사진만) */
function UpButton({ label, onDone, testId }: { label: string; onDone: (img: ImageRef) => void; testId?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <>
      <Button className={styles.btnSm} disabled={busy} onClick={() => ref.current?.click()} data-testid={testId}>
        {label}
      </Button>
      <input
        ref={ref}
        type="file"
        accept="image/jpeg,image/png,image/gif,image/webp"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setBusy(true);
          const r = await uploadImage(f);
          setBusy(false);
          if (r.ok) onDone(r.value);
          else toast.show(r.why === "type" ? T.upBad : r.why === "big" ? T.upBad : T.upFailed);
        }}
      />
    </>
  );
}

export function InfoTab() {
  const d = useAdminDraft();
  const h = d.home;
  if (!h) return null;
  const nameErr = !homeNameOk(h.name) ? T.nameErr : null;
  const enErr = !homeEnOk(h.name_en) ? T.enErr : null;
  const appErr = !appNameOk(h.app_name) ? T.appErr : null;
  const hn = h.name.trim() || "(홈 이름)";
  const logoIsImg = h.logo.mode === "image";
  const appLogoNo = !logoIsImg;
  const appImg = h.app_icon.mode === "own" ? h.app_icon.img : h.app_icon.mode === "logo" && logoIsImg ? h.logo.img : null;
  const tabImg = h.tab_icon.mode === "own" ? h.tab_icon.img : logoIsImg ? h.logo.img : null;
  const uses: [string, string][] = [
    [T.uses.logo, logoIsImg ? T.logoImgMark : hn],
    [T.uses.tab, T.tabTitle(hn)],
    [T.uses.app, h.app_name.trim() || hn],
    [T.uses.pair, T.pairHead(h.name_en.trim() || hn)],
  ];

  return (
    <div className={styles.g3} data-testid="admin-info">
      <div className={styles.col}>
        <Card title={T.nameCard}>
          <div className={styles.two}>
            <TextRow label={T.name} value={h.name} onChange={(v) => d.setHome({ name: v })} max={HOME_NAME_MAX} err={nameErr} testId="admin-home-name" />
            <TextRow label={T.en} value={h.name_en} onChange={(v) => d.setHome({ name_en: v.toUpperCase() })} max={HOME_EN_MAX} err={enErr} placeholder={T.enPh} testId="admin-home-en" />
          </div>
          <TextRow label={T.intro} value={h.intro} onChange={(v) => d.setHome({ intro: v })} max={HOME_INTRO_MAX} last testId="admin-home-intro" />
        </Card>
        <Card title={T.usesCard}>
          <ul className={styles.uses} data-testid="admin-uses">
            {uses.map(([w, t]) => (
              <li key={w}>
                <span>{w}</span>
                <b>{t}</b>
              </li>
            ))}
          </ul>
        </Card>
        <Card title={T.a11yCard}>
          <Toggle on={!h.motion_off} onChange={(on) => d.setHome({ motion_off: !on })} label={T.motion} sub={h.motion_off ? T.motionOff : T.motionOn} testId="admin-motion" />
          <p className={styles.hint}>{T.motionHint}</p>
        </Card>
        {/* 검색 로봇 스위치(24 문서 8장 ② · B14) — 처음 값 막음 · 홈 정보를 고칠 수 있는 사람만 이 탭을 봐요 */}
        <Card title={T.searchCard}>
          <Toggle on={h.search_open} onChange={(on) => d.setHome({ search_open: on })} label={T.search} sub={h.search_open ? T.searchOn : T.searchOff} testId="admin-search-open" />
          <p className={styles.hint}>{T.searchHint}</p>
        </Card>
      </div>
      <div className={styles.col}>
        <Card title={T.logoCard}>
          <Row label={T.logoLab}>
            <Segs label={T.logoLab} items={[["text", T.logoModes.text], ["image", T.logoModes.image]]} value={h.logo.mode} onPick={(m) => d.setHome({ logo: { ...h.logo, mode: m } })} testId="admin-logo-mode" />
            {logoIsImg ? (
              <div className={styles.lgbox}>
                <Pic img={h.logo.img} className={styles.lgImg} alt={hn} />
                {!h.logo.img ? <span className={styles.hint}>{T.logoNoImg}</span> : null}
                <UpButton label={h.logo.img ? T.logoChange : T.logoUp} onDone={(img) => d.setHome({ logo: { mode: "image", img } })} testId="admin-logo-up" />
                <span className={styles.hint}>{T.logoUpHint}</span>
              </div>
            ) : (
              <div className={styles.lgbox}>
                <span className={styles.lgt}>{hn}</span>
                <span className={styles.hint}>{T.logoTextHint}</span>
              </div>
            )}
          </Row>
          <Row label={T.tabLab} hint={h.tab_icon.mode === "logo" && !logoIsImg ? T.tabFromText : undefined}>
            <div className={styles.lk}>
              <Segs label={T.tabLab} items={[["logo", T.tabModes.logo], ["own", T.tabModes.own]]} value={h.tab_icon.mode} onPick={(m) => d.setHome({ tab_icon: { ...h.tab_icon, mode: m } })} testId="admin-tab-mode" />
              {tabImg ? (
                <span className={styles.fav}>
                  <Pic img={tabImg} className={styles.favImg} alt="" />
                </span>
              ) : null}
              {h.tab_icon.mode === "own" ? <UpButton label={T.tabUp} onDone={(img) => d.setHome({ tab_icon: { mode: "own", img } })} testId="admin-tab-up" /> : null}
            </div>
          </Row>
        </Card>
        <Card title={T.appCard}>
          <div className={styles.appr}>
            <div className={styles.apv} aria-hidden="true">
              <span className={styles.apt} data-img={appImg ? "1" : undefined}>{appImg ? <Pic img={appImg} className="" alt="" /> : appLetter(h.app_name, h.name)}</span>
              <small>{h.app_name.trim() || hn}</small>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <TextRow label={T.appName} value={h.app_name} onChange={(v) => d.setHome({ app_name: v })} max={APP_NAME_MAX} err={appErr} testId="admin-app-name" />
              <Row label={T.appIconLab} hint={appLogoNo ? T.appLogoNo : undefined}>
                <div className={styles.lk}>
                  <Segs
                    label={T.appIconLab}
                    items={[["letter", T.appModes.letter], ["logo", T.appModes.logo], ["own", T.appModes.own]]}
                    value={h.app_icon.mode === "logo" && appLogoNo ? "letter" : h.app_icon.mode}
                    disabled={(m) => m === "logo" && appLogoNo}
                    onPick={(m) => d.setHome({ app_icon: { ...h.app_icon, mode: m } })}
                    testId="admin-app-mode"
                  />
                  {h.app_icon.mode === "own" ? <UpButton label={T.appUp} onDone={(img) => d.setHome({ app_icon: { mode: "own", img } })} testId="admin-app-up" /> : null}
                </div>
              </Row>
            </div>
          </div>
          <p className={styles.hint} style={{ marginTop: 8 }}>
            {T.appHint} {h.app_icon.mode === "own" ? T.appUpHint : ""}
          </p>
          <p className={styles.hint}>{T.publicNote}</p>
        </Card>
      </div>
    </div>
  );
}
