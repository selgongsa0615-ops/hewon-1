import type { ActiveView } from '../types.ts';

interface HeaderProps {
  activeView: ActiveView;
  isAuthenticated: boolean;
  onNavigate: (view: ActiveView) => void;
}

export function Header({ activeView, isAuthenticated, onNavigate }: HeaderProps) {
  const navItems: Array<{ id: ActiveView; label: string }> = [
    { id: 'signup', label: '회원가입' },
    { id: 'login', label: '로그인' },
    { id: 'guide', label: '연동 가이드' },
  ];

  const isNavActive = (id: ActiveView) => {
    if (id === 'signup' && (activeView === 'signup' || activeView === 'success')) return true;
    return activeView === id;
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-[#FFFFFF]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 md:h-16">
        <button
          type="button"
          onClick={() => onNavigate('signup')}
          className="cursor-pointer whitespace-nowrap shrink-0 text-lg font-bold tracking-tight text-[#0F172A] transition-colors hover:text-[#1D4ED8]"
        >
          모두온보딩
        </button>

        <nav
          aria-label="주요 메뉴"
          className="hidden items-center gap-7 text-sm font-medium text-[#475569] sm:flex"
        >
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`cursor-pointer whitespace-nowrap shrink-0 border-b-2 py-1 transition-colors ${
                isNavActive(item.id)
                  ? 'border-[#1D4ED8] text-[#0F172A]'
                  : 'border-transparent hover:text-[#0F172A]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center shrink-0">
          {isAuthenticated ? (
            <button
              type="button"
              onClick={() => onNavigate('account')}
              className="min-h-[40px] cursor-pointer whitespace-nowrap shrink-0 rounded-lg bg-[#1D4ED8] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1E40AF]"
            >
              내 계정
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate(activeView === 'login' ? 'signup' : 'login')}
              className="min-h-[40px] cursor-pointer whitespace-nowrap shrink-0 rounded-lg bg-[#0F172A] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1E293B]"
            >
              {activeView === 'login' ? '회원가입' : '로그인'}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
