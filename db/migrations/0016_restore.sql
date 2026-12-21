-- 0016 · "바꾸기 · 되돌리기"로 표에서 빠진 파일의 자리(백엔드 B15 ②)
--
-- 기준: 25 문서 6장 B15 / D8 3-4 · 6-1 5번("바꾸기"로 사라진 글의 사진은 TRASH_DAYS 뒤에 지워요) · D8 5장(되돌리기) ·
--       X1-02(자리는 서버가 다시 조립) / 정답지 K14 · Z46.
-- 이 파일은 여러 번 돌려도 같은 결과예요(if not exists). 한 번 적용한 변경 파일은 고치지 않아요.
--
-- 왜 있나:
--   홈 백업 "바꾸기"와 자동 백업 "되돌리기"는 지금 홈의 글 · 꾸밈을 백업의 것으로 갈아 끼워요. 그때 표에서 빠지는 파일(글 사진 · 꾸밈 그림 ·
--   로그 얼굴 · 디데이 사진)의 **저장소 파일은 바로 지우지 않고** TRASH_DAYS 동안 남겨 둬요 — 가져오기 직전 자동 백업(사진은 안 들어감)으로
--   되돌렸을 때 사진이 그대로 돌아오게요. 이 표는 "아직 지우지 않은 그 파일들"의 목록이에요.
--   - 날마다 도는 일의 떠도는 파일 정리는 이 표에 있는 번호를 "줄이 있는 파일"로 봐요(지우지 않아요).
--   - 되돌리기 · 같은 홈의 백업 가져오기가 그 번호의 줄을 다시 만들면 이 표에서 빠져요(파일은 제자리 그대로).
--   - gone_at에서 TRASH_DAYS가 지나면 날마다 도는 일이 저장소의 파일과 이 줄을 같이 지워요.
--
-- 누가 볼 수 있나: 아무도(주인 포함 — 서버만). 바깥 열쇠 · 안쪽 읽기 역할 모두 권한 0 · 읽기 규칙 0(job_state와 같은 자리).
-- 백업 파일에는 안 들어가요(D5 8-2 — 지운 것의 자리).

create table if not exists app.files_gone (
  id text primary key check (char_length(id) between 1 and 120),
  state text not null check (state in ('draft', 'post', 'decor', 'face', 'dday')),
  type text not null check (char_length(type) between 3 and 60),
  variants text[] not null default '{}' check (variants <@ array['orig', 'view', 'thumb']::text[]),
  gone_at timestamptz not null default now()
);
alter table app.files_gone enable row level security;
create index if not exists files_gone_at on app.files_gone (gone_at);
