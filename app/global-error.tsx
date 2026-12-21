"use client";

/**
 * 맨 바깥 틀까지 무너졌을 때의 마지막 화면(D8 7-4) — 틀 · 테마 · 글꼴이 없을 수 있어서 기기 글꼴과 처음 색으로만 그려요.
 * [다시 시도] = 다시 그리기 · [홈으로] = 홈을 새로 열기. 오류 글은 보이지 않아요.
 */

import { CRASH } from "@/lib/text/login";

const box = { maxWidth: 440, margin: "15vh auto", padding: "24px 22px", border: "1.5px solid #1d1b18", background: "#fffdf8", color: "#1d1b18", fontFamily: "system-ui, sans-serif" } as const;
const btn = { minHeight: 44, minWidth: 44, padding: "0 16px", border: "1.5px solid #1d1b18", background: "#fffdf8", color: "#1d1b18", fontSize: 14, cursor: "pointer" } as const;

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="ko">
      <body style={{ margin: 0, background: "#ebe6dd" }}>
        <main style={box}>
          <h1 style={{ margin: "0 0 6px", fontSize: 22 }}>{CRASH.title}</h1>
          <p style={{ margin: "0 0 18px", fontSize: 14, lineHeight: 1.6 }}>{CRASH.sub}</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" style={{ ...btn, background: "#1d1b18", color: "#fffdf8", fontWeight: 700 }} onClick={reset}>
              {CRASH.retry}
            </button>
            {/* 틀이 무너진 뒤라 홈을 통째로 새로 열어요(옮기기가 아니라) */}
            {/* eslint-disable-next-line @next/next/no-location-assign-relative-destination */}
            <button type="button" style={btn} onClick={() => window.location.assign("/")}>
              {CRASH.home}
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
