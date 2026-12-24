import { useState, type FormEvent } from 'react';
import { AlertCircle, Check, Loader2, LogOut, Search, Trash2 } from 'lucide-react';
import type { MemberProfile, StorageMode } from '../types.ts';
import {
  formatPhoneNumber,
  sanitizeDigits,
  validateAddress,
  validateEmail,
  validatePhone,
} from '../shared/validation.ts';
import { openAddressSearch } from '../utils/postcode.ts';
import { readApiJson } from '../utils/api.ts';

interface AccountViewProps {
  token: string;
  member: MemberProfile;
  storageMode: StorageMode;
  onUpdated: (member: MemberProfile) => void;
  onLogout: () => void;
}

export function AccountView({
  token,
  member,
  storageMode,
  onUpdated,
  onLogout,
}: AccountViewProps) {
  const [email, setEmail] = useState(member.email);
  const [phone, setPhone] = useState(member.phone);
  const [postalCode, setPostalCode] = useState(member.postalCode);
  const [address, setAddress] = useState(member.address);
  const [addressDetail, setAddressDetail] = useState(member.addressDetail);
  const [marketingAgreed, setMarketingAgreed] = useState(member.marketingAgreed);

  const [saving, setSaving] = useState(false);
  const [searching, setSearching] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function handleSearchAddress() {
    setSearching(true);
    setFeedback(null);
    try {
      const result = await openAddressSearch();
      if (result) {
        setPostalCode(result.zonecode);
        const extra = result.buildingName ? ` (${result.buildingName})` : '';
        setAddress(`${result.roadAddress || result.jibunAddress}${extra}`);
      }
    } catch {
      setFeedback({ type: 'err', text: '주소 검색 창을 열 수 없습니다. 직접 입력해 주세요.' });
    } finally {
      setSearching(false);
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);

    const emailErr = validateEmail(email);
    if (emailErr) {
      setFeedback({ type: 'err', text: emailErr });
      return;
    }
    const phoneErr = validatePhone(phone);
    if (phoneErr) {
      setFeedback({ type: 'err', text: phoneErr });
      return;
    }
    const addressErr = validateAddress(postalCode, address);
    if (addressErr) {
      setFeedback({ type: 'err', text: addressErr });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/me', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          phone,
          postalCode: postalCode.trim(),
          address: address.trim(),
          addressDetail: addressDetail.trim(),
          marketingAgreed,
        }),
      });
      const { data, error: parseErr } = await readApiJson<{
        member?: MemberProfile;
        error?: string;
      }>(res);
      if (parseErr || !data) {
        setFeedback({ type: 'err', text: parseErr || '서버 응답을 확인하지 못했습니다.' });
        return;
      }
      if (!res.ok || !data.member) {
        setFeedback({ type: 'err', text: data.error || '수정에 실패했습니다.' });
        return;
      }
      onUpdated(data.member);
      setFeedback({ type: 'ok', text: '회원 정보가 저장되었습니다.' });
    } catch {
      setFeedback({ type: 'err', text: '네트워크 오류가 발생했습니다.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteAccount() {
    setDeleting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/me', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setFeedback({ type: 'err', text: '탈퇴 처리에 실패했습니다.' });
        return;
      }
      onLogout();
    } catch {
      setFeedback({ type: 'err', text: '네트워크 오류가 발생했습니다.' });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-[#E2E8F0] pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A]">내 계정</h1>
          <p className="mt-1 text-sm text-[#475569]">
            <span className="font-mono font-medium text-[#0F172A]">{member.username}</span>
            <span aria-hidden="true" className="mx-2 text-[#CBD5E1]">
              ·
            </span>
            <span>{storageMode === 'supabase' ? 'Supabase DB 연동' : '미리보기 세션'}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-sm font-medium text-[#334155] transition-colors hover:bg-[#F8FAFC] hover:text-[#0F172A]"
        >
          <LogOut className="h-4 w-4" />
          <span>로그아웃</span>
        </button>
      </div>

      <dl className="mb-6 grid grid-cols-1 gap-4 rounded-xl bg-[#F8FAFC] p-4 sm:grid-cols-2">
        <div>
          <dt className="text-xs text-[#64748B]">아이디 (변경 불가)</dt>
          <dd className="mt-0.5 font-mono text-sm font-medium text-[#0F172A]">{member.username}</dd>
        </div>
        <div>
          <dt className="text-xs text-[#64748B]">주민등록번호 (보호 마스킹)</dt>
          <dd className="mt-0.5 font-mono text-sm font-medium tabular-nums text-[#0F172A]">
            {member.rrnMasked}
          </dd>
        </div>
      </dl>

      <form onSubmit={handleSave} noValidate className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="acc-email" className="block text-sm font-medium text-[#0F172A]">
              이메일
            </label>
            <input
              id="acc-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-h-[46px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-sm text-[#0F172A] focus:border-[#1D4ED8]"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="acc-phone" className="block text-sm font-medium text-[#0F172A]">
              전화번호
            </label>
            <input
              id="acc-phone"
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(formatPhoneNumber(e.target.value))}
              className="min-h-[46px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 font-mono text-sm tabular-nums text-[#0F172A] focus:border-[#1D4ED8]"
            />
          </div>
        </div>

        <div className="space-y-2">
          <label htmlFor="acc-address" className="block text-sm font-medium text-[#0F172A]">
            주소
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              inputMode="numeric"
              maxLength={5}
              value={postalCode}
              onChange={(e) => setPostalCode(sanitizeDigits(e.target.value, 5))}
              placeholder="우편번호"
              aria-label="우편번호"
              className="min-h-[46px] w-32 shrink-0 rounded-lg border border-[#CBD5E1] bg-white px-3.5 font-mono text-sm tabular-nums text-[#0F172A]"
            />
            <button
              type="button"
              onClick={handleSearchAddress}
              disabled={searching}
              className="inline-flex min-h-[46px] flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-4 text-sm font-medium text-[#0F172A] transition-colors hover:bg-[#F1F5F9] sm:flex-none"
            >
              {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              <span>주소 검색</span>
            </button>
          </div>
          <input
            id="acc-address"
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="기본 주소"
            className="min-h-[46px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-sm text-[#0F172A]"
          />
          <input
            type="text"
            value={addressDetail}
            onChange={(e) => setAddressDetail(e.target.value)}
            placeholder="상세 주소"
            aria-label="상세 주소"
            className="min-h-[46px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-sm text-[#0F172A]"
          />
        </div>

        <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm text-[#334155]">
          <input
            type="checkbox"
            checked={marketingAgreed}
            onChange={(e) => setMarketingAgreed(e.target.checked)}
            className="h-4 w-4 accent-[#1D4ED8]"
          />
          <span>마케팅 및 혜택 정보 수신 동의</span>
        </label>

        {feedback && (
          <div
            role="status"
            className={`flex items-center gap-2 rounded-lg border px-3.5 py-3 text-sm ${
              feedback.type === 'ok'
                ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]'
                : 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
            }`}
          >
            {feedback.type === 'ok' ? (
              <Check className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:opacity-70"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>{saving ? '저장 중...' : '정보 수정 저장'}</span>
        </button>
      </form>

      <div className="mt-8 border-t border-[#E2E8F0] pt-5">
        {!confirmDelete ? (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 text-xs font-medium text-[#DC2626] hover:underline"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>회원 탈퇴</span>
          </button>
        ) : (
          <div className="flex flex-col gap-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-[#991B1B]">탈퇴하면 저장된 회원 정보가 즉시 삭제됩니다.</p>
            <div className="flex gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="min-h-[40px] cursor-pointer rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-xs font-medium text-[#0F172A]"
              >
                취소
              </button>
              <button
                type="button"
                onClick={handleDeleteAccount}
                disabled={deleting}
                className="min-h-[40px] cursor-pointer rounded-lg bg-[#DC2626] px-3.5 text-xs font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-60"
              >
                {deleting ? '처리 중' : '탈퇴 확인'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
