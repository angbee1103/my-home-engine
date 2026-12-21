import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { _setHashCostForTests } from "@/lib/server/password";
import { KB, doorMeter } from "../budget/meter";
import { SEED_HASH_LOGN } from "../seed/seedDb";
import { browserKit } from "./browser";
import { connect } from "./helpers";

/**
 * 실험(D8 10장) — B4: 13(역할을 매번 읽어도 목록이 빠른지 — 글 1,000개) · 14(한글 검색) · "화면 하나가 DB에서 받는 양"(24 문서 5-1).
 * 시험용 게시판 하나에 지어낸 글 1,000개를 넣고 재 본 뒤 지워요. 숫자는 이 컴퓨터(DB가 같은 컴퓨터)의 값이에요 — D10-B4에 적어요.
 */
const sql = connect(6);
_setHashCostForTests(SEED_HASH_LOGN);
let metering: ReturnType<typeof doorMeter> | null = null;
const { Browser } = browserKit(sql, () => metering);

const BOARD = "b-exp-1000";
const N = 1000;
const VIS = ["all", "all", "all", "member", "password", "private"] as const;
const WHO = ["u-owner", "u-co", "u-mem1", "u-mem2"];
const WORDS = ["산책", "은행잎", "가을", "단풍", "고양이", "바다", "편지", "Coffee", "TRPG", "세션"];

beforeAll(async () => {
  await sql`insert into app.boards (id, t, kind, name, ord, view, write, comments, list_theme, per_pc, per_mob) values (${BOARD}, 'board', 'posting', '실험 게시판', 99, 'all', 'member', 'on', 'list', 12, 8)`;
  const rows = Array.from({ length: N }, (_, i) => {
    const w = WORDS[i % WORDS.length]!;
    const body = `${w} 이야기 ${i}번째 — 오늘은 ${WORDS[(i * 7) % WORDS.length]}에 대해 적어 봐요. `.repeat(8);
    return {
      id: `p-exp-${String(i).padStart(4, "0")}`,
      board_id: BOARD,
      kind: "posting",
      author_id: WHO[i % WHO.length]!,
      title: `${w} 기록 ${i}`,
      vis: VIS[i % VIS.length]!,
      tags: [w, i % 2 ? "짝" : "홀"],
      search_text: `${w} 기록 ${i} ${body} ${w}`,
      data: sql.json({ v: 1, body: { v: 1, blocks: [{ t: "p", c: [{ text: body }] }] }, frame: true, comments: { on: true, photos: false } } as never),
      created_at: new Date(Date.UTC(2026, 0, 1) + i * 3_600_000),
      updated_at: new Date(Date.UTC(2026, 0, 1) + i * 3_600_000),
    };
  });
  for (let i = 0; i < rows.length; i += 200) {
    const part = rows.slice(i, i + 200);
    await sql`insert into app.posts ${sql(part, "id", "board_id", "kind", "author_id", "title", "vis", "tags", "search_text", "data", "created_at", "updated_at")}`;
  }
  await sql`analyze app.posts`;
});

afterAll(async () => {
  await sql`delete from app.boards where id = ${BOARD}`; // 글은 같이 지워져요(on delete cascade)
  await sql`vacuum full app.posts`; // 지운 자리를 비워 둬요(뒤의 DB 크기 시험이 이 실험의 몫을 세지 않게)
  await sql.end();
});

async function timeIt(n: number, fn: () => Promise<unknown>): Promise<{ mid: number; p90: number }> {
  const ms: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = performance.now();
    await fn();
    ms.push(performance.now() - t);
  }
  ms.sort((a, b) => a - b);
  return { mid: ms[Math.floor(n / 2)]!, p90: ms[Math.floor(n * 0.9)]! };
}

describe("실험 13 — 글 1,000개 게시판의 목록(역할을 매번 DB에서 읽어도)", () => {
  it("사람마다 목록 한 쪽 · 글 하나 · 검색의 빠르기와 DB에서 받는 양", async () => {
    const out: string[] = [];
    for (const who of ["guest", "member1", "owner"] as const) {
      const b = new Browser();
      if (who !== "guest") await b.signIn(who);
      const list = await timeIt(10, () => b.call("list_posts", BOARD, {}));
      const page9 = await timeIt(10, () => b.call("list_posts", BOARD, { page: 9 }));
      const post = await timeIt(10, () => b.call("get_post", "p-exp-0500"));
      const m = doorMeter();
      metering = m;
      const r = await b.call("list_posts", BOARD, {});
      const listUse = { ...m.used };
      m.reset();
      await b.call("get_post", "p-exp-0500");
      const postUse = { ...m.used };
      metering = null;
      const data = r.body.data as { total: number; all: number };
      expect(r.body.ok).toBe(true);
      out.push(
        `${who}: 목록(전체 ${data.all}) 가운데값 ${list.mid.toFixed(1)}ms · 90% ${list.p90.toFixed(1)}ms · 9쪽 ${page9.mid.toFixed(1)}ms · DB에서 ${(listUse.dbBytes / KB).toFixed(1)}KB(물음 ${listUse.queries}번) · 브라우저로 ${(listUse.outBytes / KB).toFixed(1)}KB` +
          ` / 글 하나 ${post.mid.toFixed(1)}ms · DB에서 ${(postUse.dbBytes / KB).toFixed(1)}KB`,
      );
      // 목록이 0.5초를 넘으면 안 돼요(같은 컴퓨터의 DB 기준 · 진짜 서버는 DB까지 오가는 몫이 더해져요)
      expect(list.p90).toBeLessThan(500);
    }
    console.log(`[실험 13] 글 ${N}개\n  ${out.join("\n  ")}`);
  });
});

describe("실험 13 덧 — 읽기 규칙이 줄마다가 아니라 물음마다 한 번 셈하나", () => {
  it("글 표의 읽기 규칙: 볼 수 있는 게시판 · 역할 · 통과표를 묻는 함수가 물음 계획에서 한 번(InitPlan)으로 돌아요", async () => {
    const plan = await sql.begin(async (tx) => {
      await tx`select set_config('app.viewer_id', 'u-mem1', true), set_config('app.pass_key', '', true), set_config('role', 'app_reader', true)`;
      return (await tx`explain (analyze, costs off, timing off) select id from app.posts where board_id = ${BOARD}`).map((r) => r["QUERY PLAN"] as string).join("\n");
    });
    console.log(`[실험 13 덧] 물음 계획(멤버 1):\n${plan}`);
    expect(plan).toMatch(/InitPlan/);
    expect(plan).not.toMatch(/SubPlan/);
  });
});

describe("실험 14 — 한글 검색", () => {
  it("한 음절 · 두 음절 · 띄어쓰기 · 영어 큰 · 작은 글자 · 없는 말 — 맞는 글 수와 빠르기", async () => {
    const b = new Browser();
    await b.signIn("owner");
    const cases: [string, (t: string) => boolean][] = [
      ["산", (t) => t.includes("산")],
      ["은행", (t) => t.includes("은행")],
      ["단풍 기록", (t) => t.includes("단풍 기록")],
      ["coffee", (t) => t.toLowerCase().includes("coffee")],
      ["COFFEE", (t) => t.toLowerCase().includes("coffee")],
      ["ㄱ", (t) => t.includes("ㄱ")], // 자음만으로는 안 찾아요(글자 그대로 찾기 — 초성 검색은 없음)
      ["없는말", () => false],
    ];
    const all = await sql`select id, search_text from app.posts where board_id = ${BOARD}`;
    const out: string[] = [];
    for (const [q, want] of cases) {
      const t = await timeIt(10, () => b.call("list_posts", BOARD, { q }));
      const r = await b.call("list_posts", BOARD, { q, all: true });
      const got = (r.body.data as { all: number; total: number }).total;
      const expected = all.filter((x) => want(x.search_text as string)).length;
      expect(got, q).toBe(expected);
      out.push(`"${q}" → ${got}개 · 가운데값 ${t.mid.toFixed(1)}ms`);
    }
    console.log(`[실험 14] 주인 · 글 ${N}개: ${out.join(" / ")}`);
  });
});
