"use client";

/**
 * 제어판 › 바탕 · 효과 › 홈 브금(F20 ② 고침 · 2026-12-07 "제어판에서도 테마별로 플레이리스트 링크를 넣어 바꿀 수 있게").
 *
 * - 고치는 테마의 브금 칸(theme.bgm — 테마마다 다른 플리)을 그대로 고쳐요: 주소 · 반복 · 처음 곡 · 소리 크기.
 *   브금 플레이어 위젯 · 메뉴줄 ♪ 소리 메뉴(BgmProvider)도 같은 칸을 읽어서, [저장]하면 거기도 바로 바뀌어요.
 *   그래서 브금 플레이어 위젯을 꺼내 두지 않은 홈도 여기서 브금을 정할 수 있어요.
 * - 주소는 유튜브 플레이리스트 · 영상(https)만(bgmSource) — 아니면 [저장]이 막히고 "고칠 곳"이 이 칸으로 데려와요.
 * - 뺄 곡 · 곡마다 그림은 곡 목록(유튜브에서 받아 온 것)이 있어야 해서 브금 플레이어 위젯에 남겨요.
 */

import { useId } from "react";
import { BGM_REPEAT, BGM_START, type BgmRepeat, type BgmStart } from "@/lib/config/keys";
import { bgmSource } from "@/lib/media/youtube";
import { ADMIN } from "@/lib/text/admin";
import { BGM_W } from "@/lib/text/widgetF18";
import type { ThemeEdit } from "../draft";
import { Card, Row, Segs } from "./parts";
import styles from "./home.module.css";
import pv from "./preview.module.css";

const T = ADMIN.wall;

export function BgmCard({ th, set, line, className }: { th: ThemeEdit; set: (p: Partial<ThemeEdit>) => void; line: string; className?: string }) {
  const id = useId();
  const url = th.bgmUrl.trim();
  const src = url ? bgmSource(url) : null;
  const bad = !!url && !src;
  return (
    <Card title={T.bgmCard} className={className} testId="admin-bgm">
      <p className={styles.hint} style={{ marginBottom: 8 }}>
        {T.bgmHint(line)}
      </p>
      <div className={styles.row}>
        <label className={styles.lab} htmlFor={id}>
          {T.bgmUrlLab}
        </label>
        <input
          id={id}
          className={styles.inp}
          value={th.bgmUrl}
          placeholder={T.bgmUrlPh}
          inputMode="url"
          spellCheck={false}
          aria-invalid={bad || undefined}
          aria-describedby={`${id}-s`}
          onChange={(e) => set({ bgmUrl: e.target.value })}
          data-testid="admin-bgm-url"
        />
        <p id={`${id}-s`} className={bad ? styles.err : styles.hint} data-testid="admin-bgm-state">
          {bad ? T.bgmUrlErr : src ? T.bgmNow[src.kind] : T.bgmNow.none}
        </p>
      </div>
      <Row label={BGM_W.repLabel}>
        <Segs label={BGM_W.repLabel} items={BGM_REPEAT.map((k) => [k, BGM_W.repOpt[k]] as [BgmRepeat, string])} value={th.bgmRep} onPick={(bgmRep) => set({ bgmRep })} testId="admin-bgm-rep" />
      </Row>
      <Row label={BGM_W.startLabel} hint={BGM_W.startHint}>
        <Segs label={BGM_W.startLabel} items={BGM_START.map((k) => [k, BGM_W.start[k]] as [BgmStart, string])} value={th.bgmStart} onPick={(bgmStart) => set({ bgmStart })} testId="admin-bgm-start" />
      </Row>
      <Row label={BGM_W.vol}>
        <div className={pv.size}>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={th.bgmVol}
            aria-label={BGM_W.vol}
            onChange={(e) => set({ bgmVol: Number(e.target.value) })}
            data-testid="admin-bgm-vol"
          />
          <span className={pv.val}>{T.bgmVolVal(th.bgmVol)}</span>
        </div>
      </Row>
      <p className={styles.hint} style={{ marginBottom: 0 }}>
        {T.bgmMore}
      </p>
    </Card>
  );
}
