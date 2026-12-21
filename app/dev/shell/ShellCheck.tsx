"use client";

/**
 * 앱 틀 눌러 보기(F5 확인용) — 제어판(F20)이 생기기 전에 직접 미리보기에서 시험하려고 둔 곳이에요.
 * 값은 진짜 문(theme_update · home_update)으로 바꿔요 — 그래서 주인이나 그 일을 맡은 공동 작성자로 바꿔야 바뀌어요
 * (다른 사람이면 "권한 없음"이 떠요 — 그것도 시험이에요).
 */

import Link from "@/components/common/Link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { useToast } from "@/components/common/toast/ToastProvider";
import { Icon } from "@/components/icons/Icon";
import { useTheme } from "@/components/shell/ThemeProvider";
import { useBgm } from "@/components/shell/bgm/BgmProvider";
import { SFX_KEYS, type SfxKey } from "@/lib/config/keys";
import { WALL_SLIDE } from "@/lib/config/limits";
import { home_update, theme_update } from "@/lib/data";
import type { Fail } from "@/lib/data/types";
import { useRefreshDoors } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { playSfx, sfxPlayable } from "@/lib/shell/sfx";
import { bgmSource } from "@/lib/media/youtube";
import { SOUND, soundLabel } from "@/lib/text/shell";
import styles from "../dev.module.css";

const SFX_LABEL: Record<SfxKey, string> = {
  none: "없음",
  tok: "톡",
  ttalkkak: "딸깍",
  ppyong: "뿅",
  pong: "퐁",
  taja: "타자",
  mouse: "마우스 클릭",
  light: "가벼운 클릭",
  quiet: "조용한 클릭",
  ttogak: "또각",
  bubble: "버블 팝",
  custom: "내 음원",
};

function failText(f: Fail): string {
  if (f.error === "forbidden") return "권한 없음 — 주인이나 그 일을 맡은 공동 작성자로 바꿔 보세요";
  if (f.error === "invalid") return "고칠 곳: 유튜브 영상 · 플레이리스트 주소(https)만 받아요";
  return "찾을 수 없어요";
}

export function ShellCheck() {
  const t = useTheme();
  const toast = useToast();
  const refresh = useRefreshDoors();
  const [urls, setUrls] = useState<Record<string, string>>({});

  const saveBgm = async (id: string, url: string) => {
    const res = await theme_update(id, { bgm_url: url });
    if (res.ok) {
      refresh();
      toast.show(url ? "브금 주소를 저장했어요 · 홈에서 아무 곳이나 한 번 누르면 나와요" : "브금을 뺐어요");
    } else toast.show(failText(res));
  };
  const saveSfx = async (id: string, sfx: SfxKey) => {
    const res = await theme_update(id, { sfx });
    if (res.ok) {
      refresh();
      playSfx(sfx);
    } else toast.show(failText(res));
  };
  const toggleMotion = async () => {
    const res = await home_update({ motion_off: !t.home?.motion_off });
    if (res.ok) {
      refresh();
      toast.show(res.data.motion_off ? "모션을 껐어요 · 화면이 움직임 없이 바로 보여요" : "모션을 켰어요");
    } else toast.show(failText(res));
  };

  return (
    <main className={styles.page}>
      <div className={styles.top}>
        <Link href="/dev" className={styles.back}>
          <Icon name="arrowLeft" size={18} />
          <span>확인용 화면</span>
        </Link>
        <h1 className={styles.h1}>앱 틀 눌러 보기 (F5)</h1>
        <p className={styles.meta}>테마 브금 · 클릭 효과음 · 모션 끄기를 바꿔 보는 곳이에요. 진짜 홈에서는 제어판(F20)이 해요.</p>
      </div>

      <section className={styles.box} aria-labelledby="s-bgm">
        <h2 id="s-bgm">테마마다 홈 브금 주소</h2>
        <p className={styles.meta}>
          유튜브 플레이리스트(또는 영상) 주소를 넣고 [저장]. 홈으로 가서 아무 곳이나 한 번 누르면 나와요. 게시판을 오가도 끊기지 않는지(실험 27)를 봐 주세요.
        </p>
        {t.themes.map((th) => (
          <div key={th.id} style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", margin: "10px 0" }}>
            <strong style={{ minWidth: 90 }}>
              {th.name}
              {th.id === t.mainId ? " · 대표" : ""}
            </strong>
            <label style={{ flex: "1 1 240px", display: "flex", minHeight: "var(--touch)" }}>
              <span className="sr-only">{th.name} 브금 주소</span>
              <input
                style={{ flex: 1, minWidth: 0, minHeight: "var(--touch)", padding: "0 8px", border: "var(--border) solid var(--c-tx)", background: "var(--c-sf)" }}
                placeholder="https://www.youtube.com/playlist?list=..."
                value={urls[th.id] ?? th.bgm.url}
                onChange={(e) => setUrls((u) => ({ ...u, [th.id]: e.target.value }))}
              />
            </label>
            <Button tone="solid" onClick={() => void saveBgm(th.id, (urls[th.id] ?? th.bgm.url).trim())}>
              저장
            </Button>
            {th.bgm.url && <Button onClick={() => void saveBgm(th.id, "")}>브금 빼기</Button>}
          </div>
        ))}
      </section>

      <PostBgmPart />

      <section className={styles.box} aria-labelledby="s-sfx">
        <h2 id="s-sfx">테마마다 클릭 효과음</h2>
        <p className={styles.meta}>지금 엔진에 있는 소리는 코드로 만든 다섯 가지예요. 녹음 소리 다섯 · 내 음원은 소리 파일이 들어온 뒤에 나요.</p>
        {t.themes.map((th) => (
          <div key={th.id} role="group" aria-label={`${th.name} 클릭 효과음`} style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", margin: "10px 0" }}>
            <strong style={{ minWidth: 90 }}>{th.name}</strong>
            {SFX_KEYS.filter((k) => k === "none" || sfxPlayable(k)).map((k) => (
              <Button key={k} tone={th.sfx === k ? "solid" : "plain"} aria-pressed={th.sfx === k} onClick={() => void saveSfx(th.id, k)}>
                {SFX_LABEL[k]}
              </Button>
            ))}
          </div>
        ))}
      </section>

      <section className={styles.box} aria-labelledby="s-motion">
        <h2 id="s-motion">모션 끄기(홈 전체)</h2>
        <p className={styles.meta}>
          지금: {t.home?.motion_off ? "꺼짐 · 화면이 들어올 때와 마우스를 올렸을 때 움직이지 않아요" : "켜짐 · 들어올 때 살짝 떠오르고 마우스를 올리면 살짝 반응해요"}. 바탕 사진(봄 나들이 테마)은 {WALL_SLIDE.sec}초마다 바뀌어요.
        </p>
        <Button tone="solid" role="switch" aria-checked={!!t.home?.motion_off} onClick={() => void toggleMotion()}>
          {t.home?.motion_off ? "모션 켜기" : "모션 끄기"}
        </Button>
      </section>

      <section className={styles.box} aria-labelledby="s-go">
        <h2 id="s-go">주소로 바로 가기</h2>
        <ul className={styles.goList}>
          <li><Link href={ROUTES.home}>홈</Link> · <Link href={ROUTES.homeTab("menu")}>모바일 홈의 메뉴 탭</Link></li>
          <li><Link href={ROUTES.board("b-diary")}>일기(누구나)</Link> · <Link href={ROUTES.board("b-album")}>사진첩(멤버부터)</Link> · <Link href={ROUTES.board("b-studio")}>작업실(공동 작성자부터)</Link></li>
          <li><Link href={ROUTES.board("b-old")}>휴지통에 간 게시판</Link> · <Link href={ROUTES.board("없는-게시판")}>없는 게시판</Link></li>
          <li><Link href={ROUTES.admin()}>제어판</Link> · <Link href={ROUTES.me}>내 정보</Link></li>
        </ul>
      </section>
    </main>
  );
}

/** 글 브금 흉내 — 진짜 글 보기(F7)가 하는 일을 이 화면에서 해 봐요(글 브금 > 홈 브금 · 나가면 홈 브금이 이어서) */
function PostBgmPart() {
  const bgm = useBgm();
  const [url, setUrl] = useState("");
  const [on, setOn] = useState(false);
  const release = useRef<(() => void) | null>(null);
  useEffect(() => () => release.current?.(), []);
  const start = () => {
    if (!bgmSource(url)) return;
    release.current?.();
    release.current = bgm.requestPost(url.trim());
    bgm.play();
    setOn(true);
  };
  const stop = () => {
    release.current?.();
    release.current = null;
    setOn(false);
  };
  return (
    <section className={styles.box} aria-labelledby="s-post">
      <h2 id="s-post">글 브금 흉내(F7의 글 보기가 할 일)</h2>
      <p className={styles.meta}>
        글 브금 주소를 넣고 [글 브금 틀기]를 누르면 홈 브금이 멈추고 글 브금이 나와요. [글에서 나가기]를 누르면(또는 이 화면을 떠나면) 홈 브금이 멈춘 곳부터 이어서 나와요.
      </p>
      <p className={styles.meta} data-testid="bgm-now">
        지금: {bgm.source === "post" ? SOUND.postBgm : bgm.source === "home" ? SOUND.homeBgm : SOUND.none} · {soundLabel({ status: bgm.status, title: bgm.title, muted: bgm.off, source: null })}
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginTop: 8 }}>
        <label style={{ flex: "1 1 240px", display: "flex", minHeight: "var(--touch)" }}>
          <span className="sr-only">글 브금 주소</span>
          <input
            style={{ flex: 1, minWidth: 0, minHeight: "var(--touch)", padding: "0 8px", border: "var(--border) solid var(--c-tx)", background: "var(--c-sf)" }}
            placeholder="https://www.youtube.com/watch?v=..."
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
        <Button tone="solid" onClick={start} disabled={!bgmSource(url)}>
          글 브금 틀기
        </Button>
        {on && <Button onClick={stop}>글에서 나가기</Button>}
      </div>
    </section>
  );
}
