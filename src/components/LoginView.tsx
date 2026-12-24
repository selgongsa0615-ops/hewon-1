import { useState, type FormEvent } from 'react';
import { AlertCircle, Eye, EyeOff, Loader2 } from 'lucide-react';
import type { AuthResponse } from '../types.ts';
import { readApiJson } from '../utils/api.ts';

interface LoginViewProps {
  onSuccess: (auth: AuthResponse) => void;
  onGoSignup: () => void;
}

export function LoginView({ onSuccess, onGoSignup }: LoginViewProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanUsername = username.trim().toLowerCase();
    if (!cleanUsername || !password) {
      setError('아이디와 비밀번호를 모두 입력해 주세요.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUsername, password }),
      });
      const { data, error: parseErr } = await readApiJson<
        Partial<AuthResponse> & { error?: string }
      >(res);
      if (parseErr || !data) {
        setError(parseErr || '서버 응답을 확인하지 못했습니다.');
        return;
      }
      if (!res.ok || !data.token || !data.member || !data.storageMode) {
        setError(data.error || '로그인에 실패했습니다.');
        return;
      }
      onSuccess({
        token: data.token,
        member: data.member,
        storageMode: data.storageMode,
      });
    } catch {
      setError('네트워크 오류가 발생했습니다. 다시 시도해 주세요.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-8">
      <div className="mb-6 border-b border-[#E2E8F0] pb-5">
        <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">로그인</h1>
        <p className="mt-1.5 text-sm text-[#475569]">
          가입하신 아이디와 비밀번호로 계정 정보를 확인하고 수정할 수 있습니다.
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="login-username" className="block text-sm font-medium text-[#0F172A]">
            아이디
          </label>
          <input
            id="login-username"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
              setError(null);
            }}
            placeholder="아이디 입력"
            className="min-h-[46px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8]"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="login-password" className="block text-sm font-medium text-[#0F172A]">
            비밀번호
          </label>
          <div className="relative">
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError(null);
              }}
              placeholder="비밀번호 입력"
              className="min-h-[46px] w-full rounded-lg border border-[#CBD5E1] bg-white pl-3.5 pr-11 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8]"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? '비밀번호 숨기기' : '비밀번호 보기'}
              className="absolute right-0 top-0 flex h-[46px] w-[44px] cursor-pointer items-center justify-center text-[#64748B] hover:text-[#0F172A]"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-3 text-sm text-[#B91C1C]"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="pt-2 space-y-3">
          <button
            type="submit"
            disabled={loading}
            className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-70"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{loading ? '확인 중...' : '로그인'}</span>
          </button>

          <p className="text-center text-sm text-[#475569]">
            아직 회원이 아니신가요?{' '}
            <button
              type="button"
              onClick={onGoSignup}
              className="cursor-pointer font-semibold text-[#1D4ED8] hover:underline"
            >
              회원가입하기
            </button>
          </p>
        </div>
      </form>
    </div>
  );
}
