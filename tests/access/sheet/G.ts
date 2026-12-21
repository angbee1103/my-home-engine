import type { Line } from "../types";

/**
 * G. 딸린 것 · 사진(D7 5장 G · 25 문서 6장 B5 · B6 · B7) — B5는 사진 줄(G1 · G2 · G5), B6은 G8(댓글), B7은 G3 · G4 · G8의 메모 낱장 꼬리표를 켜요.
 * B8은 G7(연결 줄)과 G3의 프로필 · 페어 꼬리표(G3-card)를 켜요. 나머지 G 줄은 그 문을 만드는 묶음에서(G3 · G4의 위젯 쪽은 B11 · B12).
 * 서버 문(api)과 가짜 문(fake)에 같은 일을 해 보고 답이 같은지 봐요. "표를 직접"(inner) 꼬리표 줄은 DB의 읽기 규칙 몫이에요.
 * 해 보는 일은 tests/db/files.test.ts(api · fake)와 tests/db/inner.test.ts(inner)의 PROBES에 있어요.
 */
const GUESTY = ["guest", "pending", "rejected", "world_only"] as const;

export const G: Line[] = [
  {
    id: "G1",
    who: [...GUESTY, "left"],
    action: "file_url",
    target: "file:멤버 공개 글의 사진 · 안 푼 비밀번호 글의 사진 · 남의 비공개 글의 사진",
    via: ["api", "fake"],
    expect: "notfound",
    say: "못 읽는 글의 사진: 보기 주소 · 원본 주소 모두 '없음'(있는 사진인지도 모름 — 없는 번호와 같은 답) · 앨범 글을 가리켜도 같음",
    since: "B5",
  },
  { id: "G1-o", who: ["member2", "co"], action: "file_original", target: "file:남의 비공개 글의 사진 · 안 푼 비밀번호 글의 사진", via: ["api", "fake"], expect: "notfound", say: "원본 내려받기도 같음 — 못 읽는 글의 사진은 '없음'(공동 작성자도)", since: "B5" },
  { id: "G1-b", who: [...GUESTY, "member2", "co"], action: "table.select", target: "table:app.files#unreadable", via: ["inner"], expect: "rows0", say: "표를 직접(그 사람으로 내려가서): 못 읽는 글의 사진 줄 · 남이 올리고 안 붙인 사진 줄 · 올리는 중인 줄 0줄", since: "B5" },
  {
    id: "G2",
    who: "guest",
    action: "file_url",
    target: "file:좁혀진 글의 사진 · 시간이 지난 임시 주소",
    via: ["api"],
    expect: "notfound",
    say: "글을 좁힌 다음 요청부터 새 주소 0 / 이미 나간 주소는 서명한 때부터 SIGNED_URL_TTL이 지나면 저장소가 안 열어 줌(주소에 끝나는 때가 박혀 있어요)",
    since: "B5",
  },
  {
    id: "G3",
    who: [...GUESTY, "member2"],
    action: "file_url",
    target: "file:프로필 · 페어 · 포스팅이 '앨범에서 고른' 사진(그 앨범 사진을 좁히거나 지운 뒤)",
    via: ["api", "fake"],
    expect: "notfound",
    say: "'앨범에서 고른' 사진은 그 앨범 사진을 읽을 수 있는 사람에게만 — 앨범 사진을 멤버 공개 · 비공개로 좁히거나 휴지통으로 보낸 다음 요청부터 그 칸만 빈칸(주소 0 · 설명 0 · 묶어 받기도 빈칸 · 위젯 쪽은 B11 · B12)",
    since: "B7",
  },
  {
    id: "G4",
    who: [...GUESTY],
    action: "list_posts",
    target: "board:앨범 통째로(묶음으로 올린 사진 가운데 한 장만 멤버 공개)",
    via: ["api", "fake"],
    expect: "absent",
    say: "앨범을 통째로 받을 때(목록 · 묶음 칸 · 크게 보기 · 앨범에서 고르기) 손님 쪽에게 멤버 공개 사진 0 — 묶음 칸의 사진 번호(group_ids)에도 없음(미니갤러리 위젯 쪽은 B11)",
    since: "B7",
  },
  {
    id: "G5",
    who: ["guest", "member1", "member2", "co", "owner"],
    action: "list_album_photos",
    target: "post:앨범 글 전부(멤버 공개 · 비밀번호 · 비공개 · 못 보는 게시판)",
    via: ["api", "fake"],
    expect: "own",
    say: "'앨범에서 고르기' 창: 내가 읽을 수 있는 앨범 사진만(잠긴 글 · 남의 비공개 · 못 보는 게시판 0) · 쪽 · 전체 수도 두 문이 같음(연관 포스트 찾기 창은 B4의 D13 · find_posts)",
    since: "B5",
  },
  {
    id: "G8",
    who: [...GUESTY, "member2", "co", "co2"],
    action: "table.select",
    target: "table:app.comments#unreadable",
    via: ["inner"],
    expect: "rows0",
    say: "표를 직접(그 사람으로 내려가서): 못 읽는 글(멤버 공개 · 안 푼 비밀번호 · 남의 비공개 · 휴지통)의 댓글 · 지운 댓글 0줄(메모 낱장은 B7 · 로그 줄은 B9)",
    since: "B6",
  },
  {
    id: "G8-b",
    who: [...GUESTY, "member2", "co", "co2"],
    action: "table.select",
    target: "table:app.memo_entries#unreadable",
    via: ["inner"],
    expect: "rows0",
    say: "표를 직접(그 사람으로 내려가서): 못 읽는 메모 타래(멤버 공개 · 안 푼 비밀번호 · 남의 비공개 · 못 보는 게시판 · 휴지통)의 낱장 · 지운 낱장 0줄",
    since: "B7",
  },
  {
    id: "G8-c",
    who: [...GUESTY, "member2", "co"],
    action: "list_memo_entries",
    target: "post:못 읽는 메모 타래(멤버 공개 · 비밀번호 · 남의 비공개 · 공동 작성자부터 게시판)",
    via: ["api", "fake"],
    expect: "absent",
    leak: ["CANARY-"],
    say: "못 읽는 타래의 낱장 받기 — 없음(남의 비공개 · 없는 타래 · 다른 종류) 또는 권한 없음(잠긴 타래 · 못 보는 게시판) · 낱장 하나도 안 옴",
    since: "B7",
  },
  /* ── B8 — 프로필 · 페어의 연결 줄 · 앨범에서 고른 사진(해 보는 일은 tests/db/writes3.test.ts · inner.test.ts) ── */
  {
    id: "G7",
    who: [...GUESTY, "member2", "co"],
    action: "get_post",
    target: "post:누구나 보는 카드(다른 버전 · 로그) · 연관 포스트가 있는 글",
    via: ["api", "fake"],
    expect: "absent",
    leak: ["CANARY-"],
    say: "한쪽을 못 읽는 사람에게 연결 줄(다른 버전 동그라미 · 로그 탭 · 연관 포스트) 없음 — 그 카드 · 글의 제목 · 번호 · 그림 0 · 읽을 수 있는 쪽만 실림",
    since: "B8",
  },
  { id: "G7-b", who: [...GUESTY, "member2", "co"], action: "table.select", target: "table:app.post_links#unreadable", via: ["inner"], expect: "rows0", say: "표를 직접(그 사람으로 내려가서): 한쪽이라도 못 읽는 연결 줄(다른 버전 · 로그 · 연관 포스트) · 휴지통 글의 연결 줄 0줄", since: "B8" },
  { id: "G3-card", who: [...GUESTY, "member2"], action: "file_url", target: "file:프로필 · 페어에 '앨범에서 고른' 사진", via: ["api", "fake"], expect: "notfound", say: "프로필 · 페어에 '앨범에서 고른' 사진: 그 앨범 사진을 비공개로 좁히거나 휴지통으로 보낸 다음 요청부터 그 칸만 없음(카드 · 페어의 다른 칸은 그대로)", since: "B8" },
  /* ── B9 — TRPG 로그(해 보는 일: 표를 직접 = inner.test.ts · 문 = logs.test.ts) ── */
  { id: "G8-log", who: [...GUESTY, "member2", "co"], action: "table.select", target: "table:app.log_chunks · app.log_heads#unreadable", via: ["inner"], expect: "rows0", leak: ["CANARY-log"], say: "표를 직접(그 사람으로 내려가서): 못 읽는 세션(멤버 공개 · 남의 비공개 · 안 푼 비밀번호 · 휴지통)의 로그 묶음 · 머리 0줄 — 읽을 수 있는 세션은 읽힘", since: "B9" },
  { id: "G8-log-door", who: [...GUESTY, "member2"], action: "get_log", target: "post:못 읽는 세션의 로그(묶음 나눠 받기 포함)", via: ["api", "fake"], expect: "denied", leak: ["CANARY-log"], say: "못 읽는 세션의 로그 보기 · 묶음 나눠 받기 — 없음 · 권한 없음 · 비밀번호(줄 0 · 화자 0 · 목차 0)", since: "B9" },
  { id: "G9", who: [...GUESTY], action: "table.select", target: "table:app.log_speakers#known", via: ["inner"], expect: "rows0", say: "그 게시판에 못 쓰는 사람이 로그 화자 표를 직접 — 기억해 둔 화자 0줄(세션의 화자는 그 세션을 읽을 수 있을 때만)", since: "B9" },
  { id: "G9-door", who: [...GUESTY, "left"], action: "log_speakers_known", target: "board:세션 — 기억해 둔 화자", via: ["api", "fake"], expect: "denied", say: "기억해 둔 화자(다음 가져오기의 처음 값)는 그 게시판에 쓸 수 있는 사람만 — 손님 쪽은 거절", since: "B9" },
  { id: "G11-book", who: ["guest", "pending", "member2", "co", "owner"], action: "table.select", target: "table:app.book_presets#member1", via: ["inner"], expect: "rows0", leak: ["CANARY-909"], say: "표를 직접: 리플레이북 설정 묶음은 본인 줄만 — 주인도 남의 줄 0줄 · 손님 쪽은 0줄", since: "B9" },
  { id: "G13", who: [...GUESTY, "member2"], action: "get_log", target: "post:못 읽는 세션의 리플레이북", via: ["api", "fake"], expect: "denied", say: "못 읽는 사람이 그 세션의 리플레이북 보기 — 거절(책은 브라우저가 이 로그로만 만들어서, 로그를 못 받으면 책도 없어요)", since: "B9" },
  { id: "G20", who: ["guest", "pending", "member2", "co", "owner"], action: "table.select", target: "table:app.log_styles#member1", via: ["inner"], expect: "rows0", leak: ["CANARY-908"], say: "★ 표를 직접: 기억한 로그 글 모양은 본인 줄만 — 주인도 남의 줄 0줄(문 log_style_mine도 내 것만)", since: "B9" },
  // B10 — 위젯 · 지난 배치 · 컬러 세트(D7 G10 · G14 · D9 5-1 3번 · X1-07)
  { id: "G10", who: [...GUESTY, "member1", "co"], delegates: "except:theme", action: "table.select", target: "table:app.widgets#넣어 둔 것 · app.layout_history · app.color_sets", via: ["inner"], expect: "rows0", leak: ["CANARY-910", "CANARY-911", "CANARY-912"], say: "주인 · '테마 · 꾸미기'를 맡은 공동 작성자 말고: 위젯 표 · 지난 배치 · 컬러 세트를 직접 — 0줄(넣어 둔 위젯 이름 · 지난 배치 · 세트 이름의 표식 0)", since: "B10" },
  { id: "G10-door", who: [...GUESTY, "member1", "co", "left"], delegates: "except:theme", action: "layout_history_list", target: "door:layout_history_list · list_other_widgets · color_sets_list · list_widgets(넣어 둔 것)", via: ["api", "fake"], expect: "denied", leak: ["CANARY-910", "CANARY-911", "CANARY-912"], say: "주인 · '테마 · 꾸미기'를 맡은 공동 작성자 말고: 지난 배치 · 다른 테마의 위젯 · 컬러 세트 — 거절 / 위젯 목록에는 꺼낸 위젯만(넣어 둔 위젯 0 · 표식 0)", since: "B10" },
  { id: "G10-other", who: [...GUESTY, "member1", "co", "left"], delegates: "except:theme", action: "list_other_widgets", target: "door:list_other_widgets", via: ["api", "fake"], expect: "denied", say: "주인 쪽 말고: 다른 테마의 위젯(넣어 둔 것 포함)을 받는 문 — 거절", since: "B10" },
  { id: "G10-sets", who: [...GUESTY, "member1", "co", "left"], delegates: "except:theme", action: "color_sets_list", target: "door:color_sets_list", via: ["api", "fake"], expect: "denied", leak: ["CANARY-912"], say: "주인 쪽 말고: 컬러 세트 목록 — 거절(세트 이름의 표식 0)", since: "B10" },
  { id: "G14", who: [...GUESTY, "member1", "member2", "co"], delegates: "except:theme", action: "table.select", target: "table:app.widgets", via: ["inner"], expect: "rows0", leak: ["CANARY-910", "CANARY-913"], say: "손님 쪽 · 멤버(+ 테마를 안 맡은 공동 작성자)가 위젯 표를 직접 — 0줄(꺼낸 위젯도 서버가 걸러 준 것만 받아요 · X1-07)", since: "B10" },
  { id: "G14-door", who: [...GUESTY, "member1", "co"], delegates: "except:theme", action: "list_widgets", target: "widget:꺼낸 위젯의 안 설정 — 가리키는 칸(게시판 · 태그 · 앨범 글 · 디데이 · 달마다 사진)", via: ["api", "fake"], expect: "absent", leak: ["CANARY-914"], say: "주인 쪽이 아닌 사람이 받는 위젯 안 설정에 무엇을 가리키는 칸 0(X1-07 · GUEST_CFG의 drop · 앨범 글을 가리키는 그림 0) — 두 문이 같은 칸", since: "B10" },
  { id: "G16", who: [...GUESTY, "member1", "co"], delegates: "except:theme", action: "list_widgets", target: "widget:GUEST_CFG 표에 없는 칸 · 모르는 위젯 종류", via: ["api", "fake"], expect: "absent", leak: ["CANARY-913"], say: "★ 주인 쪽이 아닌 사람이 받는 위젯 설정에는 GUEST_CFG 표의 keep · clean 칸만 — 표에 없는 칸 · 모르는 종류의 위젯은 0(D9 5-1 3번)", since: "B10" },
  // ── B11: 위젯 안 내용(view — 보는 사람마다 · 못 보는 것은 처음부터 안 줌) — 해 보는 일은 tests/db/calendar.test.ts ──
  { id: "G3-widget", who: [...GUESTY, "member2"], action: "list_widgets", target: "widget:배너 · 미니갤러리 · 캘린더 달마다 사진 · 테마 위젯 · 브금 판 · 대사 그림에 '앨범에서 고른' 사진", via: ["api", "fake"], expect: "absent", say: "위젯 안에 '앨범에서 고른' 사진: 그 앨범 글을 못 읽는 사람에게는 그 칸이 빠짐(번호도 안 감) · 앨범 글을 좁히거나 휴지통으로 보낸 다음 요청부터 — 두 문이 같은 칸", since: "B11" },
  { id: "G4-widget", who: [...GUESTY, "left"], action: "list_widgets", target: "widget:미니갤러리 '앨범 통째로' · 캘린더 '앨범 태그에서 달마다'", via: ["api", "fake"], expect: "absent", say: "미니갤러리가 '앨범 게시판 통째로' · 캘린더가 '앨범 태그에서 달마다'일 때 손님 쪽에게 멤버 공개 · 비공개 · 휴지통 사진 0 · 게시판을 못 보면 사진 0", since: "B11" },
  { id: "G6", who: [...GUESTY, "left"], action: "list_widgets", target: "widget:볼 수 없는 게시판을 고른 투두 / 위시 위젯", via: ["api", "fake"], expect: "absent", leak: ["CANARY-todo"], say: "게시판을 못 보는 사람에게 투두 위젯의 항목 · 남은 수 · 다 한 수 · 게시판 이름 0(todo = null) · 볼 수 있으면 읽을 수 있는 항목만", since: "B11" },
  // ── B12: 스티커 보관함 · 붙인 스티커의 앨범 글 스티커(D9 5-3 F17 ② · F19 ①) — 해 보는 일은 tests/db/stickers.test.ts ──
  { id: "G21", who: [...GUESTY, "left", "member1", "member2", "co"], action: "sticker_list", target: "door:sticker_list · placed_sticker_list · calendar_month — 그 사람이 못 읽는 앨범 글 사진으로 만든 스티커", via: ["api", "fake"], expect: "absent", say: "★ 앨범 글 사진으로 만든 스티커는 그 글을 읽을 수 있는 사람에게만 — 보관함 · 바탕화면에 붙인 것 · 캘린더 날짜에 붙인 것 모두 그 장이 통째로 빠짐(번호 · 글 번호도 안 감) · 글을 좁히거나 휴지통으로 보낸 다음 요청부터 · 두 문이 같은 답", since: "B12" },
  { id: "G21-rows", who: [...GUESTY, "left", "member1", "member2", "co"], action: "table.select", target: "table:app.stickers · app.placed_stickers — 못 읽는 앨범 글 스티커", via: ["inner"], expect: "rows0", say: "표를 직접(그 사람으로 내려가서): 못 읽는 앨범 글 스티커 · 그 스티커를 붙인 줄은 0줄(읽기 규칙 app.sticker_ok) · 직접 올린 꾸밈 그림 스티커는 누구나 읽어요", since: "B12" },
  { id: "G22", who: ["co"], action: "placed_sticker_add", target: "door:placed_sticker_add · calendar_sticker_set — 붙이는 사람이 못 읽는 앨범 글 스티커", via: ["api", "fake"], expect: "denied", say: "★ 붙일 수 있는 스티커 = 붙이는 사람이 읽을 수 있는 것만 — 못 읽는 앨범 글 스티커의 번호를 바탕화면 · 캘린더 날짜에 끼워 넣으면 '값이 틀림'(아무것도 안 바뀜) · 그 장을 옮기기 · 떼기도 '없음'", since: "B12" },
  // ── B13: 알림 · 알림 설정 · 기기(D9 5-2 · D8 4장) — 해 보는 일은 tests/db/notify.test.ts(api · fake) · inner.test.ts(G11) ──
  { id: "G11", who: ["guest", "pending", "rejected", "world_only", "member2", "co", "owner", "left"], action: "table.select", target: "table:app.notifications · app.notify_prefs · app.push_devices#member1", via: ["inner"], expect: "rows0", leak: ["CANARY-"], say: "표를 직접(그 사람으로 내려가서): 남의 알림 · 알림 설정 · 기기 줄은 주인도 0줄 · 손님 쪽은 0줄 — 본인 줄만 읽혀요", since: "B13" },
  { id: "G11-door", who: ["member2", "co", "owner"], action: "notify_read", target: "door:notify_read · notify_list · notify_count — 멤버 1의 알림 번호", via: ["api", "fake"], expect: "denied", say: "남의 알림 번호로 [읽음] — 값이 틀림 · 아무것도 안 바뀜 / 알림 창 · 종 숫자에는 내 것만(주인도 남의 것 0)", since: "B13" },
  { id: "G12", who: "member1", action: "notify_list", target: "notify:그사이 못 보게 된 글(휴지통 · 비공개로 좁힘 · 게시판을 좁힘)의 알림", via: ["api", "fake"], expect: "absent", leak: ["CANARY-"], say: "그사이 못 보게 된 글의 알림 — 〈볼 수 없는 글이에요〉만(제목 · 게시판 이름 · 갈 곳 0 · 눌러도 안 감) · 다시 볼 수 있게 되면 그대로 돌아와요", since: "B13" },
  { id: "G15", who: "co", action: "join_apply", target: "notify:가입 신청 알림", via: ["api", "fake"], expect: "absent", say: "★ 가입 신청 알림에는 처음부터 닉네임 0 · '가입 승인' 맡기기가 빠진 뒤에도 0(갈 곳도 비움) · 맡기기를 끈 공동 작성자에게는 새 신청 알림이 안 감", since: "B13" },
  { id: "G17", who: "everyone", action: "comment_create", target: "notify:댓글 · 답글 · 메모 잇기 · 가입 신청 · 공동 작성자의 코드로 만드는 알림", via: ["api", "fake"], expect: "absent", say: "★ 알림은 받는 사람이 그 순간 볼 수 있을 때만 · 내가 한 일은 나에게 0 · 비밀번호 글의 알림은 쓴 사람과 주인에게만(X1-83 — 비밀번호를 푼 멤버에게도 0) · 끈 종류 0 · 손님 · 승인 대기에게 0 · 같은 글 · 타래의 안 읽은 알림은 한 줄로", since: "B13" },
  { id: "G17-count", who: ["owner", "co", "member1"], action: "notify_read", target: "notify:몇 개인지 · 그 자리에서 처리하거나 본 것", via: ["api", "fake"], expect: "own", say: "알림의 'N개'는 아직 안 처리하고 안 본 것만: 종 모양에서 안 누르고 승인 · 거절 · 신청 취소 · 타래 보기 · 댓글 펼쳐 보기를 하면 그만큼 빠지고 0이면 읽음 · 지운 낱장과 댓글도 빠짐 · 남의 알림 줄은 그대로", since: "B13" },
  { id: "G19", who: ["member1", "co", "owner"], action: "notify_prefs_set", target: "door:notify_prefs_set — 끌 수 없는 종류 · 모르는 종류 · 틀린 시각", via: ["api", "fake"], expect: "denied", say: "★ 알림 설정: 끌 수 없는 종류(공동 작성자의 백업 · 코드 · 저장 공간) · 모르는 종류 끄기 · '25:00' 같은 시각 — 값이 틀림 · 아무것도 안 바뀜", since: "B13" },
  // ── B15 ①: 테마 팩 · 백업 만들기의 알림(가져오기 · 되돌리기는 ②의 G18-b) ──
  { id: "G18-a", who: ["owner", "co"], delegates: "all", action: "theme_import", target: "notify:테마 팩 가져오기 · 백업 만들기", via: ["api", "fake"], expect: "absent", say: "★ 테마 팩 가져오기는 알림 0 · 백업 만들기는 공동 작성자가 했을 때만 주인에게 한 줄(주인이 하면 0 · 멤버 · 손님 쪽에게 0)", since: "B15" },
  { id: "G18-b", who: ["owner", "co"], delegates: "all", action: "backup_import", target: "notify:가져오기 · 되돌리기", via: ["api", "fake"], expect: "absent", say: "★ 가져오기 · 되돌리기는 가져온 글로 알림을 만들지 않음 · '바꾸기'로 사라진 글 · 일정을 가리키는 알림 0 · 공동 작성자가 하면 주인에게만 한 줄(X1-10)", since: "B15" },
];
