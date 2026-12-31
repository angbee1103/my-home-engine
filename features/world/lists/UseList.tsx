"use client";
/** 쓰는 곳의 이름들 — 누르면 그 항목으로 · 진입과 장소는 그 편집 화면으로(세계 설정은 이름만) */
import { Button } from "@/components/common/Button";
import type { ListKind } from "@/lib/world/keys";
import { isListNow } from "@/lib/world/lists/kinds";
import type { ListUse } from "@/lib/world/lists/types";
import { KIND_NAME, LT } from "@/lib/world/textList";
import { UseLink } from "../gm/GmWhere";
import styles from "./lists.module.css";

const U = LT.uses;
const nameOf = (u: ListUse) => (u.at === "set" ? U.at.set : u.at === "list" ? `${KIND_NAME[u.kind!]} · ${u.kind === "threshold" ? KIND_NAME.threshold : u.n || LT.noName}` : `${U.at[u.at]} · ${u.n}`);

export function UseList({ refs, go }: { refs: readonly ListUse[]; go: (k: ListKind, it: string) => void }) {
  return (
    <ul className={styles.uses}>
      {refs.map((u) => (
        <li key={`${u.at}${u.id}`}>{u.at === "list" && isListNow(u.kind) ? <Button onClick={() => go(u.kind!, u.id)}>{nameOf(u)}</Button> : u.at === "entry" || u.at === "place" ? <UseLink at={u.at} id={u.id}>{nameOf(u)}</UseLink> : <span>{nameOf(u)}</span>}</li>
      ))}
    </ul>
  );
}
