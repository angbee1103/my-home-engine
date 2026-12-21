"use client";

/**
 * 브라우저 탭 아이콘 · 홈 화면에 추가했을 때의 이름과 아이콘(F20 · 시안 12-1 홈 정보).
 *
 * - 탭 아이콘: "로고에서 만들기"면 로고 그림(글자 로고면 엔진 기본 아이콘 app/icon.svg) · "따로 올리기"면 올린 그림.
 * - 홈 화면 아이콘: 첫 글자면 이 기기에서 그린 그림(포인트 색 바탕 + 글자 · 테마의 제목 글꼴) · 로고 그림 · 따로 올린 그림.
 *   이름은 "아이콘 아래 이름"(apple-mobile-web-app-title).
 * - 웹 앱 설명서(app/manifest.ts — 안드로이드가 읽어요)는 지금은 엔진 이름 · 엔진 아이콘이에요. 홈 설정의 이름 · 아이콘은
 *   백엔드 B13에서 서버가 홈 설정을 읽어 내려줘요(가짜 자료는 이 브라우저 안에만 있어서 서버가 몰라요).
 * 그림 주소는 문(file_url)이 준 것만 써요 — 로고 · 아이콘은 꾸밈 그림(공개 통)이라 누구나 받아요.
 * **진짜 서버**: 그림 아이콘은 서버가 그린 같은 주소의 PNG(/api/app-icon/apple-180.png)를 가리켜요. 아이폰이 보기용 사본(webp)을
 * 아이콘으로 못 받아서 설치하면 첫 글자가 떴어요(2026-12-20 확인에서 찾음). 주소 뒤의 판(?v=)은 그림 · 색이 바뀌면 달라져서 옛 그림을 안 써요.
 */

import { useEffect, useState } from "react";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import type { HomeInfo, ThemeRow } from "@/lib/data/types";
import { refKey } from "@/lib/media/refs";
import { APPLE_ICON } from "@/lib/shell/engineIcon";
import { appIconImage, appLetter, readHomeLook, tabIconImage } from "@/lib/shell/homeLook";
import { onAccent, safeHex, FALLBACK_COLORS } from "@/lib/shell/theme";

const MARK = "data-home-head";

function setLink(rel: string, href: string | null, type?: string) {
  const sel = `link[rel="${rel}"][${MARK}]`;
  let el = document.head.querySelector<HTMLLinkElement>(sel);
  if (!href) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement("link");
    el.rel = rel;
    el.setAttribute(MARK, "1");
    document.head.appendChild(el);
  }
  if (type) el.type = type;
  else el.removeAttribute("type");
  el.href = href;
}

function setMeta(name: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"][${MARK}]`);
  if (!el) {
    el = document.createElement("meta");
    el.name = name;
    el.setAttribute(MARK, "1");
    document.head.appendChild(el);
  }
  el.content = content;
}

/** 첫 글자 아이콘을 그려요(180 × 180 · 아이폰이 모서리를 둥글게 깎아요) */
function letterIcon(letter: string, bg: string, font: string): string | null {
  try {
    const c = document.createElement("canvas");
    c.width = 180;
    c.height = 180;
    const x = c.getContext("2d");
    if (!x) return null;
    x.fillStyle = bg;
    x.fillRect(0, 0, 180, 180);
    x.fillStyle = onAccent(bg);
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.font = `700 92px ${font}`;
    x.fillText(letter, 90, 96);
    return c.toDataURL("image/png");
  } catch {
    return null;
  }
}

/** 주소 뒤에 붙일 판 — 그림 · 색이 바뀌면 달라지는 짧은 글자(길은 이 값을 읽지 않아요) */
function iconVer(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
const SERVER = process.env.NEXT_PUBLIC_DATA_SOURCE === "server";

export function HomeHead({ home, theme }: { home: HomeInfo | null; theme: ThemeRow | null }) {
  const look = home ? readHomeLook(home) : null;
  const tab = useImageUrl(look ? tabIconImage(look) : null);
  const app = useImageUrl(look ? appIconImage(look) : null);
  const tabUrl = tab.status === "ok" ? tab.image.url : null;
  const appUrl = app.status === "ok" ? app.image.url : null;
  const ac = safeHex(theme?.colors.ac, FALLBACK_COLORS.ac);
  const letter = look ? appLetter(look.app_name, home?.name ?? "") : "";
  const [drawn, setDrawn] = useState<string | null>(null);

  // 탭 아이콘(없으면 엔진 기본 아이콘 — Next가 붙인 app/icon.svg가 그대로 쓰여요)
  useEffect(() => {
    setLink("icon", tabUrl);
  }, [tabUrl]);

  // 첫 글자 아이콘은 글꼴이 준비된 뒤 그려요
  const needLetter = !!look && !appUrl;
  useEffect(() => {
    if (!needLetter || !letter) return;
    let alive = true;
    const font = getComputedStyle(document.documentElement).getPropertyValue("--font-title").trim() || "serif";
    const draw = () => {
      if (alive) setDrawn(letterIcon(letter, ac, font));
    };
    if (document.fonts?.ready) void document.fonts.ready.then(draw);
    else draw();
    return () => {
      alive = false;
    };
  }, [needLetter, letter, ac]);

  // 올린 그림을 못 받으면(그림이 지워짐 등) 첫 글자 아이콘으로 · 진짜 서버는 서버가 그린 PNG(서버도 못 받으면 첫 글자를 그려 줘요)
  const appRef = look ? appIconImage(look) : null;
  const serverTouch = SERVER && appRef && appUrl ? `/api/app-icon/${APPLE_ICON.file}?v=${iconVer(JSON.stringify([2, refKey(appRef), ac]))}` : null;
  const touch = serverTouch ?? appUrl ?? drawn;
  useEffect(() => {
    setLink("apple-touch-icon", touch);
  }, [touch]);

  const appName = look?.app_name ?? "";
  useEffect(() => {
    if (appName) setMeta("apple-mobile-web-app-title", appName);
  }, [appName]);

  return null;
}
