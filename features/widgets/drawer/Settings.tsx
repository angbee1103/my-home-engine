"use client";

/**
 * 서랍 안의 위젯 설정(시안 8-27 (나) · 8-28 (나) — ⚙ · [설정]을 누르면 서랍이 이 화면으로 바뀌어요).
 * 탭 넷: 레이아웃·크기 · 내용(종류마다 — 배너 · 미니갤러리 "사진" · D-day "디데이" · F18 · F19가 나머지를 채움) · 색 · 글자.
 * 캘린더는 내용 탭이 넷이에요(일정 · 보기 · 스티커 · 사진 — 시안 8-7 · registry의 tabs).
 * 아래: [홈에서 찾기] [넣어 두기] [지우기].
 *
 * 레이아웃 · 이름 · 색은 누르는 때 바로 저장해요(D4 5-3 — 배치만 닫을 때 저장).
 * 폭은 배치와 같이 초안에 담겨요(닫을 때 저장 · [한 동작 되돌리기]로 되돌려요).
 */

import { useState } from "react";
import { Button } from "@/components/common/Button";
import { useToast } from "@/components/common/toast/ToastProvider";
import { widget_update } from "@/lib/data";
import { WIDGET_NAME_MAX } from "@/lib/config/limits";
import { CFG, DRAWER } from "@/lib/text/widgets";
import { KINDS, kindLine, widthRange, isBand } from "@/lib/widgets/kinds";
import { WIDGET_SCREENS, WIDGET_STAGE } from "../registry";
import { ColorPanel } from "./ColorPanel";
import { useDrawer, type CfgTab } from "./DrawerProvider";
import styles from "./drawer.module.css";

const CFG_TABS: CfgTab[] = ["ly", "content", "color", "text"];

export function Settings({ id }: { id: string }) {
  const d = useDrawer();
  const w = d.widgets.find((x) => x.id === id);
  if (!w) return null;
  const info = KINDS[w.kind];
  const screen = WIDGET_SCREENS[w.kind];
  const Content = screen?.Content;
  const Text = screen?.Text;
  const extra = screen?.tabs ?? [];
  // 내용 탭이 여럿이면(캘린더) "content" 자리에 그 탭들이 들어가요
  const tabs: CfgTab[] = extra.length ? ["ly", ...extra.map((t) => `x:${t.key}` as const), "color", "text"] : CFG_TABS;
  const cur: CfgTab = d.cfgTab === "content" && extra.length ? `x:${extra[0]!.key}` : tabs.includes(d.cfgTab) ? d.cfgTab : "ly";
  const pane = cur.startsWith("x:") ? extra.find((t) => `x:${t.key}` === cur) : undefined;
  const labelOf = (k: CfgTab) => (k.startsWith("x:") ? (extra.find((t) => `x:${t.key}` === k)?.label ?? "") : k === "content" && screen?.contentLabel ? screen.contentLabel : CFG.tabs[k as keyof typeof CFG.tabs]);
  return (
    <>
      <div className={styles.cfgHead}>
        <Button tone="text" onClick={d.closeCfg}>
          {CFG.back}
        </Button>
        <span className={styles.cfgName}>
          <b>{w.name}</b>
          <span>{kindLine(w.kind, w.layout)}</span>
        </span>
      </div>
      <div className={styles.tabs} role="tablist" aria-label={`${w.name} ${DRAWER.set}`} data-many={tabs.length > 5 ? "1" : undefined}>
        {tabs.map((k) => (
          <button key={k} type="button" role="tab" id={`cfg-tab-${k.replace(":", "-")}`} aria-selected={cur === k} aria-controls={`cfg-pane-${k.replace(":", "-")}`} className={styles.tab} onClick={() => d.setCfgTab(k)}>
            {/* "레이아웃·크기"처럼 가운뎃점 뒤에서 줄을 바꿀 수 있게(좁은 탭) */}
            {labelOf(k)
              .split("·")
              .flatMap((part, i) => (i ? ["·", <wbr key={i} />, part] : [part]))}
          </button>
        ))}
      </div>
      <div className={styles.body} role="tabpanel" id={`cfg-pane-${cur.replace(":", "-")}`} aria-labelledby={`cfg-tab-${cur.replace(":", "-")}`}>
        {cur === "ly" && <LayoutTab id={id} />}
        {cur === "content" && (Content ? <Content key={id} widget={w} editing mobile={false} /> : <p className={styles.soon}>{CFG.contentSoon(info.label, WIDGET_STAGE[w.kind])}</p>)}
        {pane && <pane.Pane key={id + pane.key} widget={w} editing mobile={false} />}
        {cur === "color" && <ColorPanel id={id} />}
        {cur === "text" && (
          <>
            <NameTab key={id + w.name} id={id} name={w.name} />
            {Text && <Text key={id + w.layout} widget={w} editing mobile={false} />}
          </>
        )}
      </div>
      <div className={styles.foot}>
        <div className={styles.tools}>
          {w.out && <Button onClick={() => d.find(id)}>{CFG.findHome}</Button>}
          {w.out ? <Button onClick={() => d.stash(id)}>{DRAWER.stash}</Button> : <Button onClick={() => d.takeOut(id)}>{DRAWER.takeOut}</Button>}
          <Button tone="danger" onClick={(e) => d.trash(id, e.currentTarget)}>
            {DRAWER.del}
          </Button>
        </div>
      </div>
    </>
  );
}

function LayoutTab({ id }: { id: string }) {
  const d = useDrawer();
  const toast = useToast();
  const w = d.widgets.find((x) => x.id === id);
  if (!w) return null;
  const info = KINDS[w.kind];
  const range = widthRange(w.kind);
  const pick = async (key: string, label: string) => {
    if (key === w.layout) return;
    const r = await widget_update(id, { layout: key });
    if (!r.ok) {
      toast.show(DRAWER.saveFailed);
      return;
    }
    await d.refresh();
    toast.show(CFG.layoutChanged(label));
  };
  return (
    <>
      <h3 className={styles.sec}>{CFG.layoutTitle}</h3>
      {info.layouts.length > 1 ? (
        <div className={styles.chips} role="radiogroup" aria-label={CFG.layoutTitle}>
          {info.layouts.map((l) => (
            <button key={l.key} type="button" role="radio" aria-checked={w.layout === l.key} className={styles.chip} onClick={() => void pick(l.key, l.label)}>
              {l.label}
            </button>
          ))}
        </div>
      ) : (
        <p className={styles.hint}>{w.kind === "todo" ? DRAWER.todoLayout : DRAWER.noLayout}</p>
      )}
      <h3 className={styles.sec}>{CFG.sizeTitle}</h3>
      {isBand(w.kind, w.layout) ? (
        <p className={styles.hint}>{CFG.bandSize}</p>
      ) : (
        <>
          <label className={styles.range}>
            <span>{CFG.width}</span>
            <input
              type="range"
              min={range.min}
              max={range.max}
              step={10}
              value={w.w}
              onPointerDown={d.mark}
              onKeyDown={(e) => {
                if (!e.repeat && e.key.startsWith("Arrow")) d.mark();
              }}
              onChange={(e) => d.resize(id, Number(e.target.value), false)}
            />
            <output>{w.w}px</output>
          </label>
          <p className={styles.hint}>{CFG.sizeHint}</p>
        </>
      )}
    </>
  );
}

function NameTab({ id, name }: { id: string; name: string }) {
  const d = useDrawer();
  const toast = useToast();
  const [v, setV] = useState(name);
  const [bad, setBad] = useState(false);
  const save = async () => {
    const n = v.trim();
    if (!n) {
      setBad(true);
      return;
    }
    setBad(false);
    if (n === name) return;
    const r = await widget_update(id, { name: n });
    if (!r.ok) {
      toast.show(DRAWER.saveFailed);
      return;
    }
    await d.refresh();
    toast.show(CFG.nameSaved);
  };
  return (
    <form
      className={styles.nameForm}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label htmlFor={`wname-${id}`} className={styles.sec}>
        {CFG.nameLabel}
      </label>
      <input
        id={`wname-${id}`}
        className={styles.input}
        value={v}
        maxLength={WIDGET_NAME_MAX}
        aria-invalid={bad || undefined}
        aria-describedby={`wname-${id}-hint`}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => void save()}
      />
      <p id={`wname-${id}-hint`} className={bad ? styles.err : styles.hint}>
        {bad ? CFG.nameBad : CFG.nameHint}
      </p>
    </form>
  );
}
