import { CheckCircle2 } from 'lucide-react';
import type { MemberProfile, StorageMode } from '../types.ts';

interface SignupSuccessProps {
  member: MemberProfile;
  storageMode: StorageMode;
  onGoAccount: () => void;
  onNewSignup: () => void;
  onGoGuide: () => void;
}

export function SignupSuccess({
  member,
  storageMode,
  onGoAccount,
  onNewSignup,
  onGoGuide,
}: SignupSuccessProps) {
  const formattedDate = new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(member.createdAt));

  const rows = [
    { label: '아이디', value: member.username, mono: true },
    { label: '주민등록번호', value: member.rrnMasked, mono: true },
    { label: '이메일', value: member.email, mono: false },
    { label: '전화번호', value: member.phone, mono: true },
    {
      label: '주소',
      value: [member.postalCode ? `(${member.postalCode})` : '', member.address, member.addressDetail]
        .filter(Boolean)
        .join(' '),
      mono: false,
    },
    { label: '가입 일시', value: formattedDate, mono: true },
  ];

  return (
    <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 sm:p-8">
      <div className="mb-6 flex flex-col items-start gap-3 border-b border-[#E2E8F0] pb-6">
        <CheckCircle2 className="h-10 w-10 text-[#15803D]" />
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">
            회원가입이 완료되었습니다
          </h1>
          <p className="mt-1.5 text-sm text-[#475569]">
            {storageMode === 'supabase'
              ? '입력하신 회원 정보가 Supabase 데이터베이스에 안전하게 저장되었습니다.'
              : '미리보기 세션에 안전하게 저장되었습니다. Vercel · Supabase 연결 시 실제 DB에 영구 저장됩니다.'}
          </p>
        </div>
      </div>

      <dl className="divide-y divide-[#F1F5F9]">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex flex-col gap-1 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
          >
            <dt className="text-xs font-medium text-[#64748B] shrink-0">{row.label}</dt>
            <dd
              className={`text-sm font-medium text-[#0F172A] break-words sm:text-right ${
                row.mono ? 'font-mono tabular-nums' : ''
              }`}
            >
              {row.value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-7 flex flex-col gap-2.5 sm:flex-row">
        <button
          type="button"
          onClick={onGoAccount}
          className="min-h-[46px] flex-1 cursor-pointer rounded-lg bg-[#1D4ED8] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF]"
        >
          내 계정 관리
        </button>
        <button
          type="button"
          onClick={onGoGuide}
          className="min-h-[46px] flex-1 cursor-pointer rounded-lg border border-[#CBD5E1] bg-white px-5 py-2.5 text-sm font-medium text-[#0F172A] transition-colors hover:bg-[#F8FAFC]"
        >
          Supabase 연동 가이드
        </button>
      </div>

      <button
        type="button"
        onClick={onNewSignup}
        className="mt-4 w-full cursor-pointer text-center text-xs font-medium text-[#64748B] hover:text-[#0F172A] hover:underline"
      >
        다른 아이디로 다시 테스트하기
      </button>
    </div>
  );
}
