-- 0003 · 로그인: 계정 비밀번호의 지문 · 로그인 표시의 지문
--
-- 기준: 25 문서 6장 B2 / D10 2장 ①(로그인을 우리 서버가 직접 맡아요) · "B1 · B2가 정할 것" / D10-B1 2-1(member_secrets · sessions).
-- 이 파일은 여러 번 돌려도 같은 결과예요(if not exists). 한 번 적용한 변경 파일은 고치지 않아요 — 바꿀 것이 생기면 새 번호의 파일을 더해요.
--
-- 누가 볼 수 있나: **아무도**(주인 포함). 두 표 모두 서버만 읽고 써요.
--   - 바깥 열쇠(브라우저 · 로그인한 사람 · 서버 열쇠)에 권한을 하나도 주지 않아요(0001 · 0002와 같음).
--   - 안쪽 읽기 역할(app_reader)에도 읽기 권한을 주지 않아요 — 그 사람으로 내려가서 읽는 문도 이 두 표는 못 봐요.
--   - 잠금 규칙(RLS)은 켜고 규칙은 하나도 두지 않아요(빌드 때 점검이 "규칙이 꺼진 표"를 막아요).

-- ─────────────────────────────────────────────────────────────
-- ① 계정 비밀번호의 지문 — 한 사람에 한 줄 · 그 사람이 나가면 같이 지워져요
-- ─────────────────────────────────────────────────────────────
-- pw_hash = "scrypt$<logN>$<r>$<p>$<소금>$<지문>"(lib/server/password.ts). 비밀번호 그대로는 어디에도 없어요.
-- 세기를 지문 안에 같이 적어서, 나중에 세기를 올려도 옛 지문으로 확인되고 로그인할 때 새 세기로 바꿔 둬요.
create table if not exists app.member_secrets (
  member_id text primary key references app.members (id) on delete cascade,
  pw_hash text not null check (char_length(pw_hash) between 20 and 300),
  changed_at timestamptz not null default now()
);
alter table app.member_secrets enable row level security;

-- ─────────────────────────────────────────────────────────────
-- ② 로그인 표시의 지문 — 로그인 한 번(기기 하나)에 한 줄
-- ─────────────────────────────────────────────────────────────
-- 브라우저의 쿠키에는 긴 무작위 표시가 있고, 이 표에는 그 표시의 지문(token_hash)만 있어요.
-- DB가 새도 이 표로는 남의 로그인으로 들어올 수 없어요.
-- keep = "이 기기에서 로그인 유지"를 켰나(기기 알림을 켤 수 있는지도 이것으로 — X1-14)
-- expires_at = 이 로그인이 끝나는 때(올 때마다 늘어나요 — KEEP_DAYS / SESSION_SHORT)
-- 비밀번호를 바꾸거나 · 내보내지거나 · 나가면 그 사람의 줄을 다 지워요 → **다음 요청부터 바로 손님**(D2 2-4 · X1-72)
create table if not exists app.sessions (
  token_hash text primary key check (char_length(token_hash) between 20 and 100),
  member_id text not null references app.members (id) on delete cascade,
  keep boolean not null default false,
  made_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  expires_at timestamptz not null
);
alter table app.sessions enable row level security;
create index if not exists sessions_member on app.sessions (member_id);
create index if not exists sessions_expires on app.sessions (expires_at);
