"use client";

import { useState } from "react";
import { isOk, type Action } from "@/lib/auth/can";
import { calendar_list, dday_list, trash_list, trash_purge, trash_restore } from "@/lib/data";
import { notifySessionChanged } from "@/lib/data/session";
import { useCan, useDoor } from "@/lib/data/useDoor";
import styles from "./peek.module.css";

/**
 * 주소로 바로 열어 볼 글 — 목록에 안 나오는 글(남의 비공개 · 휴지통 · 없는 글)이 "없는 것처럼" 똑같이 나오는지 보려고요.
 * 번호만 적어요(가짜 자료의 내용은 이 화면 코드에 넣지 않아요).
 */
const ADDRESSES = [
  { id: "p-일기-all", label: "일기 · 누구나 보는 글" },
  { id: "p-일기-member", label: "일기 · 멤버 공개 글" },
  { id: "p-일기-pw", label: "일기 · 비밀번호 글" },
  { id: "p-일기-private", label: "일기 · 밤송이의 비공개 글" },
  { id: "p-일기-owner-private", label: "일기 · 주인의 비공개 글" },
  { id: "p-일기-left-private", label: "일기 · 나간 멤버의 비공개 글" },
  { id: "p-일기-trashed", label: "일기 · 휴지통에 간 글" },
  { id: "p-없는-글", label: "진짜 없는 글" },
  { id: "p-기록-pw", label: "기록(숨기기 게시판) · 비밀번호 글" },
  { id: "p-기록-member", label: "기록(숨기기 게시판) · 멤버 공개 글" },
  { id: "p-사진-all", label: "사진첩(멤버부터) · 누구나 보는 글" },
  { id: "p-작업-all", label: "작업실(공동 작성자부터) · 누구나 보는 글" },
  { id: "p-old-1", label: "휴지통에 간 게시판 안의 글" },
];

/** 제어판 · 홈에서 이 사람에게 보일 것(D2 4-5) */
const ADMIN: [Action, string][] = [
  ["admin.enter", "제어판 들어가기"],
  ["account.self", "내 정보"],
  ["home.info", "홈 정보"],
  ["theme.manage", "테마 · 꾸미기 · 위젯 서랍"],
  ["board.manage", "게시판: 기본 · 목록 모양 · 새 게시판"],
  ["board.perm", "게시판: 권한 탭 · 지우기"],
  ["member.list", "멤버 탭"],
  ["join.approve", "가입 승인 탭"],
  ["join.config", "가입 방식 탭"],
  ["delegate.manage", "맡기기 탭"],
  ["trash.all", "모든 사람의 휴지통"],
  ["trash.empty", "휴지통 비우기"],
  ["backup.create", "백업 탭"],
  ["admin.misc", "버전 · 공지 · 연결 점검"],
  ["audit.view", "관리 기록"],
  ["notify.own", "알림(종 모양)"],
];

const refresh = () => notifySessionChanged(false);

export function SidePeek({ onOpen }: { onOpen: (id: string) => void }) {
  const ask = useCan();
  const [addr, setAddr] = useState(ADDRESSES[3]?.id ?? "");
  const [status, setStatus] = useState("");
  const trash = useDoor("trash_list", [], trash_list);
  const cal = useDoor("calendar_list", [], calendar_list);
  const dday = useDoor("dday_list", [], dday_list);

  const items = trash.data?.ok ? trash.data.data : null;
  const calendar = cal.data?.ok ? cal.data.data : null;
  const dd = dday.data?.ok ? dday.data.data : null;

  return (
    <>
      <section className={styles.box} aria-labelledby="peek-addr">
        <h2 id="peek-addr" className={styles.h2}>
          주소로 바로 열기
        </h2>
        <p className={styles.note}>목록에 안 나오는 글도 주소를 알면 열어 볼 수 있어요. 못 볼 글은 진짜 없는 글과 똑같이 나와야 해요.</p>
        <div className={styles.row}>
          <select className={styles.select} value={addr} onChange={(e) => setAddr(e.target.value)} aria-label="열어 볼 글">
            {ADDRESSES.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
          <button type="button" className={styles.btn} onClick={() => onOpen(addr)}>
            이 주소로 열기
          </button>
        </div>
      </section>

      <section className={styles.box} aria-labelledby="peek-admin">
        <h2 id="peek-admin" className={styles.h2}>
          이 사람에게 보이는 것
        </h2>
        <dl className={styles.answer} data-testid="admin-answers">
          {ADMIN.map(([a, label]) => (
            <div key={a} style={{ display: "contents" }}>
              <dt>{label}</dt>
              <dd>{isOk(ask(a as "admin.misc")) ? "보임" : "안 보임"}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className={styles.box} aria-labelledby="peek-trash">
        <h2 id="peek-trash" className={styles.h2}>
          휴지통 {items ? items.length : ""}
        </h2>
        {!items && <p className={styles.note}>휴지통이 없는 사람이에요(멤버부터 있어요).</p>}
        {items && items.length === 0 && <p className={styles.note}>휴지통이 비었어요</p>}
        <ul className={styles.list}>
          {items?.map((it) => {
            const t = { kind: it.kind, deleted_by: it.deleted_by, author_id: it.author_id, author_is_owner: it.author_is_owner, vis: it.vis, board_deleted: it.board_deleted };
            const restore = ask("trash.restore", t);
            const purge = ask("trash.purge", t);
            return (
              <li key={it.id}>
                <div className={styles.item} style={{ cursor: "default", flexWrap: "wrap" }}>
                  <span className={styles.itemMain}>
                    {it.kind === "board" ? "게시판 · " : it.kind === "comment" ? "댓글 · " : ""}
                    {it.label}
                    {it.private_mark && " · 비공개"} <span className={styles.small}>· {it.deleted_by_name ?? "나간 멤버"} · {it.days_left}일 남음</span>
                  </span>
                  {restore.result !== "hidden" && (
                    <button
                      type="button"
                      className={styles.btn}
                      disabled={!isOk(restore)}
                      title={restore.result === "blocked" ? "게시판이 휴지통에 있어요 · 게시판부터 되살려요" : undefined}
                      onClick={async () => {
                        const r = await trash_restore([it.id]);
                        setStatus(r.ok ? "되살렸어요" : "되살릴 수 없어요");
                        refresh();
                      }}
                    >
                      되살리기
                    </button>
                  )}
                  {isOk(purge) && (
                    <button
                      type="button"
                      className={styles.btn}
                      onClick={async () => {
                        const r = await trash_purge([it.id]);
                        setStatus(r.ok ? "영구 삭제했어요" : "지울 수 없어요");
                        refresh();
                      }}
                    >
                      영구 삭제
                    </button>
                  )}
                  {restore.result === "blocked" && <span className={styles.small}>게시판이 휴지통에 있어요 · 게시판부터 되살려요</span>}
                </div>
              </li>
            );
          })}
        </ul>
        {status && <p className={styles.status}>{status}</p>}
      </section>

      <section className={styles.box} aria-labelledby="peek-cal">
        <h2 id="peek-cal" className={styles.h2}>
          캘린더 · D-day
        </h2>
        <p className={styles.note} data-testid="calendar-answer">
          일정: {calendar ? (calendar.visible ? `${calendar.events.length}개 — ${calendar.events.map((e) => e.name).join(" · ")}` : "안 옴(날짜와 공휴일만)") : "…"}
        </p>
        <p className={styles.note} data-testid="dday-answer">
          디데이: {dd ? (dd.visible ? `${dd.ddays.length}개 — ${dd.ddays.map((e) => e.name).join(" · ")}` : "안 옴(D-day 위젯이 통째로 안 보임)") : "…"}
        </p>
      </section>
    </>
  );
}
