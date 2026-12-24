import { useEffect, useState } from 'react';
import { Header } from './components/Header.tsx';
import { SignupForm } from './components/SignupForm.tsx';
import { SignupSuccess } from './components/SignupSuccess.tsx';
import { LoginView } from './components/LoginView.tsx';
import { AccountView } from './components/AccountView.tsx';
import { DeployGuideView } from './components/DeployGuideView.tsx';
import type { ActiveView, AuthResponse, MemberProfile, StorageMode } from './types.ts';

const EDITORIAL_IMAGE = '/src/assets/images/signup_editorial_visual_1798101612595.jpg';

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('signup');
  const [token, setToken] = useState<string | null>(null);
  const [member, setMember] = useState<MemberProfile | null>(null);
  const [storageMode, setStorageMode] = useState<StorageMode>('preview');
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/config-status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { storageMode?: StorageMode } | null) => {
        if (!cancelled && data?.storageMode) {
          setStorageMode(data.storageMode);
        }
      })
      .catch(() => {
        // Keep default preview mode label silently if unreachable.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function handleNavigate(view: ActiveView) {
    if (view === 'account' && !token) {
      setActiveView('login');
      return;
    }
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleSignupSuccess(auth: AuthResponse) {
    setToken(auth.token);
    setMember(auth.member);
    setStorageMode(auth.storageMode);
    setActiveView('success');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleLoginSuccess(auth: AuthResponse) {
    setToken(auth.token);
    setMember(auth.member);
    setStorageMode(auth.storageMode);
    setActiveView('account');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleLogout() {
    setToken(null);
    setMember(null);
    setActiveView('login');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const mobileTabs: Array<{ id: ActiveView; label: string }> = [
    { id: 'signup', label: '회원가입' },
    { id: 'login', label: '로그인' },
    { id: 'guide', label: '연동 가이드' },
  ];

  const isWideView = activeView === 'guide';

  return (
    <div className="flex min-h-dvh flex-col bg-[#F6F8FB] text-[#0F172A]">
      <Header
        activeView={activeView}
        isAuthenticated={Boolean(token && member)}
        onNavigate={handleNavigate}
      />

      {/* Mobile non-sticky navigation tabs (keeps sticky header compact under 15%) */}
      <div className="mx-auto w-full max-w-6xl px-4 pt-3 sm:hidden">
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#E9EEF5] p-1">
          {mobileTabs.map((tab) => {
            const active =
              activeView === tab.id || (tab.id === 'signup' && activeView === 'success');
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleNavigate(tab.id)}
                className={`min-h-[40px] cursor-pointer whitespace-nowrap rounded-md px-2 text-xs font-semibold transition-colors ${
                  active ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 sm:py-10">
        {isWideView ? (
          <div className="mx-auto max-w-3xl">
            <DeployGuideView storageMode={storageMode} />
          </div>
        ) : (
          <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
            {/* Desktop editorial visual column */}
            <aside className="hidden lg:col-span-5 lg:flex lg:flex-col">
              <div className="relative flex min-h-[540px] flex-1 overflow-hidden rounded-2xl border border-[#E2E8F0] bg-[#0F172A]">
                {!imgFailed ? (
                  <img
                    src={EDITORIAL_IMAGE}
                    alt="밝고 미니멀한 서울 디지털 서비스 스튜디오 내부"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="h-full w-full object-cover object-center"
                  />
                ) : (
                  <div className="h-full w-full bg-gradient-to-br from-[#0F172A] via-[#1E3A8A] to-[#1D4ED8]" />
                )}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0F172A]/85 via-[#0F172A]/30 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-8 text-white">
                  <p className="text-xs font-medium text-white/80">
                    PC · 태블릿 · 모바일 반응형
                  </p>
                  <h2 className="mt-2 text-2xl font-bold leading-snug tracking-tight text-balance">
                    어디서나 안전하고 간편한 회원가입
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-white/85">
                    아이디 중복 확인, 비밀번호 강도 검사, 주민등록번호 암호화 및 마스킹, 주소 검색까지
                    한 화면에서 동작합니다. GitHub와 Vercel, Supabase 연결 구성도 함께 포함되어 있습니다.
                  </p>
                </div>
              </div>
            </aside>

            {/* Primary form/content column */}
            <section className="lg:col-span-7">
              {activeView === 'signup' && (
                <SignupForm
                  onSuccess={handleSignupSuccess}
                  onGoLogin={() => handleNavigate('login')}
                />
              )}

              {activeView === 'success' && member && (
                <SignupSuccess
                  member={member}
                  storageMode={storageMode}
                  onGoAccount={() => handleNavigate('account')}
                  onNewSignup={() => {
                    setToken(null);
                    setMember(null);
                    setActiveView('signup');
                  }}
                  onGoGuide={() => handleNavigate('guide')}
                />
              )}

              {activeView === 'login' && (
                <LoginView
                  onSuccess={handleLoginSuccess}
                  onGoSignup={() => handleNavigate('signup')}
                />
              )}

              {activeView === 'account' && token && member && (
                <AccountView
                  token={token}
                  member={member}
                  storageMode={storageMode}
                  onUpdated={(updated) => setMember(updated)}
                  onLogout={handleLogout}
                />
              )}
            </section>
          </div>
        )}
      </main>

      <footer className="border-t border-[#E2E8F0] bg-white py-5">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 text-xs text-[#64748B] sm:flex-row sm:px-6">
          <span>모두온보딩 · 반응형 회원가입 템플릿</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => handleNavigate('guide')}
              className="cursor-pointer hover:text-[#0F172A] hover:underline"
            >
              배포 및 Supabase 설정
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
