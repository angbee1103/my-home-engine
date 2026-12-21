"use client";

/**
 * 제어판 › 멤버 › [멤버] 탭(시안 12-5 · 12-6 p_m_list · D2 2-5 · 2-7 · 4-7 · D4 8장 멤버 탭).
 *
 * - 이름 찾기 · 역할로 거르기 · 쪽(PC 6 · 모바일 5 — MEMBER_PAGE).
 * - 줄마다: 이름 + 아이디 · 역할(바꿀 수 있으면 고르는 칸 → 확인 창 · 취소하면 칸이 원래 값으로) · 가입 · 마지막 접속 ·
 *   [다시 정하기 코드] · [내보내기]. 누가 무엇을 할 수 있는지는 줄마다 can()으로(주인 · 다른 공동 작성자 · 자기 자신 줄에는 버튼이 없어요).
 * - [다시 정하기 코드] → 확인 → 코드 창(닫으면 다시 못 봄) → [복사하고 닫기].
 * 누가 보나: 주인 · "멤버 관리"를 맡은 공동 작성자(member.list) — 문이 한 번 더 봐요.
 */

import { useMemo, useState } from "react";
import { Button } from "@/components/common/Button";
import { EmptyState } from "@/components/common/EmptyState";
import { useToast } from "@/components/common/toast/ToastProvider";
import { isOk } from "@/lib/auth/can";
import type { Role } from "@/lib/config/keys";
import { MEMBER_PAGE } from "@/lib/config/limits";
import { member_kick, member_list, member_reset_code, member_role } from "@/lib/data";
import type { AdminMember } from "@/lib/data/types";
import { useCan, useDoor, useRefreshDoors, useViewer } from "@/lib/data/useDoor";
import { useNarrow } from "@/lib/shell/useNarrow";
import { ADMIN_MEMBERS } from "@/lib/text/adminMembers";
import { daysAgo, yyDate } from "@/lib/text/date";
import { ROLE_LABEL } from "@/lib/text/labels";
import { useHasWorldBoard } from "@/features/world/useWorldHome";
import { AskDialog, type AskSpec } from "./AskDialog";
import home from "@/features/admin/home/home.module.css";
import styles from "./members.module.css";

const T = ADMIN_MEMBERS.list;
type Filter = "all" | "co" | "member" | "world_only";

/** 마지막 접속 글(시안 "지금 · 오늘 · 어제 · 3일 전 · 2주 전 · 한 달 전") */
export function lastSeenText(iso: string | null, now = new Date()): string {
  if (!iso) return T.never;
  const ms = now.getTime() - Date.parse(iso);
  if (ms >= 0 && ms < 5 * 60_000) return T.now;
  const n = daysAgo(iso, now);
  if (n === 0) return T.today;
  if (n === 1) return T.yesterday;
  if (n < 14) return T.daysAgo(n);
  if (n < 60) return T.weeksAgo(Math.floor(n / 7));
  return T.monthsAgo(Math.floor(n / 30));
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function MemberList() {
  const ask = useCan();
  const toast = useToast();
  const refresh = useRefreshDoors();
  const narrow = useNarrow();
  const { data: who } = useViewer();
  const me = who?.ok ? who.data : null;
  const canList = isOk(ask("member.list"));
  const q = useDoor<AdminMember[]>("member_list", [], member_list, canList);
  const all = useMemo(() => (q.data?.ok ? q.data.data : []), [q.data]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(1);
  const [dlg, setDlg] = useState<AskSpec | null>(null);
  const [shown, setShown] = useState<{ name: string; code: string } | null>(null);

  const worldOn = useHasWorldBoard(); // 세계 전용 멤버로 바꾸기는 세계형을 쓰는 홈에서만
  const hasWorld = worldOn || all.some((m) => m.role === "world_only");
  const filters: Filter[] = hasWorld ? ["all", "co", "member", "world_only"] : ["all", "co", "member"];
  const needle = query.trim();
  const list = all.filter((m) => (filter === "all" || m.role === filter) && (!needle || m.nickname.includes(needle)));
  const per = narrow ? MEMBER_PAGE.mobile : MEMBER_PAGE.pc;
  const pages = Math.max(1, Math.ceil(list.length / per));
  const cur = Math.min(page, pages);
  const rows = list.slice((cur - 1) * per, cur * per);

  const fail = (r: { ok: boolean; error?: string }) => toast.show(r.error === "notfound" ? ADMIN_MEMBERS.gone : ADMIN_MEMBERS.failed);

  const askRole = (m: AdminMember, to: Role) =>
    setDlg({
      title: T.roleTitle(m.nickname, ROLE_LABEL[to]),
      body: to === "co" ? T.roleBodyCo : to === "world_only" ? T.roleBodyWorld : T.roleBodyMember,
      ok: T.roleOk,
      testId: "member-role-ask",
      run: async () => {
        const r = await member_role(m.id, to);
        if (!r.ok) {
          fail(r);
          await refresh();
          return true;
        }
        await refresh();
        toast.show(T.roleDone);
        return true;
      },
    });

  const askKick = (m: AdminMember) =>
    setDlg({
      title: T.kickTitle(m.nickname),
      body: T.kickBody,
      ok: T.kick,
      danger: true,
      testId: "member-kick-ask",
      run: async () => {
        const r = await member_kick(m.id);
        await refresh();
        if (!r.ok) fail(r);
        else toast.show(T.kickDone);
        return true;
      },
    });

  const askCode = (m: AdminMember) =>
    setDlg({
      title: T.codeTitle(m.nickname),
      body: T.codeBody(m.nickname),
      ok: T.codeOk,
      testId: "member-code-ask",
      run: async () => {
        const r = await member_reset_code(m.id);
        if (!r.ok) {
          fail(r);
          return true;
        }
        setShown({ name: m.nickname, code: r.data.code });
        return true;
      },
    });

  if (!canList) return null;
  return (
    <div data-testid="member-list">
      <div className={styles.tbar}>
        <label className={styles.search}>
          <span className={styles.vh}>{T.search}</span>
          <input
            className={home.inp}
            value={query}
            placeholder={T.search}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            data-testid="member-search"
          />
        </label>
        <div className={home.segs} role="group" aria-label={T.filter}>
          {filters.map((f) => (
            <button
              key={f}
              type="button"
              className={home.seg}
              aria-pressed={filter === f}
              onClick={() => {
                setFilter(f);
                setPage(1);
              }}
            >
              {T.filters[f]}
            </button>
          ))}
        </div>
      </div>

      {q.data && !rows.length ? (
        <EmptyState text={T.empty} />
      ) : (
        <div className={styles.mtable} role="table" aria-label={T.table}>
          <div className={`${styles.mrow} ${styles.mhead}`} role="row">
            <span role="columnheader">{T.cols.name}</span>
            <span role="columnheader">{T.cols.role}</span>
            <span role="columnheader">{T.cols.joined}</span>
            <span role="columnheader">{T.cols.last}</span>
            <span role="columnheader">
              <span className={styles.vh}>{T.cols.act}</span>
            </span>
          </div>
          {rows.map((m) => {
            const self = me?.id === m.id;
            const target = { id: m.id, role: m.role };
            const canRole = (to: Role) => isOk(ask("member.role", { ...target, to, world_on: worldOn }));
            const opts = (["co", "member", "world_only"] as const).filter((r) => r !== m.role && canRole(r));
            const roleOpts: Role[] = opts.length ? [m.role, ...opts] : [];
            const canKick = !self && isOk(ask("member.kick", target));
            const canCode = !self && isOk(ask("member.resetcode", target));
            return (
              <div key={m.id} className={styles.mrow} role="row" data-testid={`member-row-${m.id}`}>
                <span role="cell" className={styles.mname}>
                  <b>{m.nickname}</b>
                  <span className={styles.sub}>{m.login_id}</span>
                </span>
                <span role="cell">
                  {roleOpts.length ? (
                    <select
                      className={styles.sel}
                      aria-label={T.roleOf(m.nickname)}
                      value={m.role}
                      onChange={(e) => {
                        const to = e.target.value as Role;
                        e.target.value = m.role; // 확인 창에서 취소하면 원래 값 그대로(D4 8장)
                        if (to !== m.role) askRole(m, to);
                      }}
                      data-testid={`member-role-${m.id}`}
                    >
                      {roleOpts.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABEL[r]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className={m.role === "owner" ? `${home.chip} ${home.chipAc}` : home.chip}>{ROLE_LABEL[m.role]}</span>
                  )}
                </span>
                <span role="cell" className={styles.small}>
                  <span className={styles.mlab}>{T.cols.joined} </span>
                  {m.joined_at ? yyDate(m.joined_at) : T.never}
                </span>
                <span role="cell" className={styles.small}>
                  <span className={styles.mlab}>{T.cols.last} </span>
                  {lastSeenText(m.last_seen_at)}
                </span>
                <span role="cell" className={styles.macts}>
                  {canCode ? (
                    <Button className={home.btnSm} onClick={() => askCode(m)} aria-label={T.codeOf(m.nickname)} data-testid={`member-code-${m.id}`}>
                      {narrow ? T.codeLong : T.code}
                    </Button>
                  ) : null}
                  {canKick ? (
                    <Button className={home.btnSm} tone="danger" onClick={() => askKick(m)} aria-label={T.kickOf(m.nickname)} data-testid={`member-kick-${m.id}`}>
                      {T.kick}
                    </Button>
                  ) : null}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {pages > 1 ? (
        <nav className={styles.pg} aria-label={T.pages}>
          {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
            <button key={n} type="button" className={styles.pgb} aria-current={n === cur ? "page" : undefined} onClick={() => setPage(n)}>
              {n}
            </button>
          ))}
        </nav>
      ) : null}
      <p className={home.hint} style={{ marginTop: 10 }}>
        {T.total(all.length, list.length)} {me?.role === "co" ? T.tailCo : T.tailOwner} {T.tailCode}
      </p>

      <AskDialog spec={dlg} onClose={() => setDlg(null)} />
      <AskDialog
        spec={
          shown
            ? {
                title: T.showTitle(shown.name),
                body: (
                  <>
                    <code className={styles.code} data-testid="member-code-value">
                      {shown.code}
                    </code>
                    <p>{T.showBody}</p>
                  </>
                ),
                ok: T.showCopy,
                cancel: T.showClose,
                testId: "member-code-show",
                run: async () => {
                  const ok = await copy(shown.code);
                  toast.show(ok ? T.copied(shown.code) : T.copyFailed);
                  return ok;
                },
              }
            : null
        }
        onClose={() => setShown(null)}
      />
    </div>
  );
}
