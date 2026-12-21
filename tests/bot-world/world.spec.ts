import { writeFileSync, appendFileSync } from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { CFG, GM_ID, GM_PW, MEM_ID, MEM_PW, SEEN_SCRIPT, URL_, WORLD_NAME, counts, door, doorTimes, jitter, kst, login, must, nap, sec, seenOf, setHidden, stat, table, write } from "./kit";

/**
 * 세계형 봇 시연(5단계 끝 · 28 문서 "더함" ① · D11-W5-1 11-5 ①) — 시험용 홈(진짜 Supabase 실시간)에 진짜 브라우저 여럿을 같이 붙여요.
 * 봐요: ① 한 사람이 말하거나 방을 옮기면 다른 화면에 새로 고침 없이 뜨는 데 걸린 시간 ② 연결이 끊겼다 · 탭이 뒤로 갔다 돌아오면 놓친 줄이 다 오나
 * ③ 여럿이 같은 순간에 누르면 한 번만 되나 ④ 해금 누르기(300곳 세계)의 느린 한 번 ⑤ 문마다 걸린 시간 · 요청 수(Vercel · Supabase 사용량과 견줘요).
 *
 * - 봇은 「봇 시연 세계」 하나만 써요(없으면 만들고, 있으면 다시 써요). 다른 세계는 건드리지 않아요.
 * - GM = BOT_GM_ID(세계를 만들 수 있는 홈 멤버) · 참여자 = BOT_MEMBER_ID로 로그인한 브라우저 BOT_PEOPLE개(브라우저마다 캐릭터 하나).
 * - 돌 때마다 새 대화방 하나를 만들고 끝에 완료해요(열린 방이 쌓이지 않게).
 * - 진짜 홈(Production)에는 못 돌아요 — 미리보기 주소(…-git-…vercel.app)만(이 컴퓨터에서 미리 돌릴 때만 BOT_ALLOW_ANY=1).
 */
const RUN = Math.random().toString(36).slice(2, 6).padEnd(4, "0");
const LAB_BIG_ENTRY = "큰 세계 해금하기";
const SIMPLE = ["글 · 모두 · 누른 사람만", "확률 50 · 30 · 나머지", "효과 · 모두 체력 +5", "판정 · 꼭 성공"];
type Chip = { id: string; name: string };
type Entries = { chips: Record<string, Chip[]>; gm: Chip[] | null };
type Place = { id: string; name: string | null };

/** 캐릭터 한 명(새 세계의 처음 규칙 — 주스탯 넷 · 총점 25 · 특성 포인트 3). 규칙이 다르면 고르게 나눠요 */
function draft(name: string, rules: { stats: { id: string }[]; total: number; traits: { id: string }[]; trN: number }) {
  const n = rules.stats.length;
  const stats = Object.fromEntries(rules.stats.map((s, i) => [s.id, Math.floor(rules.total / n) + (i < rules.total % n ? 1 : 0)]));
  const traits = Object.fromEntries(rules.traits.map((t, i) => [t.id, i < rules.trN ? 1 : 0]).filter(([, v]) => v));
  return { name, pic: null, profile: {}, stats, traits, skill: { n: "기다리기", d: "봇이에요" } };
}

/** 세계형 게시판 찾기 — 내 세계가 있으면 그 게시판, 없으면 홈 메뉴의 게시판을 하나씩 물어봐요 */
async function findBoard(page: Page): Promise<string | null> {
  const mine = await door<{ board: string }[]>(page, "w_mine", []);
  if (mine.ok && mine.data.length) return mine.data[0]!.board;
  await page.goto("/");
  const hrefs = await page.locator('a[href^="/b/"]').evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href")!.split(/[/?#]/)[2]!).filter(Boolean))]);
  for (const b of hrefs) if ((await door(page, "w_list", [b])).ok) return b;
  return null;
}

/** (이 컴퓨터에서 미리 돌릴 때만 · BOT_MAKE_BOARD=1) 주인이 세계형을 켜고 게시판을 하나 만들어요 */
async function makeBoard(page: Page): Promise<string> {
  await door(page, "w_home_set", [{ on: true, makers: "member" }]);
  await page.goto("/admin/boards");
  await page.getByTestId("board-add").click();
  await page.getByTestId("board-new-name").fill("봇 세계형");
  await page.getByTestId("board-new").getByRole("button", { name: "세계형", exact: true }).click();
  await page.getByTestId("board-new-ok").click();
  await expect(page).toHaveURL(/board=/);
  return new URL(page.url()).searchParams.get("board")!;
}

test("세계형 봇 시연 — 여럿이 동시에 · 실시간 · 연결 끊김 · 해금 누르기", async ({ browser }) => {
  test.setTimeout((CFG.minutes + 25) * 60_000);
  expect(URL_, "BOT_URL이 비었어요").toMatch(process.env.BOT_ALLOW_ANY ? /^https?:\/\// : /^https:\/\//);
  if (!process.env.BOT_ALLOW_ANY) expect(URL_, "미리보기 주소(…-git-…vercel.app)에서만 돌아요 — 진짜 홈 보호").toMatch(/-git-.+\.vercel\.app\/?$/);
  expect(GM_ID && GM_PW && MEM_ID && MEM_PW, "BOT_GM_ID · BOT_GM_PW · BOT_MEMBER_ID · BOT_MEMBER_PW가 있어야 해요").toBeTruthy();
  const started = new Date();
  const notes: string[] = [];
  const errors: string[] = [];

  /* ── 사람: GM 하나 + 참여자 브라우저 P개(로그인은 처음 한 번씩) ── */
  const gm = await login(browser, GM_ID, GM_PW);
  const ppl: Awaited<ReturnType<typeof login>>[] = [];
  for (let i = 0; i < CFG.people; i++) ppl.push(await login(browser, MEM_ID, MEM_PW));
  for (const p of [gm, ...ppl]) p.page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));

  /* ── 세계 · 캐릭터 · 방 ── */
  let board = await findBoard(gm.page);
  if (!board && process.env.BOT_MAKE_BOARD === "1") board = await makeBoard(gm.page);
  if (!board) throw new Error("세계형 게시판을 못 찾았어요 — GM 계정이 볼 수 있는 세계형 게시판이 하나 있어야 해요");
  const list = await must(door<{ cards: { id: string; name: string }[] }>(gm.page, "w_list", [board]), "세계 목록");
  let world = list.cards.find((c) => c.name === WORLD_NAME)?.id ?? "";
  if (!world) {
    world = (await must(write<{ id: string }>(gm.page, "w_create", [{ board, name: WORLD_NAME, one: "봇이 실시간을 재는 곳이에요" }]), "세계 만들기")).id;
    notes.push("봇 세계를 새로 만들었어요");
  }
  const d = await must(door<{ approve: string; per_char: number; status: string }>(gm.page, "w_get", [world]), "세계 읽기");
  const patch: Record<string, { from: unknown; to: unknown }> = {};
  if (d.approve !== "auto") patch.approve = { from: d.approve, to: "auto" };
  if (d.per_char !== 0) patch.per_char = { from: d.per_char, to: 0 };
  if (Object.keys(patch).length) await must(write(gm.page, "w_save", [world, patch]), "세계 설정(승인 자동 · 한 사람당 캐릭터 제한 없음)");
  if (d.status === "prep") await must(write(gm.page, "w_status", [world, "prep", "live"]), "진행 중으로");

  type Play = { rules: Parameters<typeof draft>[1]; chars: { id: string; name: string; mine: boolean; gone: boolean; body: string }[] };
  const mp = ppl[0]!.page;
  // 규칙은 GM 쪽 화면에서(아직 캐릭터가 없는 참여자는 세계 안을 못 읽어요) · 참여자의 캐릭터는 참여자 화면에서
  const rules = (await must(door<Play>(gm.page, "w_play", [world]), "GM 화면 열기")).rules;
  const mine = async (): Promise<Play["chars"]> => {
    const r = await door<Play>(mp, "w_play", [world]);
    return r.ok ? r.data.chars : [];
  };
  let have = await mine();
  for (let i = 0; i < CFG.people; i++) {
    const name = `봇 ${i + 1}`;
    if (have.some((c) => c.mine && c.name === name && !c.gone && c.body !== "dead")) continue;
    await must(write(mp, "w_char_make", [world, null, draft(name, rules)]), `캐릭터 ${name} 만들기`);
    have = await mine();
  }
  const play = { chars: have };
  const chars = Array.from({ length: CFG.people }, (_, i) => play.chars.find((c) => c.mine && c.name === `봇 ${i + 1}` && !c.gone)!.id);
  const room = (await must(write<{ id: string }>(gm.page, "w_room_make", [world, { name: `봇 방 ${RUN}`, mode: "all", hidden: false, chars }]), "대화방 만들기")).id;
  await must(write(gm.page, "w_lab", [room, "blocks", null]), "블록 연습실");
  await must(write(gm.page, "w_lab", [room, "places", null]), "장소 연습실");
  let ent = await must(door<Entries>(gm.page, "w_entries", [room]), "진입 줄");
  let big = ent.gm?.find((e) => e.name === LAB_BIG_ENTRY)?.id ?? null;
  if (!big && CFG.big) {
    await must(write(gm.page, "w_lab", [room, "bigworld", "s300"]), "큰 세계(300곳)");
    ent = await must(door<Entries>(gm.page, "w_entries", [room]), "진입 줄 다시");
    big = ent.gm?.find((e) => e.name === LAB_BIG_ENTRY)?.id ?? null;
    notes.push("300곳 큰 세계를 놓았어요");
  }
  const pv = await must(door<{ list: Place[] }>(gm.page, "w_places", [world, room, ""]), "지도");
  const yard = pv.list.find((p) => p.name === "실험 마당")?.id;
  const rest = pv.list.find((p) => p.name === "쉼터")?.id;
  // 진입 칩은 캐릭터의 주인에게만 와요 — 참여자 화면에서 읽어요
  const pent = await must(door<Entries>(mp, "w_entries", [room]), "참여자 진입 줄");
  const chipOf = (char: string, name: string) => pent.chips[char]?.find((c) => c.name === name)?.id ?? null;

  /* ── 모두 그 방을 열어요(새 줄이 뜬 때를 적는 눈 + 실시간으로 이어질 때까지) ── */
  const pages = [gm.page, ...ppl.map((p) => p.page)];
  const who = (i: number) => (i === 0 ? "GM" : `참여자 ${i}`);
  await Promise.all([gm, ...ppl].map((p) => p.ctx.addInitScript(SEEN_SCRIPT)));
  // 실시간 소식이 브라우저에 닿은 때(화면에 뜨기 전 — 화면은 흐름 줄 뒤에서 1초씩 기다릴 수 있어요 · useStagger)
  const wire: Record<string, number>[] = [gm, ...ppl].map(() => ({}));
  [gm, ...ppl].forEach((p, i) =>
    p.page.on("websocket", (ws) =>
      ws.on("framereceived", (f) => {
        const m = /#(\d+)·([a-z0-9]{4})/.exec(String(f.payload));
        if (m) wire[i]![`${m[1]}·${m[2]}`] ??= Date.now();
      }),
    ),
  );
  const linkMs: number[] = [];
  await Promise.all(
    pages.map(async (page) => {
      const t0 = Date.now();
      await page.goto(`/b/${board}/${world}/play?r=${room}`);
      await expect(page.getByTestId("typing")).toBeAttached({ timeout: 60_000 });
      await expect(page.getByTestId("room-fresh")).toHaveCount(0, { timeout: 60_000 });
      linkMs.push(Date.now() - t0);
    }),
  );
  await nap(2000);
  /* ── ④ 해금 누르기(GM · 이어서 N번) + 화면 문 셋(참여자 · 5번씩) ── */
  const press0: number[] = [];
  if (big) for (let i = 0; i < CFG.pressN; i++) press0.push((await write(gm.page, "w_press", [room, big, null, null])).ms);
  const view: Record<string, number[]> = { w_play: [], w_places: [], w_entries: [] };
  for (let i = 0; i < 5; i++) {
    view.w_play!.push((await door(mp, "w_play", [world])).ms);
    view.w_places!.push((await door(mp, "w_places", [world, room, ""])).ms);
    view.w_entries!.push((await door(mp, "w_entries", [room])).ms);
  }

  /* ── ③ 같은 순간에 누르기 ── */
  const once = chipOf(chars[0]!, "방마다 1번");
  const same: { ok: number; why: string[] } = { ok: 0, why: [] };
  if (once) {
    const rs = await Promise.all(ppl.map((p, i) => write(p.page, "w_press", [room, chipOf(chars[i]!, "방마다 1번"), chars[i], null])));
    same.ok = rs.filter((r) => r.ok).length;
    same.why = rs.filter((r) => !r.ok).map((r) => r.reason);
  }
  const twinChip = chipOf(chars[0]!, "캐릭터마다 1번");
  let twin = { ok: 0, lines: -1 };
  if (twinChip) {
    const key = Buffer.from(crypto.getRandomValues(new Uint8Array(18))).toString("base64url");
    const rs = await Promise.all([door(mp, "w_press", [room, twinChip, chars[0], null], key), door(mp, "w_press", [room, twinChip, chars[0], null], key)]);
    twin.ok = rs.filter((r) => r.ok).length;
  }
  await nap(4000);
  // 서버에 적힌 줄로 세요(화면은 흐름 줄을 1초씩 늦게 띄워서 아직 안 보일 수 있어요)
  const recent = await must(door<{ lines: { text: string }[] }>(gm.page, "w_msgs", [room, null]), "최근 줄");
  const linesWith = async (t: string) => recent.lines.filter((l) => l.text.includes(t)).length;
  const onceLines = await linesWith("이 방에서 한 번이에요.");
  if (twinChip) twin = { ...twin, lines: await linesWith("캐릭터마다 한 번이에요.") };

  /* ── 장소 이동 → 다른 화면의 위치 줄 ── */
  const moveMs: number[] = [];
  let at = yard ?? null;
  const moveOnce = async () => {
    if (!yard || !rest) return;
    const to = at === rest ? yard : rest;
    const name = to === rest ? "쉼터" : "실험 마당";
    const t0 = Date.now();
    const r = await write(gm.page, "w_move", [room, to, at, "gm"]);
    if (!r.ok) return void notes.push(`옮기기 막힘: ${r.reason}`);
    at = to;
    await Promise.all(
      ppl.map(async (p) => {
        const ok = await p.page.waitForFunction((n) => document.querySelector('[data-testid="room-place"]')?.textContent?.includes(n), name, { timeout: 30_000 }).then(() => true, () => false);
        if (ok) moveMs.push(Date.now() - t0);
        else notes.push("옮긴 위치가 30초 안에 안 뜬 화면이 있어요");
      }),
    );
  };
  for (let i = 0; i < 3; i++) {
    await moveOnce();
    await nap(1500);
  }

  /* ── ①② 여럿이 같이(CFG.minutes분) — 말하기 · 누르기 · 지도 + 끊김 · 뒤로 간 탭 ── */
  const sent: { k: string; t0: number; from: number }[] = [];
  const pressLoad: number[] = [];
  const pressWhy: Record<string, number> = {};
  const paused = new Set<number>();
  let seq = 0;
  const loadStart = Date.now();
  const end = loadStart + CFG.minutes * 60_000;
  const offPage = CFG.people; // 마지막 참여자(pages 번호)
  const hidePage = CFG.people - 1;
  const win: Record<"off" | "hide", { page: number; a: number; b: number } | null> = { off: null, hide: null };

  const person = async (i: number) => {
    const page = pages[i]!;
    const char = chars[i - 1]!;
    while (Date.now() < end) {
      await jitter(CFG.gapMs);
      if (paused.has(i) || Date.now() >= end) continue;
      const dice = Math.random();
      if (dice < 0.75) {
        const k = `${++seq}·${RUN}`;
        await page.getByTestId("say").fill(`봇 ${i}의 말 #${k}`);
        sent.push({ k, t0: Date.now(), from: i });
        await page.getByTestId("say").press("Enter");
      } else if (dice < 0.9) {
        const chip = chipOf(char, SIMPLE[Math.floor(Math.random() * SIMPLE.length)]!);
        if (!chip) continue;
        const r = await write(page, "w_press", [room, chip, char, null]);
        pressWhy[r.ok ? "됨" : r.reason] = (pressWhy[r.ok ? "됨" : r.reason] ?? 0) + 1;
      } else await door(page, "w_places", [world, room, ""]);
    }
  };
  const gmLoop = async () => {
    let n = 0;
    while (Date.now() < end) {
      await jitter(15_000);
      if (Date.now() >= end) break;
      if (big) pressLoad.push((await write(gm.page, "w_press", [room, big, null, null])).ms);
      if (++n % 3 === 0) await moveOnce();
    }
  };
  const trouble = async () => {
    // 4분의 1 지점: 마지막 참여자의 연결을 끊었다 붙여요 · 5분의 3 지점: 그 앞 참여자의 탭을 뒤로 보냈다 앞으로
    await nap(Math.max(0, loadStart + (end - loadStart) * 0.25 - Date.now()));
    paused.add(offPage);
    await ppl[offPage - 1]!.ctx.setOffline(true);
    win.off = { page: offPage, a: Date.now(), b: 0 };
    await nap(CFG.offSec * 1000);
    await ppl[offPage - 1]!.ctx.setOffline(false);
    win.off.b = Date.now();
    paused.delete(offPage);
    if (hidePage >= 1 && hidePage !== offPage) {
      await nap(Math.max(0, loadStart + (end - loadStart) * 0.6 - Date.now()));
      paused.add(hidePage);
      await setHidden(pages[hidePage]!, true);
      win.hide = { page: hidePage, a: Date.now(), b: 0 };
      await nap(CFG.hideSec * 1000);
      await setHidden(pages[hidePage]!, false);
      win.hide.b = Date.now();
      paused.delete(hidePage);
    }
  };
  await Promise.all([...ppl.map((_, j) => person(j + 1)), gmLoop(), trouble()]);
  await nap(25_000); // 마지막 글 · 놓친 글이 다 오게

  /* ── 견주기 ── */
  const seen = await Promise.all(pages.map((p) => seenOf(p)));
  const arrive: number[] = [];
  const wireMs: number[] = [];
  const perPage: number[][] = pages.map(() => []);
  let missing = 0;
  const missWho: string[] = [];
  const catchUp = { off: [] as number[], hide: [] as number[], offEarly: 0, hideEarly: 0, offN: 0, hideN: 0 };
  for (const s of sent) {
    for (let r = 0; r < pages.length; r++) {
      if (r === s.from) continue;
      const t = seen[r]!.seen[s.k];
      // 뒤로 간 탭은 LIVE.hideSec(20초) 뒤에야 끊어요 — 그 앞의 글은 셈에서 빼고(평소처럼 와요), 그 뒤의 글만 "놓친 것"으로
      const from = (x: "off" | "hide") => (x === "hide" ? win.hide!.a + 22_000 : win.off!.a - 1000);
      const inWin = (x: "off" | "hide") => win[x]?.page === r && s.t0 >= win[x]!.a - 1000 && s.t0 <= win[x]!.b;
      if (inWin("hide") && s.t0 < from("hide")) continue;
      const w = (["off", "hide"] as const).find((x) => inWin(x) && s.t0 >= from(x));
      if (t === undefined) {
        missing++;
        if (missWho.length < 8) missWho.push(`${who(r)} ← #${s.k}`);
        continue;
      }
      if (w) {
        if (w === "off") catchUp.offN++;
        else catchUp.hideN++;
        if (t < win[w]!.b) {
          if (w === "off") catchUp.offEarly++;
          else catchUp.hideEarly++;
        } else catchUp[w].push(t - win[w]!.b);
        continue;
      }
      arrive.push(t - s.t0);
      const wt = wire[r]![s.k];
      if (wt !== undefined) wireMs.push(wt - s.t0);
      perPage[r]!.push(t - s.t0);
    }
  }
  if (process.env.BOT_DEBUG) console.log("GM 화면 늦음(보낸 때 초:늦은 초)", sent.map((x) => `${Math.round((x.t0 - loadStart) / 1000)}s:${seen[0]!.seen[x.k] ? Math.round((seen[0]!.seen[x.k]! - x.t0) / 100) / 10 : "-"}`).join(" "));
  const dups = seen.reduce((n, s) => n + Object.keys(s.dup).length, 0);
  await must(write(gm.page, "w_room_done", [room, true]), "방 완료");
  const ended = new Date();

  /* ── 결과 표 ── */
  const a = stat(arrive);
  const p0 = press0.length ? press0 : [];
  const pl = stat([...p0.slice(1), ...pressLoad]);
  const md: string[] = [];
  md.push(table(["항목", "값"], [
    ["언제(한국 시간)", `${kst(started)} ~ ${kst(ended)}`],
    ["같이 쓴 시간", `${CFG.minutes}분 (GM 1 + 참여자 ${CFG.people} · 평균 ${CFG.gapMs / 1000}초마다 한 가지)`],
    ["세계 · 방", `${WORLD_NAME} · 봇 방 ${RUN}${notes.length ? ` · ${notes.join(" · ")}` : ""}`],
    ["화면을 열고 실시간으로 이어지기까지", `가운데 ${sec(stat(linkMs).mid)} · 가장 느림 ${sec(stat(linkMs).max)}`],
    ["보낸 봇 글", `${sent.length}줄`],
    ["실시간 소식이 다른 브라우저에 닿기까지", (() => { const x = stat(wireMs); return `${x.n}번 · 가운데 ${sec(x.mid)} · 90% ${sec(x.p90)} · 가장 느림 ${sec(x.max)}`; })()],
    ["**다른 화면에 뜨기까지(새로 고침 없이)**", `${a.n}번 · 가운데 **${sec(a.mid)}** · 90% ${sec(a.p90)} · 가장 느림 ${sec(a.max)} (흐름 줄 뒤에서는 1초씩 기다려요)`],
    ["안 온 것 · 두 번 뜬 것", `**${missing} · ${dups}**${missWho.length ? ` (${missWho.join(", ")})` : ""}`],
    [`연결 끊김 ${CFG.offSec}초(${who(offPage)})`, win.off ? `그사이 글 ${catchUp.offN}줄 · 다시 이어진 뒤 다 오기까지 가장 느림 ${sec(stat(catchUp.off).max)} · 끊긴 동안 온 것 ${catchUp.offEarly}` : "안 함"],
    [`탭을 뒤로 ${CFG.hideSec}초(${who(hidePage)})`, win.hide ? `끊긴 뒤(20초 지나서)의 글 ${catchUp.hideN}줄 · 앞으로 온 뒤 다 오기까지 가장 느림 ${sec(stat(catchUp.hide).max)} · 뒤에 있는 동안 온 것 ${catchUp.hideEarly}` : "안 함"],
    ["방 옮기기 → 다른 화면 위치 줄", moveMs.length ? `${moveMs.length}번 · 가운데 ${sec(stat(moveMs).mid)} · 가장 느림 ${sec(stat(moveMs).max)}` : "안 함"],
    ["**같은 순간에 누르기** — 방마다 1번 × " + CFG.people + "명", once ? `된 것 **${same.ok}** · 대화 줄 **${onceLines}** · 막힌 까닭 ${same.why.join(", ") || "-"}` : "진입 없음"],
    ["**같은 번호표로 두 번**(끊겨서 다시 보낸 것)", twinChip ? `답 ${twin.ok} / 2 · 대화 줄 **${twin.lines}**` : "진입 없음"],
    ["누르기(참여자 · 여럿이 같이)", Object.entries(pressWhy).map(([k, v]) => `${k} ${v}`).join(" · ") || "-"],
    ["**해금 누르기(300곳)**", big ? `첫 번째 ${sec(p0[0] ?? 0)} · 그 뒤 ${pl.n}번 가운데 ${sec(pl.mid)} · 가장 느림 ${sec(pl.max)} · 3초 넘음 ${[...p0, ...pressLoad].filter((x) => x > 3000).length}번` : "큰 세계 없음"],
    ["서버 문 요청(Vercel 함수 호출)", `${counts.doorReq}번 (문 ${counts.doorCalls}개) · 끊긴 요청 ${counts.failed}`],
    ["화면 오류", String(errors.length)],
  ]));
  md.push("", "**화면마다 도착(가운데 · 가장 느림)**", "", table(["화면", "받은 줄", "가운데", "가장 느림"], pages.map((_, r) => { const s = stat(perPage[r]!); return [who(r), s.n, sec(s.mid), sec(s.max)]; })));
  md.push("", "**문마다 걸린 시간(브라우저에서 잰 것 · ms)**", "", table(["문", "번", "가운데", "90%", "가장 느림", "서버 오류 · 끊김"], [...doorTimes.entries()].sort((x, y) => y[1].ms.length - x[1].ms.length).map(([k, v]) => { const s = stat(v.ms); return [k, s.n, s.mid, s.p90, s.max, v.bad]; })));
  md.push("", "**화면 문(참여자 · 5번씩 · ms)**", "", table(["문", "가운데", "가장 빠름", "가장 느림"], Object.entries(view).map(([k, v]) => { const s = stat(v); return [k, s.mid, s.min, s.max]; })));
  if (errors.length) md.push("", "**화면 오류(앞 5개)**", "", ...errors.slice(0, 5).map((e) => `- ${e.replace(/\|/g, "/")}`));
  const out = md.join("\n");
  console.log(out);
  writeFileSync("test-results-botworld-summary.md", out + "\n");
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## 세계형 봇 시연 결과\n\n${out}\n`);
  for (const p of [gm, ...ppl]) await p.ctx.close();

  /* 꼭 지켜야 하는 것 — 표를 남긴 뒤에 봐요(떨어져도 표는 결과에 있어요) */
  expect.soft(missing, "다른 화면에 안 온 글").toBe(0);
  expect.soft(dups, "두 번 뜬 글").toBe(0);
  if (once) expect.soft([same.ok, onceLines], "방마다 1번을 같은 순간에 — 한 번만").toEqual([1, 1]);
  if (twinChip) expect.soft(twin.lines, "같은 번호표 두 번 — 줄 하나").toBe(1);
  expect.soft(catchUp.offEarly, "끊긴 동안 온 글(끊기 흉내가 안 먹음)").toBe(0);
});
