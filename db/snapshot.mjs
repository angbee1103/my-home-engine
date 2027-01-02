/**
 * 홈 백업의 자료 묶음을 DB에서 읽어요(백엔드 B15 · D5 8-2 · 15장 B "표가 곧 파일").
 *
 * 쓰는 곳 셋이 **같은 함수**를 써요 — 백업 파일 만들기(문 backup_make) · 주마다 자동 백업(날마다 도는 일) · 가져오기 직전 자동 백업 ·
 * **업데이트 직전 자동 백업**(빌드가 DB를 바꾸기 전 — scripts/db/migrate.mjs). 마지막 것은 TS를 못 읽는 변경 실행기에서 돌아서
 * 이 파일은 그냥 JS예요(db/runner.mjs · checks.mjs와 같음).
 *
 * 줄의 모양 = 표의 칸 그대로(to_jsonb). 그래서 옛 모양의 DB(아직 변경을 안 적용한 DB)에서도 그대로 읽혀요 —
 * 없는 표는 건너뛰고(빈 목록) · 없는 칸은 안 실려요. 되돌릴 때(B15 ②) 없는 칸은 처음 값으로 채워요.
 *
 * **안 넣는 것**(D5 8-2 · D7 K3 · 시험 backup.test.ts K3): 사람 쪽(계정 · 역할 · 맡기기 · 비밀번호 · 로그인) · 서버만 읽는 자리(열쇠) ·
 * 코드 · 세는 표 · 관리 기록 · 백업 기록 · 쓰던 글 · 알림 · 알림 설정 · 기기 · 글 모양 · 책 설정 · 지난 배치 · 메모 본 곳 · 공지 읽음 ·
 * 문 여닫는 칸(가입 방식 · 가입 질문 · 연령 안내 · 손님에게 보이기 · 검색 로봇) · **휴지통에 있는 것과 거기 딸린 것** ·
 * 파일 표의 올린 사람 칸 · 쓰던 글 · 올리는 중 · 임시 파일.
 * 글쓴이는 번호 · 아이디 · 닉네임만(authors).
 */

/** 파일에 들어가는 표 — 서버 판(로그는 묶음 모양 log_heads · log_chunks — D10-B9 · 24 문서 8장 ⑤) */
export const SNAPSHOT_TABLES = [
  "boards",
  "posts",
  "post_secrets",
  "comments",
  "memo_entries",
  "log_heads",
  "log_chunks",
  "log_speakers",
  "post_links",
  "themes",
  "widgets",
  "placed_stickers",
  "calendar_events",
  "calendar_colors",
  "calendar_stickers",
  "calendar_memos",
  "ddays",
  "link_banners",
  "stickers",
  "color_sets",
  // 세계형(D6a 15장 ② · D6b 15-5) — 표를 더하는 묶음마다 한 줄씩. 읽는 쪽은 lib/world/server/backup.ts
  "w_worlds",
  "w_world_private",
  "w_world_people",
  "w_characters",
  "w_places",
  "w_place_links",
  "w_rooms",
  "w_room_chars",
  "w_messages",
  "w_message_targets",
  "w_gm_log",
  "w_list_items",
  "w_char_state",
  "w_dex",
  "w_handouts",
  "w_inventory",
  "w_effects",
  "w_claims",
  "w_favor",
  "w_shop_stock",
  "w_quests",
  "w_recipes",
  "w_crafting",
  "w_farm_slots",
  "w_facility_levels",
  "w_storage",
  "w_storage_log",
  "w_letters",
  "w_growth_log",
  "w_pets",
  "w_bonds",
  "w_pairs",
  "w_gacha_pity",
  "w_char_ails",
  "w_entries",
  "w_flag_defs",
  "w_flag_values",
  "w_counters",
  "w_message_gm",
  "w_world_state",
  "w_room_marks",
  "w_endings",
  "files",
];

/** 홈 공개 설정의 꾸밈 칸만(가짜 문 lib/data/fake/backupFile.ts의 HOME_DECOR와 같은 목록 — 시험이 견줘요) */
export const SNAPSHOT_HOME_DECOR = ["name", "name_en", "intro", "logo", "tab_icon", "app_name", "app_icon", "motion_off", "main_theme", "my_banner"];

/** 파일 표에서 넣는 상태(글에 붙은 것 · 꾸밈 · 로그 얼굴 · 디데이 사진 · 세계의 겉과 디자인) */
export const SNAPSHOT_FILE_STATES = ["post", "decor", "face", "dday", "w_world", "w_design", "w_char", "w_msg", "w_mat"];

/** 표 이름 차례로 늘 같은 글 — 도장 · "바뀐 것이 없나"를 볼 때(가짜 문 canonical과 같은 셈) */
export function canonical(data) {
  return Object.keys(data)
    .sort()
    .map((k) => `${k}:${JSON.stringify(data[k])}`)
    .join("\n");
}

/** 줄 목록 하나(jsonb 배열) — 표가 없으면 빈 목록 */
async function rowsOf(sql, have, table, query) {
  if (!have.has(table)) return [];
  const [r] = await query();
  return Array.isArray(r?.rows) ? r.rows : [];
}

/**
 * 지금 홈의 자료 묶음 · 개수 · 홈 번호.
 * sql = 거래(한 순간의 모습으로 읽어요 — 문의 거래 · repeatable read로 연 거래) 또는 연결.
 */
export async function takeSnapshot(sql) {
  const have = new Set((await sql`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and c.relkind in ('r', 'p')`).map((r) => r.relname));
  const liveBoards = sql`select b.id from app.boards b where b.deleted_at is null`;
  const livePosts = sql`select p.id from app.posts p join app.boards b on b.id = p.board_id where p.deleted_at is null and b.deleted_at is null`;
  const strip = sql`- 'deleted_at' - 'deleted_by'`;

  const data = {};
  data.boards = await rowsOf(sql, have, "boards", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) ${strip} order by r_.ord, r_.id), '[]'::jsonb) as rows from app.boards r_ where r_.deleted_at is null`);
  data.posts = await rowsOf(sql, have, "posts", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) ${strip} order by r_.created_at, r_.id), '[]'::jsonb) as rows from app.posts r_ where r_.id in (${livePosts})`);
  data.post_secrets = await rowsOf(sql, have, "post_secrets", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) order by r_.post_id), '[]'::jsonb) as rows from app.post_secrets r_ where r_.post_id in (${livePosts})`);
  data.comments = await rowsOf(
    sql,
    have,
    "comments",
    () => sql`
      select coalesce(jsonb_agg(to_jsonb(r_) ${strip} order by r_.created_at, r_.id), '[]'::jsonb) as rows from app.comments r_
      where r_.deleted_at is null and r_.post_id in (${livePosts})
        and (r_.parent_id is null or exists (select 1 from app.comments x where x.id = r_.parent_id and x.deleted_at is null))`,
  );
  data.memo_entries = await rowsOf(sql, have, "memo_entries", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) ${strip} order by r_.created_at, r_.id), '[]'::jsonb) as rows from app.memo_entries r_ where r_.deleted_at is null and r_.post_id in (${livePosts})`);
  data.log_heads = await rowsOf(sql, have, "log_heads", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) order by r_.post_id), '[]'::jsonb) as rows from app.log_heads r_ where r_.post_id in (${livePosts})`);
  data.log_chunks = await rowsOf(sql, have, "log_chunks", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) order by r_.post_id, r_.tab, r_.no), '[]'::jsonb) as rows from app.log_chunks r_ where r_.post_id in (${livePosts})`);
  data.log_speakers = await rowsOf(
    sql,
    have,
    "log_speakers",
    () => sql`select coalesce(jsonb_agg(to_jsonb(r_) order by r_.id), '[]'::jsonb) as rows from app.log_speakers r_ where r_.board_id in (${liveBoards}) and (r_.post_id is null or r_.post_id in (${livePosts}))`,
  );
  data.post_links = await rowsOf(sql, have, "post_links", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) order by r_.a, r_.b, r_.kind), '[]'::jsonb) as rows from app.post_links r_ where r_.a in (${livePosts}) and r_.b in (${livePosts})`);
  data.themes = await rowsOf(sql, have, "themes", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) order by r_.ord, r_.id), '[]'::jsonb) as rows from app.themes r_`);
  data.widgets = await rowsOf(sql, have, "widgets", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) ${strip} order by r_.theme_id, r_.z, r_.id), '[]'::jsonb) as rows from app.widgets r_ where r_.deleted_at is null`);
  data.placed_stickers = await rowsOf(sql, have, "placed_stickers", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) order by r_.theme_id, r_.z, r_.id), '[]'::jsonb) as rows from app.placed_stickers r_`);
  data.calendar_events = await rowsOf(sql, have, "calendar_events", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) order by r_.id), '[]'::jsonb) as rows from app.calendar_events r_`);
  data.calendar_colors = await rowsOf(sql, have, "calendar_colors", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) order by r_.i), '[]'::jsonb) as rows from app.calendar_colors r_`);
  data.calendar_stickers = await rowsOf(sql, have, "calendar_stickers", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) order by r_.day), '[]'::jsonb) as rows from app.calendar_stickers r_`);
  data.calendar_memos = await rowsOf(sql, have, "calendar_memos", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) order by r_.month), '[]'::jsonb) as rows from app.calendar_memos r_`);
  data.ddays = await rowsOf(sql, have, "ddays", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) order by r_.id), '[]'::jsonb) as rows from app.ddays r_`);
  data.link_banners = await rowsOf(sql, have, "link_banners", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) order by r_.id), '[]'::jsonb) as rows from app.link_banners r_`);
  data.stickers = await rowsOf(sql, have, "stickers", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) order by r_.id), '[]'::jsonb) as rows from app.stickers r_`);
  data.color_sets = await rowsOf(sql, have, "color_sets", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) order by r_.id), '[]'::jsonb) as rows from app.color_sets r_`);
  // 세계(휴지통에 있는 세계 · 휴지통에 있는 게시판의 세계는 빼고) · 안쪽 설정 · 세계 사람
  const liveWorlds = have.has("w_worlds") ? sql`select w.id from app.w_worlds w join app.boards b on b.id = w.board_id where w.deleted_at is null and b.deleted_at is null` : sql`select ''::text where false`;
  data.w_worlds = await rowsOf(sql, have, "w_worlds", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) ${strip} order by r_.created_at, r_.id), '[]'::jsonb) as rows from app.w_worlds r_ where r_.id in (${liveWorlds})`);
  data.w_world_private = await rowsOf(sql, have, "w_world_private", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) - 'gm_offer_to' - 'gm_offer_at' order by r_.world_id), '[]'::jsonb) as rows from app.w_world_private r_ where r_.world_id in (${liveWorlds})`);
  data.w_world_people = await rowsOf(sql, have, "w_world_people", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) order by r_.world_id, r_.created_at, r_.member_id), '[]'::jsonb) as rows from app.w_world_people r_ where r_.world_id in (${liveWorlds})`);
  // 캐릭터(모든 신청 상태) — 만들던 캐릭터(w_char_drafts)는 본인만 보는 것이라 안 담아요(GM · 주인이 만든 백업에도 · D7 Q6)
  data.w_characters = await rowsOf(sql, have, "w_characters", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) order by r_.world_id, r_.created_at, r_.id), '[]'::jsonb) as rows from app.w_characters r_ where r_.world_id in (${liveWorlds})`);
  // 대화방 · 든 캐릭터 · 메시지 · 받는 이(비공개 방 · 귓속말까지 — D6a 15장 ②). 지운 메시지는 자리만(글은 이미 비어 있어요). 실시간 채널의 열쇠(rt_key)는 안 담아요(되돌리면 새로 만들어요 — Y40)
  const liveRooms = have.has("w_rooms") ? sql`select r.id from app.w_rooms r where r.world_id in (${liveWorlds})` : sql`select ''::text where false`;
  data.w_rooms = await rowsOf(sql, have, "w_rooms", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) - 'rt_key' - 'turn_at' order by r_.world_id, r_.created_at, r_.id), '[]'::jsonb) as rows from app.w_rooms r_ where r_.id in (${liveRooms})`);
  data.w_room_chars = await rowsOf(sql, have, "w_room_chars", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) order by r_.room_id, r_.added_at, r_.character_id), '[]'::jsonb) as rows from app.w_room_chars r_ where r_.room_id in (${liveRooms})`);
  data.w_messages = await rowsOf(sql, have, "w_messages", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) - 'changed_at' - 'calls' order by r_.room_id, r_.seq), '[]'::jsonb) as rows from app.w_messages r_ where r_.room_id in (${liveRooms})`);
  data.w_message_targets = await rowsOf(sql, have, "w_message_targets", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) order by r_.room_id, r_.message_id, r_.character_id), '[]'::jsonb) as rows from app.w_message_targets r_ where r_.room_id in (${liveRooms})`);
  // 손댄 기록(GM 쪽만 보는 것 — 고치거나 지울 수 없어서 백업에도 그대로). 내 세계 설정(w_prefs) · 세계 알림 설정(w_notify)은 본인만 보는 것이라 안 담아요
  data.w_gm_log = await rowsOf(sql, have, "w_gm_log", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) order by r_.world_id, r_.at, r_.id), '[]'::jsonb) as rows from app.w_gm_log r_ where r_.world_id in (${liveWorlds})`);
  // 목록 항목(GM이 만든 것 · 숨긴 것까지) · 캐릭터의 막대와 화폐 · 가방과 장비칸 · 걸린 효과(D6b 15-5 — 놀이 상태는 홈 백업에만)
  // 받을 것(W3-②)도 같은 모양 · 걸려 있는 교환(w_trades)은 그 순간의 상태라 안 담아요(D6b 15-5)
  // 캐릭터의 지금 있는 방(at_room — W5-①)은 그 순간의 자리라 안 담아요
  for (const t of ["w_list_items", "w_char_state", "w_inventory", "w_effects", "w_claims"])
    data[t] = await rowsOf(sql, have, t, () => sql`select coalesce(jsonb_agg((to_jsonb(r_) - 'at_room') order by to_jsonb(r_) ->> 'world_id', to_jsonb(r_) ->> 'character_id', to_jsonb(r_) ->> 'id'), '[]'::jsonb) as rows from ${sql(`app.${t}`)} r_ where r_.world_id in (${liveWorlds})`);
  // 블록 엔진(W4-①): 진입 · 플래그 정의 · 켜진 플래그 · 횟수 기록 · GM 덧칸. 도는 흐름(w_runs)은 그 순간의 상태라 안 담아요(D6b 15-5)
  // 블록이 바꾼 브금(W4-② — w_world_state · w_room_marks) · 일차(W4-③ — w_world_state) · 본 엔딩(W4-③ — w_endings)도 같은 모양. 제한시간(w_timers)은 그 순간의 상태라 안 담아요
  // 장소 · 연결(W5-①)도 같은 모양 · 호감도 · 상점 재고(W6-①) · 퀘스트(W6-②) · 배운 레시피 · 만드는 중 · 심은 칸(W7-①) · 시설 레벨 · 공동 창고와 그 기록(W7-②) · 편지 · 훈련 기록(W7-③) · 펫(W7-④) · 유대 · 뽑기 천장(W7-⑤) · 걸린 상태이상(W8-①-나) · 도감과 받은 핸드아웃(W10-①-가)도. 승인을 기다리는 부탁(w_asks)은 그 순간의 상태라 안 담아요
  // 페어(W8-③-가) — 맺은 것만. 기다리는 신청은 그 순간의 상태이고 두 사람만 보는 것이라 안 담아요(Y177)
  data.w_pairs = await rowsOf(sql, have, "w_pairs", () => sql`select coalesce(jsonb_agg(to_jsonb(r_) order by r_.world_id, r_.a, r_.b), '[]'::jsonb) as rows from app.w_pairs r_ where r_.at is not null and r_.world_id in (${liveWorlds})`);
  for (const t of ["w_favor", "w_shop_stock", "w_quests", "w_recipes", "w_crafting", "w_farm_slots", "w_facility_levels", "w_storage", "w_storage_log", "w_letters", "w_growth_log", "w_pets", "w_bonds", "w_gacha_pity", "w_char_ails", "w_dex", "w_handouts", "w_places", "w_place_links", "w_entries", "w_flag_defs", "w_flag_values", "w_counters", "w_message_gm", "w_world_state", "w_room_marks", "w_endings"])
    data[t] = await rowsOf(sql, have, t, () => sql`select coalesce(jsonb_agg(to_jsonb(r_) order by to_jsonb(r_) ->> 'world_id', to_jsonb(r_)::text), '[]'::jsonb) as rows from ${sql(`app.${t}`)} r_ where r_.world_id in (${liveWorlds})`);
  // 파일 표의 세계 칸은 0018부터 있어요(옛 모양의 DB에서는 세계 파일도 없어요)
  const worldFiles = have.has("w_worlds") ? sql`and (r_.world_id is null or r_.world_id in (${liveWorlds})) and not (r_.state = 'w_char' and r_.w_ref = 'draft')` : sql``;
  data.files = await rowsOf(
    sql,
    have,
    "files",
    () => sql`
      select coalesce(jsonb_agg(to_jsonb(r_) - 'owner_id' order by r_.created_at, r_.id), '[]'::jsonb) as rows from app.files r_
      where r_.state = any(${SNAPSHOT_FILE_STATES}) and r_.draft_id is null
        and (r_.post_id is null or r_.post_id in (${livePosts}))
        and (r_.board_id is null or r_.board_id in (${liveBoards})) ${worldFiles}`,
  );

  // 글쓴이(글 · 댓글 · 메모 낱장에 이름이 남은 사람) — 번호 · 아이디 · 닉네임만
  const ids = new Set();
  for (const r of [...data.posts, ...data.comments, ...data.memo_entries]) if (typeof r.author_id === "string") ids.add(r.author_id);
  // 세계의 GM · 공동 GM · 참여한 사람도(되돌릴 때 이어 주려고)
  for (const r of data.w_worlds) if (typeof r.gm_id === "string") ids.add(r.gm_id);
  for (const r of data.w_world_people) for (const k of ["member_id", "invited_by"]) if (typeof r[k] === "string") ids.add(r[k]);
  for (const r of data.w_characters) for (const k of ["owner_id", "approved_by"]) if (typeof r[k] === "string") ids.add(r[k]);
  for (const r of data.w_rooms) for (const k of ["made_by", "deleted_by"]) if (typeof r[k] === "string") ids.add(r[k]);
  for (const r of data.w_messages) if (typeof r.author_id === "string") ids.add(r.author_id);
  for (const r of data.w_gm_log) if (typeof r.actor_id === "string") ids.add(r.actor_id);
  data.authors = ids.size ? (await sql`select id, login_id, nickname from app.members where id = any(${[...ids]}) order by id`).map((m) => ({ id: m.id, login_id: m.login_id, nickname: m.nickname })) : [];

  // 홈 꾸밈 칸만
  const [hp] = have.has("home_public") ? await sql`select to_jsonb(h) as row from app.home_public h limit 1` : [];
  const home = { v: 1 };
  for (const k of SNAPSHOT_HOME_DECOR) if (hp?.row && hp.row[k] !== undefined) home[k] = hp.row[k];
  data.home = home;

  const [pr] = have.has("home_private") ? await sql`select home_id from app.home_private limit 1` : [];
  const counts = {
    boards: data.boards.filter((b) => b.t === "board").length,
    posts: data.posts.length,
    photos: data.files.filter((f) => f.state === "post").length,
    themes: data.themes.length,
    members: data.authors.length,
    ...(data.w_worlds.length ? { worlds: data.w_worlds.length } : {}),
  };
  return { data, counts, home_id: pr?.home_id ?? "" };
}
