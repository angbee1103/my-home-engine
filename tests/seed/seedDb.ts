import { generateKeyPairSync } from "node:crypto";
import type { Sql } from "postgres";
import { DELEGATE_KEYS } from "@/lib/config/keys";
import { FAKE_LOGIN_PASSWORD, buildSeed } from "@/lib/data/fake/seed";
import { _setHashCostForTests, hashPassword } from "@/lib/server/password";
import type { FakeDb } from "@/lib/data/types";
import { readLine } from "@/lib/data/log";
import { readSession } from "@/lib/data/trpg";
import { packLog } from "@/lib/log/parts";
import { nameKey } from "@/lib/text/names";
import { CANARY_B1, CO2 } from "./people";

/**
 * 시험 자료를 DB에 넣는 길 하나(25 문서 6장 B1 · D7 13장 B).
 *
 * - 바탕은 **가짜 자료의 처음 모습 그대로**(lib/data/fake/seed.ts의 buildSeed — 번호 · 표식 낱말 포함)예요.
 *   같은 자료라서 정답지의 같은 줄을 가짜 문과 서버 문에 돌려 답을 견줄 수 있어요(25 문서 2장 2번).
 * - 묶음이 표를 만들면 아래 `SEEDERS`에 그 표의 "가짜 줄 → DB 줄" 한 칸을 더해요.
 *   시험(tests/db/seed.test.ts)이 "DB의 표마다 넣는 길이 있나"를 봐요 — 빠뜨린 채 지나갈 수 없게.
 * - 가짜 자료에 없는 것(둘째 공동 작성자 · 서버만 읽는 자리의 표식 줄)은 `extras`가 더해요.
 * - 실제 사람 이름 · 실제 글은 넣지 않아요(지어낸 것뿐). 진짜 홈 · 시험용 홈이 아니라 자동 시험의 DB에만 써요.
 *   시험용 홈(Supabase)에 넣는 명령은 로그인이 생기는 B2에서 이 길을 불러 만들어요(계정 비밀번호의 지문이 있어야 해서).
 */

type Row = Record<string, unknown>;
export type Seeder = {
  /** 방.표 */
  table: string;
  /** 가짜 자료에서 이 표에 넣을 줄. 한 줄짜리 표(홈 설정)는 `one: true` — 넣지 않고 그 한 줄을 고쳐요 */
  rows(d: FakeDb): Row[] | Promise<Row[]>;
  one?: boolean;
  /** jsonb 칸의 이름(값을 JSON으로 넣어요) */
  json?: string[];
  /** 가짜 자료에 없어서(서버에서 새로 생긴 자리) 가짜 줄을 넣지 않는 표 — 까닭 */
  none?: string;
};

const iso = (v: string | null | undefined) => v ?? null;

export const SEEDERS: Seeder[] = [
  {
    table: "app.home_public",
    one: true,
    json: ["logo", "tab_icon", "app_icon", "my_banner"],
    rows: (d) => {
      const h = d.home_public;
      return [
        {
          name: h.name,
          name_en: h.name_en,
          intro: h.intro,
          join_mode: h.join_mode,
          join_q: h.join_q,
          age_on: h.age_on,
          age_text: h.age_text,
          guest_calendar: h.guest_calendar,
          guest_dday: h.guest_dday,
          motion_off: h.motion_off,
          main_theme: h.main_theme,
          logo: h.logo ?? null,
          tab_icon: h.tab_icon ?? null,
          app_name: h.app_name ?? null,
          app_icon: h.app_icon ?? null,
          my_banner: h.my_banner ?? null,
          v: h.v,
        },
      ];
    },
  },
  {
    table: "app.home_private",
    one: true,
    json: ["delegates"],
    // 백업 도장 열쇠(가짜의 backup_key)는 이 표가 아니라 서버만 읽는 자리에 둬요(D8 X1-03) — B15에서
    rows: (d) => [{ home_id: d.home_private.home_id, delegates: d.home_private.delegates, installed_at: iso(d.home_private.installed_at), backup_remind: d.home_private.backup_remind ?? true }],
  },
  {
    table: "app.members",
    rows: (d) =>
      d.members.map((m) => ({
        id: m.id,
        login_id: m.login_id,
        nickname: m.nickname,
        name_key: nameKey(m.nickname),
        role: m.role,
        applied_at: m.applied_at,
        approved_at: iso(m.approved_at),
        rejected_at: m.role === "rejected" ? m.applied_at : null,
        last_seen_at: iso(m.last_seen_at),
        answer: m.answer ?? null,
        age_ok: m.age_ok ?? null,
      })),
  },
  {
    table: "app.invite_codes",
    rows: (d) => d.invite_codes.map((c) => ({ code: c.code, made_by: null, made_at: c.made_at ?? new Date(0).toISOString(), expires_at: iso(c.expires_at), uses_left: c.uses_left })),
  },
  // 다시 정하기 코드: 가짜 자료의 처음 모습에는 없어요(만들면 생김). 계정 비밀번호 · 코드의 지문은 B2가 정해요
  { table: "app.reset_codes", rows: () => [] },
  { table: "app.home_secrets", rows: () => [], none: "가짜 자료에 없는 자리(서버에서 생김 — D8 18장 B)" },
  { table: "app.rate_counters", rows: () => [], none: "가짜 자료는 횟수를 메모리에만 세요" },
  // 관리 기록: 가짜 자료의 처음 모습에는 줄이 없어요(B3부터 가짜 자료에도 자리가 있음). 번호는 DB가 매겨요 — 표식 줄은 extras
  { table: "app.audit_log", rows: (d) => d.audit_log.map((r) => ({ at: r.at, actor_id: r.actor_id, actor_name: r.actor_name, action: r.action, target_kind: r.target_kind, target_label: r.target_label, meta: r.meta })), json: ["meta"] },
  { table: "app.schema_migrations", rows: () => [], none: "변경 실행기가 채워요" },
  {
    // 계정 비밀번호: 가짜 자료는 글자 그대로(FAKE_LOGIN_PASSWORD) → 서버와 같은 지문으로(시험이 빨리 돌게 세기만 낮춰요 — SEED_HASH_LOGN)
    table: "app.member_secrets",
    rows: async (d) => {
      _setHashCostForTests(SEED_HASH_LOGN);
      const out: Row[] = [];
      for (const s of d.member_secrets) out.push({ member_id: s.member_id, pw_hash: await hashPassword(s.pw) });
      return out;
    },
  },
  { table: "app.sessions", rows: () => [], none: "로그인 표시는 시험이 로그인할 때 생겨요(가짜 자료는 이 브라우저의 기억에만 둬요)" },
  // ── B4: 게시판과 글 ── (차례가 중요해요: 게시판 → 글 → 글에 딸린 것)
  {
    table: "app.boards",
    json: ["list_font", "look", "icon"],
    rows: (d) =>
      d.boards.map((b) => ({
        id: b.id,
        t: b.t,
        kind: b.kind,
        name: b.name,
        in_menu: b.in_menu,
        on_desk: b.on_desk,
        ord: b.ord,
        view: b.view,
        write: b.write,
        comments: b.comments,
        show_pw: b.show_pw,
        show_member: b.show_member,
        list_theme: b.list_theme,
        per_pc: b.per_pc,
        per_mob: b.per_mob,
        todo_mode: b.todo_mode ?? null,
        list_font: b.list_font ?? null,
        look: b.look ?? null,
        icon: b.icon ?? null,
        url: b.url,
        new_tab: b.new_tab,
        deleted_at: iso(b.deleted_at),
        deleted_by: b.deleted_by,
      })),
  },
  {
    table: "app.posts",
    json: ["cover", "data"],
    rows: (d) =>
      d.posts.map((p) => ({
        id: p.id,
        board_id: p.board_id,
        kind: p.kind,
        author_id: p.author_id,
        title: p.title,
        vis: p.vis,
        tags: p.tags,
        pinned: p.pinned,
        manual_ord: p.manual_ord ?? null,
        cover: p.cover ?? null,
        search_text: p.search_text,
        data: p.data,
        created_at: p.created_at,
        updated_at: p.updated_at,
        deleted_at: iso(p.deleted_at),
        deleted_by: p.deleted_by,
      })),
  },
  {
    // 글 비밀번호: 가짜 자료는 글자 그대로(FAKE_POST_PASSWORD) → 서버와 같은 지문으로(계정 비밀번호와 같은 길 · 같은 세기)
    table: "app.post_secrets",
    rows: async (d) => {
      _setHashCostForTests(SEED_HASH_LOGN);
      const out: Row[] = [];
      for (const s of d.post_secrets) out.push({ post_id: s.post_id, pw_hash: await hashPassword(s.pw), rev: s.rev });
      return out;
    },
  },
  { table: "app.post_passes", rows: () => [], none: "비밀번호를 푼 통과표는 시험이 글 비밀번호를 풀 때 생겨요(가짜 자료는 이 브라우저의 기억에만 둬요)" },
  { table: "app.post_links", rows: (d) => d.post_links.map((l) => ({ a: l.a, b: l.b, kind: l.kind, ord: l.ord })) },
  {
    table: "app.comments",
    json: ["photo"],
    rows: (d) =>
      d.comments.map((c) => ({
        id: c.id,
        post_id: c.post_id,
        author_id: c.author_id,
        guest_name: c.guest_name,
        parent_id: c.parent_id,
        body: c.body,
        photo: c.photo ?? null,
        created_at: c.created_at,
        updated_at: c.updated_at,
        deleted_at: iso(c.deleted_at),
        deleted_by: c.deleted_by,
      })),
  },
  {
    table: "app.memo_entries",
    json: ["body", "photos"],
    rows: (d) =>
      d.memo_entries.map((e) => ({
        id: e.id,
        post_id: e.post_id,
        author_id: e.author_id,
        body: e.body,
        photos: e.photos,
        bg: e.bg,
        created_at: e.created_at,
        updated_at: e.updated_at,
        deleted_at: iso(e.deleted_at),
        deleted_by: e.deleted_by,
      })),
  },
  // ── B5: 파일 ── 가짜 자료의 그림은 무늬(pattern — 가짜만 그리는 그림)라 저장소에는 없어요. 줄만 넣어요(갈래 = 원본 하나)
  {
    table: "app.files",
    rows: (d) =>
      d.files
        .filter((f) => f.state !== "uploading")
        .map((f) => ({
          id: f.id,
          owner_id: d.members.some((m) => m.id === f.owner_id) ? f.owner_id : null,
          state: f.state,
          post_id: f.post_id,
          draft_id: f.draft_id,
          board_id: f.board_id ?? null,
          widget_id: f.widget_id ?? null,
          sticker_id: f.sticker_id ?? null,
          link_banner_id: f.link_banner_id ?? null,
          type: f.type,
          bytes: f.bytes,
          w: f.w,
          h: f.h,
          name: f.name,
          variants: ["orig"],
          created_at: f.created_at,
        })),
  },
  // ── B6: 쓰던 글 ── 가짜 자료의 처음 모습에는 없어요(쓰면 생김) · 시험용 쓰던 글(표식 줄)은 extras
  {
    table: "app.drafts",
    json: ["data"],
    rows: (d) => d.drafts.map((r) => ({ id: r.id, owner_id: r.owner_id, board_id: r.board_id, post_id: r.post_id, data: r.data, saved_at: r.saved_at })),
  },
  // ── B7: 메모의 본 곳 ── 가짜 자료의 처음 모습의 한 줄(멤버 1 · 산책 타래 · 둘째 낱장까지 — seed.ts seedMemoSeen) 그대로
  { table: "app.memo_seen", rows: (d) => d.memo_seen.map((r) => ({ member_id: r.member_id, post_id: r.post_id, seen_at: r.seen_at })) },
  // ── B9: TRPG 로그 ── 가짜 자료는 줄마다(log_lines) → 서버는 가짜 문과 같은 계산(packLog)으로 묶음 · 머리(D10-B9)
  {
    table: "app.log_heads",
    json: ["toc"],
    rows: (d) =>
      logPacks(d).map(({ post, pack }) => ({ post_id: post.id, rev: pack.rev, total: pack.total, names: pack.names, toc: pack.toc, updated_at: post.updated_at })),
  },
  {
    table: "app.log_chunks",
    json: ["lines"],
    rows: (d) =>
      logPacks(d).flatMap(({ post, pack }) => pack.chunks.map((c) => ({ post_id: post.id, tab: c.tab, no: c.no, first_ord: c.first, last_ord: c.last, n: c.n, bytes: c.bytes, lines: c.lines }))),
  },
  {
    // 화자: 넣은 차례(ord)는 가짜 자료의 차례 그대로(세션마다 · 게시판의 기억마다 0부터)
    table: "app.log_speakers",
    json: ["face"],
    rows: (d) => {
      const seen = new Map<string, number>();
      return d.log_speakers.map((x) => {
        const k = x.post_id ?? `b:${x.board_id}`;
        const ord = seen.get(k) ?? 0;
        seen.set(k, ord + 1);
        return { id: x.id, board_id: x.board_id, post_id: x.post_id, ord, name: x.name, role: x.role, color: x.color, face: x.face, updated_at: x.updated_at };
      });
    },
  },
  { table: "app.log_styles", json: ["type"], rows: (d) => d.log_styles.map((r) => ({ owner_id: r.owner_id, board_id: r.board_id, type: r.type, updated_at: r.updated_at })) },
  { table: "app.book_presets", json: ["settings"], rows: (d) => d.book_presets.map((r) => ({ id: r.id, owner_id: r.owner_id, name: r.name, settings: r.settings, updated_at: r.updated_at })) },
  // B10 — 테마 · 위젯 · 지난 배치 · 컬러 세트(가짜 자료의 처음 모습 그대로)
  {
    table: "app.themes",
    json: ["colors", "font", "wall", "fx", "cursor", "bgm", "sfx_file"],
    rows: (d) =>
      d.themes.map((t) => ({
        id: t.id,
        name: t.name,
        ord: t.ord,
        colors: t.colors,
        font: t.font,
        shadow: t.shadow,
        wall: t.wall,
        icon_size: t.icon_size ?? null,
        fx: t.fx,
        cursor: t.cursor ?? null,
        bgm: t.bgm,
        sfx: t.sfx,
        sfx_file: t.sfx_file ?? null,
        v: t.v,
      })),
  },
  {
    table: "app.widgets",
    json: ["colors", "cfg"],
    rows: (d) =>
      d.widgets.map((w) => ({
        id: w.id,
        theme_id: w.theme_id,
        kind: w.kind,
        layout: w.layout,
        name: w.name,
        out: w.out,
        x: w.x,
        y: w.y,
        w: w.w,
        z: w.z,
        color_mode: w.color_mode,
        colors: w.colors ?? null,
        on_mobile: w.on_mobile,
        mobile_ord: w.mobile_ord,
        cfg: w.cfg,
        cfg_v: w.cfg_v,
        created_at: w.created_at,
        deleted_at: iso(w.deleted_at),
        deleted_by: w.deleted_by ?? null,
      })),
  },
  { table: "app.layout_history", json: ["items"], rows: (d) => d.layout_history.map((h) => ({ id: h.id, theme_id: h.theme_id, saved_at: h.saved_at, items: h.items })) },
  { table: "app.color_sets", json: ["colors"], rows: (d) => d.color_sets.map((c) => ({ id: c.id, name: c.name, colors: c.colors, ord: c.ord })) },
  // B11 — 캘린더 · 디데이(가짜 자료의 처음 모습 그대로 · 일정 · 메모 · 디데이 이름에 표식 낱말이 있어요)
  {
    table: "app.calendar_events",
    rows: (d) => d.calendar_events.map((e) => ({ id: e.id, name: e.name, start_day: e.start, end_day: e.end, color: e.color, alarm: e.alarm, made_by: e.by ?? null })),
  },
  { table: "app.calendar_colors", rows: (d) => d.calendar_colors.map((c) => ({ i: c.i, color: c.color.toLowerCase(), name: c.name })) },
  { table: "app.calendar_stickers", rows: (d) => d.calendar_stickers.map((s) => ({ day: s.date, sticker: s.sticker, size: s.size, x: s.x, y: s.y })) },
  { table: "app.calendar_memos", rows: (d) => d.calendar_memos.map((m) => ({ month: m.month, body: m.body, updated_by: m.updated_by ?? null, updated_at: m.updated_at })) },
  { table: "app.ddays", rows: (d) => d.ddays.map((r) => ({ id: r.id, name: r.name, since: r.since, line: r.line, ord: r.ord })) },
  // B12 — 스티커 보관함 · 붙인 스티커 · 배너창의 배너 목록(가짜 자료의 처음 모습 그대로 · 그림은 코드로 그린 꾸밈 그림)
  { table: "app.stickers", json: ["img"], rows: (d) => d.stickers.map((s) => ({ id: s.id, theme_id: s.theme_id, img: s.img, name: s.name, ord: s.ord, created_at: s.created_at })) },
  {
    table: "app.placed_stickers",
    rows: (d) => d.placed_stickers.map((p) => ({ id: p.id, theme_id: p.theme_id, sticker_id: p.sticker_id, x: p.x, y: p.y, w: p.w, rot: p.rot, flip: p.flip, z: p.z, created_at: p.created_at })),
  },
  {
    table: "app.link_banners",
    json: ["img"],
    rows: (d) => d.link_banners.map((b) => ({ id: b.id, img: b.img ?? null, name: b.name, url: b.url, bc: b.bc.toLowerCase(), ord: b.ord, created_at: b.created_at })),
  },
  {
    table: "app.notifications",
    rows: (d) =>
      d.notifications.map((n) => ({
        id: n.id,
        to_id: n.to_id,
        kind: n.kind,
        ref_kind: n.ref_kind,
        ref_id: n.ref_id,
        group_key: n.group_key,
        count: n.count,
        actor_id: n.actor_id,
        entry: n.entry ?? null,
        what: n.what ?? null,
        pct: n.pct ?? null,
        day: n.day ?? null,
        created_at: n.created_at,
        read_at: n.read_at,
      })),
  },
  {
    table: "app.notify_prefs",
    json: ["kinds", "dnd"],
    rows: (d) => d.notify_prefs.map((p) => ({ member_id: p.member_id, kinds: p.kinds, site: p.site, dnd: p.dnd })),
  },
  { table: "app.push_devices", rows: () => [], none: "기기 줄은 로그인 줄(sessions)에 매어 둬서 시험이 로그인한 뒤에 넣어요(가짜 자료의 처음 모습도 비어 있어요)" },
  { table: "app.log_imports", rows: () => [], none: "보내는 중인 가져오기는 시험이 가져올 때 생겨요(가짜 문은 메모리에만 둬요)" },
  { table: "app.log_import_parts", rows: () => [], none: "보내는 중인 가져오기의 줄 조각(위와 같음)" },
  { table: "app.job_state", rows: () => [], none: "날마다 도는 일의 자리(daily · notice 두 줄)는 변경 0014가 넣어요 — 가짜 자료의 job_state는 날짜 하나라 모양이 달라요" },
  {
    table: "app.notice_reads",
    rows: (d) => d.notice_reads.map((r) => ({ member_id: r.member_id, notice_id: r.notice_id })),
  },
  {
    table: "app.backup_log",
    rows: (d) => d.backup_log.map((r) => ({ id: r.id, at: r.at, by_id: r.by, what: r.what })),
  },
  { table: "app.auto_backups", rows: () => [], none: "자동 백업은 저장소의 파일과 짝이라 시험이 만들 때 생겨요(가짜 자료의 처음 모습도 비어 있어요)" },
  { table: "app.files_gone", rows: () => [], none: "'바꾸기 · 되돌리기'로 표에서 빠진 파일의 자리 — 가져오기 시험이 만들 때 생겨요(가짜 자료에는 없는 자리 — 서버만)" },
  // ── 세계형(app.w_*) — 기준점 시험(tests/db/baseline.test.ts)은 이 줄들을 빼고 넣어요 ──
  { table: "app.w_requests", rows: () => [], none: "요청 번호표 — 문이 불릴 때 생겨요(가짜 자료에는 없는 자리 — 서버만)" },
  // 세계형 W1-① — 처음 모습은 세계형을 끈 홈이에요(홈의 시험이 그대로 돌게). 세계는 tests/seed/worldSeed.ts가 세계 시험에서만 넣어요
  { table: "app.w_home", rows: () => [], none: "한 줄짜리 설정 — 0019가 처음 값(세계형 끔)으로 만들어요" },
  { table: "app.w_worlds", rows: () => [], none: "세계 시험이 worldSeed로 넣어요(가짜 자료에는 없는 자리 — 서버만)" },
  { table: "app.w_world_private", rows: () => [], none: "〃" },
  { table: "app.w_world_people", rows: () => [], none: "〃" },
  { table: "app.w_characters", rows: () => [], none: "〃 — 캐릭터는 캐릭터 시험이 charSeed로 넣어요(tests/db/world-char.test.ts)" },
  { table: "app.w_char_drafts", rows: () => [], none: "〃" },
  { table: "app.w_rooms", rows: () => [], none: "〃 — 대화방 · 글은 대화방 시험이 playSeed로 넣어요(tests/db/world-play.test.ts)" },
  { table: "app.w_room_chars", rows: () => [], none: "〃" },
  { table: "app.w_messages", rows: () => [], none: "〃" },
  { table: "app.w_message_targets", rows: () => [], none: "〃" },
  { table: "app.w_prefs", rows: () => [], none: "〃 — 내 세계 설정 · 세계 알림 설정 · 손댄 기록은 문이 불릴 때 생겨요(tests/db/world-lines.test.ts)" },
  { table: "app.w_notify", rows: () => [], none: "〃" },
  { table: "app.w_gm_log", rows: () => [], none: "〃" },
  { table: "app.w_list_items", rows: () => [], none: "〃 — 아이템 · 놀이 상태는 stateSeed가 넣어요(tests/db/world-state.test.ts)" },
  { table: "app.w_char_state", rows: () => [], none: "〃" },
  { table: "app.w_inventory", rows: () => [], none: "〃" },
  { table: "app.w_effects", rows: () => [], none: "〃" },
  { table: "app.w_trades", rows: () => [], none: "〃 — 교환 · 받을 것은 교환 시험이 문으로 만들어요(tests/db/world-trade.test.ts)" },
  { table: "app.w_claims", rows: () => [], none: "〃" },
  { table: "app.w_entries", rows: () => [], none: "〃 — 진입 · 플래그 · 흐름은 블록 시험이 문으로 만들어요(tests/db/world-run.test.ts)" },
  { table: "app.w_flag_defs", rows: () => [], none: "〃" },
  { table: "app.w_flag_values", rows: () => [], none: "〃" },
  { table: "app.w_counters", rows: () => [], none: "〃" },
  { table: "app.w_runs", rows: () => [], none: "〃" },
  { table: "app.w_timers", rows: () => [], none: "〃 — 제한시간은 흐름 시험이 문으로 만들어요(tests/db/world-flow.test.ts)" },
  { table: "app.w_endings", rows: () => [], none: "〃 — 본 엔딩도 흐름 시험이 문으로" },
  { table: "app.w_places", rows: () => [], none: "〃 — 장소는 장소 시험이 문 · 장소 연습실로 만들어요(tests/db/world-place.test.ts · W5-①)" },
  { table: "app.w_place_links", rows: () => [], none: "〃 — 연결도 장소 시험이" },
  { table: "app.w_favor", rows: () => [], none: "〃 — 호감도 · 상점 재고는 상점 시험이 문 · 장소 연습실로 만들어요(tests/db/world-shop.test.ts · W6-①)" },
  { table: "app.w_shop_stock", rows: () => [], none: "〃" },
  { table: "app.w_quests", rows: () => [], none: "〃 — 퀘스트는 퀘스트 시험이 문 · 장소 연습실로 만들어요(tests/db/world-quest.test.ts · W6-②)" },
  { table: "app.w_recipes", rows: () => [], none: "〃 — 배운 레시피 · 만드는 중 · 심은 칸은 제작 시험이 문 · 장소 연습실로 만들어요(tests/db/world-craft.test.ts · W7-①)" },
  { table: "app.w_crafting", rows: () => [], none: "〃" },
  { table: "app.w_farm_slots", rows: () => [], none: "〃" },
  { table: "app.w_facility_levels", rows: () => [], none: "〃 — 시설 레벨 · 공동 창고 · 기록 · 승인 부탁은 거점 시험이 문 · 장소 연습실로 만들어요(tests/db/world-base.test.ts · W7-②)" },
  { table: "app.w_storage", rows: () => [], none: "〃" },
  { table: "app.w_storage_log", rows: () => [], none: "〃" },
  { table: "app.w_asks", rows: () => [], none: "〃" },
  { table: "app.w_letters", rows: () => [], none: "〃 — 편지 · 훈련 기록은 편지 시험이 문으로 만들어요(tests/db/world-letter.test.ts · W7-③)" },
  { table: "app.w_growth_log", rows: () => [], none: "〃" },
  { table: "app.w_pets", rows: () => [], none: "〃 — 펫은 펫 시험이 문으로 얻어요(tests/db/world-pet.test.ts · W7-④)" },
  { table: "app.w_bonds", rows: () => [], none: "〃 — 유대는 유대 시험이 문으로 올려요(tests/db/world-bond.test.ts · W7-⑤)" },
  { table: "app.w_pairs", rows: () => [], none: "〃 — 페어는 페어 시험이 문으로 맺어요(tests/db/world-pair.test.ts · W8-③-가)" },
  { table: "app.w_dex", rows: () => [], none: "〃 — 도감은 도감 시험이 문으로 쌓아요(tests/db/world-dex.test.ts · W10-①-가)" },
  { table: "app.w_handouts", rows: () => [], none: "〃 — 받은 핸드아웃도 도감 시험이" },
  { table: "app.w_recent_edits", rows: () => [], none: "〃 — 최근 고친 것은 세계 설정 시험이 저장하면서 쌓아요(tests/db/world-set.test.ts · W9-①)" },
  { table: "app.w_import_undo", rows: () => [], none: "〃 — 되돌리기 묶음은 붙여넣기 시험이 넣으면서 쌓아요(tests/db/world-paste.test.ts · W9-②-다)" },
  { table: "app.w_spar_offers", rows: () => [], none: "〃 — 대련에 걸린 것은 대련 시험이 문으로 걸어요(tests/db/world-spar.test.ts · W8-③-나)" },
  { table: "app.w_char_ails", rows: () => [], none: "〃 — 상태이상은 상태이상 시험이 문으로 걸어요(tests/db/world-ail.test.ts · W8-①-나)" },
  { table: "app.w_gacha_pity", rows: () => [], none: "〃 — 뽑기 천장은 뽑기 시험이 문으로 쌓아요(tests/db/world-bond.test.ts · W7-⑤)" },
  { table: "app.w_wake", rows: () => [], none: "변경(0040)이 한 줄 넣어 둬요 — 켜고 끄는 것은 편지 시험이" },
  { table: "app.w_message_gm", rows: () => [], none: "〃" },
  { table: "app.w_world_state", rows: () => [], none: "〃 — 블록이 바꾼 브금은 블록 시험이 문으로 만들어요(tests/db/world-happen.test.ts)" },
  { table: "app.w_room_marks", rows: () => [], none: "〃" },
  { table: "app.w_invites", rows: () => [], none: "〃 — 세계 초대 링크는 시험이 그때그때 만들어요(tests/db/world-invite.test.ts)" },
  { table: "app.w_invite_claims", rows: () => [], none: "〃" },
];

/** 가짜 자료의 세션마다 로그 묶음 — 가짜 문 get_log과 같은 계산(lib/log/parts.ts) */
function logPacks(d: FakeDb) {
  return d.posts
    .filter((p) => p.kind === "session" && readSession(p.data).has_log)
    .map((post) => ({
      post,
      pack: packLog(
        d.log_lines
          .filter((l) => l.post_id === post.id)
          .sort((a, b) => a.ord - b.ord)
          .map((l, i) => readLine(l, i)),
      ),
    }))
    .filter((x) => x.pack.total > 0);
}

/** 시험 자료의 비밀번호 지문 세기(2의 몇 제곱) — 진짜 서버는 PW_HASH. DB 시험은 같은 값으로 맞춰 둬요(빠르기를 견주는 A1이 같은 세기끼리 견주게) */
export const SEED_HASH_LOGN = 10;

/** 가짜 자료에 없는 시험용 줄 — 둘째 공동 작성자(D7 3장 공2) · 서버만 읽는 자리의 표식 줄(못 볼 사람의 응답에서 찾을 낱말) */
async function extras(sql: Sql, d: FakeDb): Promise<void> {
  const at = d.members.find((m) => m.role === "co")!.applied_at;
  await sql`
    insert into app.members (id, login_id, nickname, name_key, role, applied_at, approved_at)
    values (${CO2}, 'hazelnut', '개암', ${nameKey("개암")}, 'co', ${at}, ${at})
    on conflict do nothing`;
  await sql`insert into app.member_secrets (member_id, pw_hash) values (${CO2}, ${await hashPassword(FAKE_LOGIN_PASSWORD)}) on conflict do nothing`;
  // 승인 대기 한 사람의 가입 질문 답에 표식(승인하는 사람 말고는 못 봐야 해요 — D7 B1 · B3)
  await sql`update app.members set answer = ${`가입 질문의 답 ${CANARY_B1.answer}`} where id = 'u-pend3'`;
  await sql`update app.home_private set home_id = ${`home-${CANARY_B1.home_id}`}`;
  await sql`insert into app.home_secrets (name, value) values ('t_canary', ${CANARY_B1.secret}) on conflict do nothing`;
  // 기기 알림의 열쇠 한 벌(설치 때 저절로 생기는 값 — 시험 자료는 설치 문을 안 거쳐서 여기서 · B13)
  const vapid = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const pub = vapid.publicKey.export({ format: "jwk" });
  const point = Buffer.concat([Buffer.from([4]), Buffer.from(pub.x!, "base64url"), Buffer.from(pub.y!, "base64url")]).toString("base64url");
  await sql`
    insert into app.home_secrets (name, value) values ('vapid_public', ${point}), ('vapid_private', ${vapid.privateKey.export({ format: "jwk" }).d!})
    on conflict do nothing`;
  await sql`
    insert into app.reset_codes (member_id, code_hash, made_by, expires_at)
    values ('u-mem1', ${CANARY_B1.reset}, 'u-owner', now() + interval '30 minutes')
    on conflict do nothing`;
  await sql`
    insert into app.rate_counters (kind, key_hash, n, until) values ('login', ${CANARY_B1.rate}, 3, now() + interval '5 minutes')
    on conflict do nothing`;
  // 멤버 1의 쓰던 글(새 글) · 고치던 내용(자기 글) — 본인 말고는 주인도 못 봐야 해요(D7 E8)
  const draft = (title: string) => sql.json({ v: 1, title, vis: "all", tags: [], body: `쓰던 내용 ${CANARY_B1.draft}` } as never);
  await sql`
    insert into app.drafts (id, owner_id, board_id, post_id, data)
    values ('t-draft-new', 'u-mem1', 'b-diary', null, ${draft(`쓰던 글 ${CANARY_B1.draft}`)}),
           ('t-draft-edit', 'u-mem1', 'b-diary', 'p-일기-all', ${draft(`고치던 제목 ${CANARY_B1.draft}`)})
    on conflict do nothing`;
  // 멤버 1의 기억한 로그 글 모양 · 리플레이북 설정 묶음 — 본인 말고는 주인도 못 봐야 해요(D7 G20 · G11). 표식은 jsonb 칸 안에(모르는 칸 — 읽을 때 버려지는 자리)
  await sql`
    insert into app.log_styles (owner_id, board_id, type)
    values ('u-mem1', 'b-session', ${sql.json({ font: null, size: 16, lh: null, gap: null, same: null, side: null, align: null, t: CANARY_B1.style } as never)})
    on conflict do nothing`;
  await sql`
    insert into app.book_presets (id, owner_id, name, settings)
    values ('t-book-mem1', 'u-mem1', ${`내 판형 ${CANARY_B1.book}`}, ${sql.json({ t: CANARY_B1.book } as never)})
    on conflict do nothing`;
  // 위젯 쪽 표식(B10 — D7 G10 · G14 · D9 5-1 3번): 종이 테마에 넣어 둔 위젯(이름) · 꺼낸 캘린더의 "가리키는 칸"과 GUEST_CFG 표에 없는 칸 ·
  // 지난 배치 · 컬러 세트 이름 — 주인 · "테마 · 꾸미기"를 맡은 공동 작성자 말고는 응답 어디에도 나오면 안 돼요
  await sql`
    insert into app.widgets (id, theme_id, kind, layout, name, out, x, y, w, z, cfg)
    values ('t-w-stored', 't-paper', 'notice', 'text', ${`넣어 둔 위젯 ${CANARY_B1.widget}`}, false, 0, 0, 280, 90, '{}'::jsonb),
           ('t-w-cal', 't-paper', 'calendar', 'dots', '표식 캘린더', true, 300, 600, 280, 91,
            ${sql.json({ ws: 0, board: `b-${CANARY_B1.pointer}`, tag: CANARY_B1.pointer, months: { "2026-01": { album_post: CANARY_B1.pointer } }, zz_unknown: CANARY_B1.guestCfg } as never)})
    on conflict do nothing`;
  await sql`
    insert into app.layout_history (id, theme_id, saved_at, items)
    values ('t-lh-1', 't-paper', now() - interval '1 day', ${sql.json([{ id: CANARY_B1.layout, out: true, x: 0, y: 0, w: 100, z: 1, on_mobile: false, mobile_ord: 1 }] as never)})
    on conflict do nothing`;
  await sql`insert into app.color_sets (id, name, colors, ord) values ('t-cs-1', ${`세트 ${CANARY_B1.colorSet}`}, ${sql.json({ line: "#111111", bar: "#222222", bg: "#333333", tx: "#444444", ac: "#555555" } as never)}, 90) on conflict do nothing`;
  const n = (await sql`select count(*)::int as n from app.audit_log`)[0]!.n as number;
  if (n === 0) {
    await sql`
      insert into app.audit_log (actor_id, actor_name, action, target_kind, target_label, meta)
      values ('u-owner', '솔방울', 'owner.setup', 'home', ${`예시 홈 ${CANARY_B1.audit}`}, '{}'::jsonb),
             ('u-co', '도토리', 'reset.create', 'member', '밤송이', '{}'::jsonb)`;
  }
}

/**
 * 변경을 전부 적용한 DB에 시험 자료를 넣어요(두 번 불러도 같은 모습).
 * `opt.only`를 주면 그 표의 줄만 넣어요 — 기준점 시험(tests/db/baseline.test.ts)이 "홈(V1)만 있던 때의 DB"에 홈의 줄만 넣을 때 써요
 * (세계형 표의 시험 자료가 생겨도 0001 ~ 0017만 적용한 DB에 넣을 수 있게).
 */
export async function seedDb(sql: Sql, d: FakeDb = buildSeed(), opt: { only?: (table: string) => boolean } = {}): Promise<FakeDb> {
  for (const s of SEEDERS) {
    if (opt.only && !opt.only(s.table)) continue;
    const rows = (await s.rows(d)).map((r) => {
      const out: Row = { ...r };
      for (const k of s.json ?? []) if (out[k] !== null && out[k] !== undefined) out[k] = sql.json(out[k] as never);
      return out;
    });
    if (!rows.length) continue;
    const cols = Object.keys(rows[0]!);
    if (s.one) await sql`update ${sql(s.table)} set ${sql(rows[0]!, ...cols)}`;
    else await sql`insert into ${sql(s.table)} ${sql(rows, ...cols)} on conflict do nothing`;
  }
  await extras(sql, d);
  return d;
}

/** 맡기기 스위치 묶음 — 정답지의 delegates 칸(all · none · only:<열쇠> · except:<열쇠>)을 값으로 */
export function delegatesOf(spec: "all" | "none" | `only:${string}` | `except:${string}` = "all"): Record<string, boolean> {
  const [mode, key] = spec.split(":") as [string, string | undefined];
  return Object.fromEntries(DELEGATE_KEYS.map((k) => [k, mode === "all" ? true : mode === "none" ? false : mode === "only" ? k === key : k !== key]));
}
