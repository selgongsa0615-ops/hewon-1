import { X } from 'lucide-react';

export type TermsKind = 'service' | 'privacy' | 'marketing';

interface TermsModalProps {
  kind: TermsKind | null;
  onClose: () => void;
}

const TERMS_CONTENT: Record<TermsKind, { title: string; sections: Array<{ heading: string; body: string }> }> = {
  service: {
    title: '서비스 이용약관 (필수)',
    sections: [
      {
        heading: '제1조 (목적)',
        body: '본 약관은 모두온보딩 회원가입 및 계정 관리 서비스 이용에 필요한 권리, 의무 및 책임 사항을 규정합니다.',
      },
      {
        heading: '제2조 (계정 관리)',
        body: '회원은 본인 정보를 정확하게 입력해야 하며, 아이디와 비밀번호 관리 책임은 회원 본인에게 있습니다. 타인의 명의를 도용해 가입할 수 없습니다.',
      },
      {
        heading: '제3조 (서비스 변경 및 중단)',
        body: '운영자는 안정적인 서비스 제공을 위해 시스템 점검 시 사전 공지 후 서비스를 일시 중단할 수 있습니다.',
      },
    ],
  },
  privacy: {
    title: '개인정보 수집 및 이용 동의 (필수)',
    sections: [
      {
        heading: '수집 항목',
        body: '아이디, 비밀번호(단방향 해시), 주민등록번호(암호화 저장·마스킹 표시 또는 생년월일·성별코드), 이메일, 전화번호, 주소.',
      },
      {
        heading: '이용 목적',
        body: '회원 식별, 본인 확인 및 중복 가입 방지, 고지사항 전달, 서비스 문의 응대.',
      },
      {
        heading: '보유 및 안전 조치',
        body: '회원 탈퇴 시 즉시 파기하며, 법령에 따라 보존이 필요한 경우 별도 분리 보관합니다. 비밀번호는 복호화 불가능한 scrypt 해시로, 주민등록번호 전체 입력 시 AES-256-GCM 암호화로 보호됩니다.',
      },
      {
        heading: '법적 안내',
        body: '대한민국 개인정보보호법 제24조의2에 따라 법령상 구체적 근거가 없는 일반 서비스에서는 주민등록번호 뒷자리 전체 수집이 제한될 수 있으므로 실제 서비스 배포 전 "생년월일 + 성별코드" 모드를 권장합니다.',
      },
    ],
  },
  marketing: {
    title: '마케팅 및 혜택 정보 수신 동의 (선택)',
    sections: [
      {
        heading: '수신 내용',
        body: '신규 기능 안내, 업데이트 소식, 이벤트 및 맞춤형 혜택 정보를 이메일 또는 문자 메시지로 발송합니다.',
      },
      {
        heading: '동의 철회',
        body: '선택 동의 사항이므로 거부해도 회원가입 및 기본 서비스 이용에는 제한이 없으며, 내 계정 화면에서 언제든지 변경할 수 있습니다.',
      },
    ],
  },
};

export function TermsModal({ kind, onClose }: TermsModalProps) {
  if (!kind) return null;
  const content = TERMS_CONTENT[kind];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F172A]/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="terms-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-t-2xl border border-[#E2E8F0] bg-white p-6 shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-4 border-b border-[#E2E8F0] pb-4">
          <h2 id="terms-modal-title" className="text-lg font-semibold text-[#0F172A]">
            {content.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-lg text-[#475569] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[60dvh] space-y-4 overflow-y-auto pr-1 text-sm leading-relaxed text-[#475569]">
          {content.sections.map((section) => (
            <div key={section.heading} className="space-y-1">
              <h3 className="font-semibold text-[#0F172A]">{section.heading}</h3>
              <p>{section.body}</p>
            </div>
          ))}
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] w-full cursor-pointer rounded-lg bg-[#0F172A] px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1E293B] sm:w-auto"
          >
            확인
          </button>
        </div>
      </div>
    </div>
  );
}
