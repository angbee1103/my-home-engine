"use client";

/**
 * 가져오기 오른쪽 요약(시안 9-5 — 모든 단계에 보임 · 폰은 단계 아래).
 * 가져올 로그(본문 · 잡담 · 뺀 줄) · PLAY TIME 자동 계산 + [세션 카드의 날짜별 플레이 시간에 채우기] ·
 * 3단계 = 대본형 미리보기 · 4단계 = **맨 위에 〈처음 보일 모습〉**(D5 7-7 · 11장 9번 — 시안에 없는 조각 · 누르면 설정 + 미리보기 창) + 목차.
 * 〈처음 보일 모습〉은 로그를 여는 모든 사람에게 그대로 보여요(보는 사람은 못 바꿈 — 고침 2026-12-04).
 */

import { useState, type CSSProperties } from "react";
import { Button } from "@/components/common/Button";
import { hoursText } from "@/lib/data/log";
import { lookLine, OPTS, ROLE_LABEL, SUM, TYPE, typeLine, VIEW } from "@/lib/text/log";
import { CastFace } from "./StepCast";
import { LookDialog } from "./LookDialog";
import type { ImportApi } from "./useImport";
import s from "./import.module.css";

const FROM_TEXT: Record<string, string> = { ccfolia: "코코포리아 로그 출력 · HTML", roll20: "Roll20 채팅 기록 · 한 페이지로 저장", paste: "붙여넣은 글" };

export function ImportSummary({ api }: { api: ImportApi }) {
  const [look, setLook] = useState(false);
  const has = api.hasData;
  const main = api.kept.filter((r) => r.tab === "main").length;
  const chat = api.kept.length - main;
  const drop = api.built.drop + (api.rows.length - api.kept.length);
  const total = api.days.reduce((a, d) => a + d.min, 0);
  const timed = api.kept.some((r) => r.at);
  const chapters = api.kept.filter((r) => r.chapter !== null);
  const byName = new Map(api.speakers.map((sp) => [sp.name, sp]));
  const preview = api.kept.filter((r) => r.tab === "main" && (r.kind === "say" || r.kind === "narr" || r.kind === "doc") && r.text).slice(0, 7);

  return (
    <aside className={s.sum} aria-label={SUM.total}>
      {api.step === 4 && (
        <div className={s.look}>
          <span className={s.lb}>{SUM.look}</span>
          <p className={s.lookLine} data-testid="look-line">
            {lookLine(OPTS.modes[api.view.mode], OPTS.chats[api.view.chat], OPTS.dices[api.view.dice], OPTS.colors[api.view.dice_color], typeLine(api.view))}
          </p>
          <Button onClick={() => setLook(true)}>{SUM.lookChange}</Button>
          {api.remembered && api.mode === "new" && <p className={s.help}>{TYPE.fromMemory}</p>}
          <p className={s.help}>{SUM.lookNote}</p>
          <LookDialog api={api} open={look} onClose={() => setLook(false)} />
        </div>
      )}
      <div>
        <span className={s.lb}>{SUM.total}</span>
        <div className={s.big} data-testid="sum-total">
          {has ? SUM.lines(api.kept.length) : SUM.none}
        </div>
        <div className={s.kv}>
          <span>{SUM.main}</span>
          <b>{has ? main.toLocaleString() : "-"}</b>
        </div>
        <div className={s.kv}>
          <span>{SUM.chat}</span>
          <b>{has ? chat.toLocaleString() : "-"}</b>
        </div>
        <div className={s.kv}>
          <span>{SUM.drop}</span>
          <b>{has ? drop.toLocaleString() : "-"}</b>
        </div>
        {has && <p className={s.help}>{FROM_TEXT[api.from]}</p>}
      </div>
      {has && timed ? (
        <div>
          <span className={s.lb}>{SUM.play}</span>
          <div className={s.big} data-testid="sum-play">
            {hoursText(total)}
          </div>
          <p className={s.help}>
            {api.days.length}일 · {api.days.map((d) => `${d.d.slice(5).replace("-", ".")} ${hoursText(d.min)}`).join(" / ")}
            <br />
            {SUM.playNote}
          </p>
          <button type="button" className={s.tg} aria-pressed={api.fill} onClick={() => api.setFill(!api.fill)}>
            <span className={s.bx} aria-hidden>
              {api.fill ? "✓" : ""}
            </span>
            <span className={s.tgText}>{SUM.fill}</span>
          </button>
        </div>
      ) : has ? (
        <div>
          <span className={s.lb}>PLAY TIME</span>
          <p className={s.help}>{SUM.noTime}</p>
        </div>
      ) : null}
      {api.step === 3 && preview.length > 0 && (
        <div>
          <span className={s.lb}>{SUM.preview}</span>
          <div className={s.pv}>
            {preview.map((r) => {
              const sp = r.who ? byName.get(r.who) : undefined;
              const nr = !sp || r.kind === "narr" || sp.role === "kp";
              if (r.kind === "doc")
                return (
                  <div key={r.key} className={s.pvDoc} data-testid="pv-doc">
                    <small>
                      {r.who} · {VIEW.doc}
                    </small>
                    {r.text}
                  </div>
                );
              return nr ? (
                <div key={r.key} className={s.nr}>
                  {r.text}
                </div>
              ) : (
                <div key={r.key} className={s.pl}>
                  <CastFace sp={sp} size={28} />
                  <div>
                    <b style={{ "--c": sp.color } as CSSProperties}>
                      {sp.name}
                      <small>{ROLE_LABEL[sp.role]}</small>
                    </b>
                    {r.text}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {api.step === 4 && (
        <>
          <div>
            <span className={s.lb}>{SUM.toc}</span>
            {chapters.length ? (
              <ol className={s.toc2}>
                {chapters.map((r, k) => (
                  <li key={r.key}>
                    <i>{String(k + 1).padStart(2, "0")}</i>
                    {r.chapter || SUM.untitled}
                  </li>
                ))}
              </ol>
            ) : (
              <p className={s.help}>{SUM.noToc}</p>
            )}
          </div>
        </>
      )}
    </aside>
  );
}
