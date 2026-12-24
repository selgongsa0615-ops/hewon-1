-- Supabase PostgreSQL Schema for 모두온보딩 회원가입 서비스
-- Supabase Dashboard > SQL Editor 에서 이 전체 스크립트를 실행하세요.

create extension if not exists pgcrypto;

create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  username text not null unique check (username ~ '^[a-z0-9_]{4,20}$'),
  password_hash text not null,
  rrn_mode text not null default 'full' check (rrn_mode in ('full', 'partial')),
  rrn_masked text not null,
  rrn_encrypted text,
  rrn_hash text unique,
  email text not null unique,
  phone text not null,
  postal_code text not null default '',
  address text not null,
  address_detail text not null default '',
  marketing_agreed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 빠른 조회 및 중복 검증용 인덱스
create index if not exists idx_members_username on public.members (username);
create index if not exists idx_members_email on public.members (email);
create index if not exists idx_members_created_at on public.members (created_at desc);

-- updated_at 자동 갱신 트리거
create or replace function public.handle_members_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_members_updated_at on public.members;
create trigger trg_members_updated_at
  before update on public.members
  for each row
  execute function public.handle_members_updated_at();

-- 보안 강화: Row Level Security (RLS) 활성화
-- 브라우저(anon 키)에서 직접 개인정보 테이블을 조회/수정할 수 없도록 차단합니다.
-- 서버(/api/*)의 SUPABASE_SERVICE_ROLE_KEY 를 통해서만 안전하게 접근합니다.
alter table public.members enable row level security;

revoke all on public.members from anon;
revoke all on public.members from authenticated;
