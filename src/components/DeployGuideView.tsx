import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { StorageMode } from '../types.ts';

interface DeployGuideViewProps {
  storageMode: StorageMode;
}

const SQL_SNIPPET = `create extension if not exists pgcrypto;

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

alter table public.members enable row level security;
revoke all on public.members from anon;
revoke all on public.members from authenticated;`;

const ENV_SNIPPET = `SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
RRN_ENCRYPTION_KEY=generate_a_long_random_secret_string
SESSION_SECRET=generate_another_long_random_secret_string`;

export function DeployGuideView({ storageMode }: DeployGuideViewProps) {
  const [copiedKey, setCopiedKey] = useState<'sql' | 'env' | null>(null);

  async function copyText(key: 'sql' | 'env', value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setCopiedKey(null);
    }
  }

  return (
    <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-8">
      <div className="mb-6 border-b border-[#E2E8F0] pb-5">
        <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">
          GitHub · Vercel · Supabase 연동 가이드
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
          현재 실행 환경:{' '}
          <span className="font-semibold text-[#0F172A]">
            {storageMode === 'supabase'
              ? 'Supabase 데이터베이스 연결됨'
              : '미리보기 모드 (환경 변수 등록 시 Supabase 자동 연결)'}
          </span>
        </p>
      </div>

      <div className="space-y-8">
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-[#0F172A]">
            01. Supabase 테이블 생성 (SQL Editor)
          </h2>
          <p className="text-sm leading-relaxed text-[#475569]">
            Supabase 대시보드에서 새 프로젝트를 만든 뒤, 왼쪽 메뉴의 SQL Editor에서 아래 스크립트를 실행하세요.
            브라우저 직접 접근은 RLS로 차단되며 서버 키로만 안전하게 읽고 씁니다.
          </p>
          <div className="relative overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#0F172A]">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5 text-xs text-[#CBD5E1]">
              <span className="font-mono">supabase/schema.sql</span>
              <button
                type="button"
                onClick={() => void copyText('sql', SQL_SNIPPET)}
                className="inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-md bg-white/10 px-2.5 text-xs font-medium text-white transition-colors hover:bg-white/20"
              >
                {copiedKey === 'sql' ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>복사됨</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>복사</span>
                  </>
                )}
              </button>
            </div>
            <pre className="max-h-72 overflow-x-auto overflow-y-auto p-4 font-mono text-xs leading-relaxed text-[#E2E8F0]">
              <code>{SQL_SNIPPET}</code>
            </pre>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-base font-semibold text-[#0F172A]">
            02. 환경 변수 설정 (Vercel / Secrets)
          </h2>
          <p className="text-sm leading-relaxed text-[#475569]">
            보안을 위해 <span className="font-mono text-xs text-[#0F172A]">SUPABASE_SERVICE_ROLE_KEY</span>에는
            절대 <span className="font-mono text-xs text-[#0F172A]">VITE_</span> 접두사를 붙이지 마세요.
            Vercel 프로젝트의 Settings &gt; Environment Variables에 그대로 등록하면 됩니다.
          </p>
          <div className="relative overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#0F172A]">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5 text-xs text-[#CBD5E1]">
              <span className="font-mono">.env</span>
              <button
                type="button"
                onClick={() => void copyText('env', ENV_SNIPPET)}
                className="inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-md bg-white/10 px-2.5 text-xs font-medium text-white transition-colors hover:bg-white/20"
              >
                {copiedKey === 'env' ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>복사됨</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>복사</span>
                  </>
                )}
              </button>
            </div>
            <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-[#E2E8F0]">
              <code>{ENV_SNIPPET}</code>
            </pre>
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-base font-semibold text-[#0F172A]">03. GitHub 저장소 연결 및 배포</h2>
          <ol className="space-y-2.5 text-sm leading-relaxed text-[#475569]">
            <li>1. 이 프로젝트를 GitHub 저장소에 푸시합니다.</li>
            <li>2. Vercel 대시보드에서 Add New Project를 눌러 해당 GitHub 저장소를 가져옵니다.</li>
            <li>3. 위 2단계 환경 변수 4개를 입력한 뒤 Deploy 버튼을 누르면 PC·모바일 반응형 배포가 완료됩니다.</li>
          </ol>
        </section>
      </div>
    </div>
  );
}
