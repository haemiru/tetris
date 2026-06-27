-- ============================================================
-- Tetris 인증 + 관리자 승인 스키마 (prefix: tt_)
-- Supabase 대시보드 > SQL Editor 에서 전체 실행
-- ============================================================

-- 1) 프로필 테이블: auth.users 와 1:1, 승인 여부/역할 보관
create table if not exists public.tt_profiles (
  id         uuid        primary key references auth.users(id) on delete cascade,
  email      text,
  approved   boolean     not null default false,
  role       text        not null default 'user',   -- 'user' | 'admin'
  created_at timestamptz not null default now()
);

alter table public.tt_profiles enable row level security;

-- 2) 회원가입 시 프로필 자동 생성 트리거
create or replace function public.tt_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.tt_profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists tt_on_auth_user_created on auth.users;
create trigger tt_on_auth_user_created
  after insert on auth.users
  for each row execute function public.tt_handle_new_user();

-- 3) 관리자 판별 함수 (security definer 로 RLS 재귀 방지)
create or replace function public.tt_is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.tt_profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

-- 4) RLS 정책
-- 본인 프로필 조회
drop policy if exists tt_select_own on public.tt_profiles;
create policy tt_select_own on public.tt_profiles
  for select using (auth.uid() = id);

-- 관리자는 전체 조회
drop policy if exists tt_select_admin on public.tt_profiles;
create policy tt_select_admin on public.tt_profiles
  for select using (public.tt_is_admin());

-- 관리자는 전체 수정 (승인/역할 변경)
drop policy if exists tt_update_admin on public.tt_profiles;
create policy tt_update_admin on public.tt_profiles
  for update using (public.tt_is_admin()) with check (public.tt_is_admin());

-- ============================================================
-- 5) 최초 관리자 지정
--    회원가입을 먼저 한 뒤, 본인 이메일로 아래를 실행하세요.
--    update public.tt_profiles
--    set role = 'admin', approved = true
--    where email = 'your-email@example.com';
-- ============================================================
