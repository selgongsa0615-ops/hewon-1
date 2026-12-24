import { useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Search, Check, AlertCircle, Loader2 } from 'lucide-react';
import type { AuthResponse, RrnMode } from '../types.ts';
import {
  evaluatePassword,
  formatPhoneNumber,
  sanitizeDigits,
  validateAddress,
  validateEmail,
  validatePhone,
  validateRrn,
  validateUsername,
} from '../shared/validation.ts';
import { openAddressSearch } from '../utils/postcode.ts';
import { readApiJson } from '../utils/api.ts';
import { TermsModal, type TermsKind } from './TermsModal.tsx';

interface SignupFormProps {
  onSuccess: (auth: AuthResponse) => void;
  onGoLogin: () => void;
}

export function SignupForm({ onSuccess, onGoLogin }: SignupFormProps) {
  const [username, setUsername] = useState('');
  const [idCheckState, setIdCheckState] = useState<{
    checkedValue: string;
    available: boolean;
    message: string;
  } | null>(null);
  const [checkingId, setCheckingId] = useState(false);

  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showPasswordConfirm, setShowPasswordConfirm] = useState(false);

  const [rrnMode, setRrnMode] = useState<RrnMode>('full');
  const [rrnFront, setRrnFront] = useState('');
  const [rrnBack, setRrnBack] = useState('');
  const [showRrnBack, setShowRrnBack] = useState(false);
  const rrnBackRef = useRef<HTMLInputElement>(null);

  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');

  const [postalCode, setPostalCode] = useState('');
  const [address, setAddress] = useState('');
  const [addressDetail, setAddressDetail] = useState('');
  const [manualAddress, setManualAddress] = useState(false);
  const [searchingAddress, setSearchingAddress] = useState(false);
  const [addressNotice, setAddressNotice] = useState<string | null>(null);

  const [agreeTerms, setAgreeTerms] = useState(false);
  const [agreePrivacy, setAgreePrivacy] = useState(false);
  const [marketingAgreed, setMarketingAgreed] = useState(false);
  const [modalKind, setModalKind] = useState<TermsKind | null>(null);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const passwordStrength = evaluatePassword(password);
  const allAgreed = agreeTerms && agreePrivacy && marketingAgreed;
  const normalizedUsername = username.trim().toLowerCase();
  const isIdCheckedAndAvailable =
    idCheckState !== null &&
    idCheckState.available &&
    idCheckState.checkedValue === normalizedUsername;

  function clearFieldError(name: string) {
    setFieldErrors((prev) => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
  }

  async function handleCheckId() {
    setSubmitError(null);
    const err = validateUsername(username);
    if (err) {
      setFieldErrors((prev) => ({ ...prev, username: err }));
      setIdCheckState(null);
      return;
    }

    setCheckingId(true);
    try {
      const res = await fetch(`/api/check-id?username=${encodeURIComponent(normalizedUsername)}`);
      const { data, error: parseErr } = await readApiJson<{
        available?: boolean;
        message?: string;
        error?: string;
      }>(res);
      if (parseErr || !data) {
        setFieldErrors((prev) => ({
          ...prev,
          username: parseErr || '서버 응답을 확인하지 못했습니다.',
        }));
        setIdCheckState(null);
        return;
      }
      if (!res.ok) {
        setFieldErrors((prev) => ({ ...prev, username: data.error || '중복 확인에 실패했습니다.' }));
        setIdCheckState(null);
        return;
      }
      clearFieldError('username');
      setIdCheckState({
        checkedValue: normalizedUsername,
        available: Boolean(data.available),
        message: data.message || (data.available ? '사용 가능한 아이디입니다.' : '이미 사용 중인 아이디입니다.'),
      });
    } catch {
      setFieldErrors((prev) => ({ ...prev, username: '서버에 연결하지 못했습니다.' }));
    } finally {
      setCheckingId(false);
    }
  }

  async function handleSearchAddress() {
    setAddressNotice(null);
    setSearchingAddress(true);
    try {
      const result = await openAddressSearch();
      if (result) {
        setPostalCode(result.zonecode);
        const extra = result.buildingName ? ` (${result.buildingName})` : '';
        setAddress(`${result.roadAddress || result.jibunAddress}${extra}`);
        clearFieldError('address');
      }
    } catch {
      setManualAddress(true);
      setAddressNotice('외부 주소 검색 창을 열 수 없어 직접 입력 모드로 전환했습니다.');
    } finally {
      setSearchingAddress(false);
    }
  }

  function handleToggleAllTerms(checked: boolean) {
    setAgreeTerms(checked);
    setAgreePrivacy(checked);
    setMarketingAgreed(checked);
    if (checked) clearFieldError('terms');
  }

  function handleRrnModeChange(nextMode: RrnMode) {
    setRrnMode(nextMode);
    setRrnBack((prev) => (nextMode === 'partial' ? prev.slice(0, 1) : prev));
    clearFieldError('rrn');
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitError(null);

    const errors: Record<string, string> = {};
    const usernameErr = validateUsername(username);
    if (usernameErr) errors.username = usernameErr;

    if (!passwordStrength.valid) {
      errors.password = passwordStrength.hint;
    }
    if (password !== passwordConfirm) {
      errors.passwordConfirm = '비밀번호 확인이 일치하지 않습니다.';
    }

    const rrnRes = validateRrn(rrnFront, rrnBack, rrnMode);
    if (!rrnRes.valid && rrnRes.error) {
      errors.rrn = rrnRes.error;
    }

    const emailErr = validateEmail(email);
    if (emailErr) errors.email = emailErr;

    const phoneErr = validatePhone(phone);
    if (phoneErr) errors.phone = phoneErr;

    const addressErr = validateAddress(postalCode, address);
    if (addressErr) errors.address = addressErr;

    if (!agreeTerms || !agreePrivacy) {
      errors.terms = '필수 약관 2가지에 모두 동의해 주세요.';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setSubmitError('입력 내용을 다시 확인해 주세요.');
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const res = await fetch('/api/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: normalizedUsername,
          password,
          passwordConfirm,
          rrnMode,
          rrnFront,
          rrnBack,
          email: email.trim().toLowerCase(),
          phone,
          postalCode: postalCode.trim(),
          address: address.trim(),
          addressDetail: addressDetail.trim(),
          agreeTerms,
          agreePrivacy,
          marketingAgreed,
        }),
      });
      const { data, error: parseErr } = await readApiJson<
        Partial<AuthResponse> & { error?: string; field?: string }
      >(res);
      if (parseErr || !data) {
        setSubmitError(parseErr || '서버 응답을 확인하지 못했습니다.');
        return;
      }
      if (!res.ok || !data.token || !data.member || !data.storageMode) {
        if (data.field && data.error) {
          setFieldErrors({ [data.field]: data.error });
        }
        setSubmitError(data.error || '회원가입에 실패했습니다. 잠시 후 다시 시도해 주세요.');
        return;
      }

      onSuccess({
        token: data.token,
        member: data.member,
        storageMode: data.storageMode,
      });
    } catch {
      setSubmitError('네트워크 오류가 발생했습니다. 다시 시도해 주세요.');
    } finally {
      setSubmitting(false);
    }
  }

  const strengthColors = [
    'bg-[#E2E8F0]',
    'bg-[#DC2626]',
    'bg-[#D97706]',
    'bg-[#1D4ED8]',
    'bg-[#15803D]',
  ];

  return (
    <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-8">
      <div className="mb-6 border-b border-[#E2E8F0] pb-5">
        <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-[26px]">
          회원가입
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">
          필수 정보를 입력해 계정을 생성하세요. 모든 입력창은 PC와 모바일 화면에 자동으로 맞춰집니다.
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        {/* 아이디 */}
        <div className="space-y-1.5">
          <label htmlFor="signup-username" className="block text-sm font-medium text-[#0F172A]">
            아이디 <span className="text-[#DC2626]">*</span>
          </label>
          <div className="flex gap-2">
            <input
              id="signup-username"
              type="text"
              autoComplete="username"
              inputMode="text"
              autoCapitalize="none"
              spellCheck={false}
              value={username}
              onChange={(e) => {
                setUsername(e.target.value.replace(/\s/g, ''));
                clearFieldError('username');
                if (idCheckState && idCheckState.checkedValue !== e.target.value.trim().toLowerCase()) {
                  setIdCheckState(null);
                }
              }}
              placeholder="영문 소문자, 숫자, _ (4~20자)"
              className={`min-h-[46px] flex-1 min-w-0 rounded-lg border bg-white px-3.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] transition-colors ${
                fieldErrors.username
                  ? 'border-[#DC2626]'
                  : isIdCheckedAndAvailable
                    ? 'border-[#15803D]'
                    : 'border-[#CBD5E1] focus:border-[#1D4ED8]'
              }`}
            />
            <button
              type="button"
              onClick={handleCheckId}
              disabled={checkingId}
              className="min-h-[46px] cursor-pointer whitespace-nowrap shrink-0 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-3.5 text-sm font-medium text-[#0F172A] transition-colors hover:bg-[#F1F5F9] disabled:cursor-not-allowed disabled:opacity-60 sm:px-4"
            >
              {checkingId ? '확인 중' : '중복 확인'}
            </button>
          </div>
          {fieldErrors.username ? (
            <p className="flex items-center gap-1.5 text-xs text-[#DC2626]">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{fieldErrors.username}</span>
            </p>
          ) : idCheckState && idCheckState.checkedValue === normalizedUsername ? (
            <p
              className={`flex items-center gap-1.5 text-xs ${
                idCheckState.available ? 'text-[#15803D]' : 'text-[#DC2626]'
              }`}
            >
              {idCheckState.available ? (
                <Check className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>{idCheckState.message}</span>
            </p>
          ) : null}
        </div>

        {/* 비밀번호 / 확인 */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="signup-password" className="block text-sm font-medium text-[#0F172A]">
              비밀번호 <span className="text-[#DC2626]">*</span>
            </label>
            <div className="relative">
              <input
                id="signup-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearFieldError('password');
                }}
                placeholder="영문·숫자·특수문자 8자+"
                className={`min-h-[46px] w-full rounded-lg border bg-white pl-3.5 pr-11 text-sm text-[#0F172A] placeholder:text-[#94A3B8] transition-colors ${
                  fieldErrors.password
                    ? 'border-[#DC2626]'
                    : 'border-[#CBD5E1] focus:border-[#1D4ED8]'
                }`}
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
            <div className="flex items-center gap-2 pt-0.5">
              <div className="grid flex-1 grid-cols-4 gap-1">
                {[1, 2, 3, 4].map((step) => (
                  <span
                    key={step}
                    className={`h-1 rounded-full transition-colors ${
                      passwordStrength.score >= step
                        ? strengthColors[passwordStrength.score]
                        : 'bg-[#E2E8F0]'
                    }`}
                  />
                ))}
              </div>
              <span className="text-xs font-medium text-[#475569] whitespace-nowrap shrink-0">
                {passwordStrength.label}
              </span>
            </div>
            {fieldErrors.password ? (
              <p className="text-xs text-[#DC2626]">{fieldErrors.password}</p>
            ) : (
              <p className="text-xs text-[#64748B]">{passwordStrength.hint}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="signup-password-confirm"
              className="block text-sm font-medium text-[#0F172A]"
            >
              비밀번호 확인 <span className="text-[#DC2626]">*</span>
            </label>
            <div className="relative">
              <input
                id="signup-password-confirm"
                type={showPasswordConfirm ? 'text' : 'password'}
                autoComplete="new-password"
                value={passwordConfirm}
                onChange={(e) => {
                  setPasswordConfirm(e.target.value);
                  clearFieldError('passwordConfirm');
                }}
                placeholder="비밀번호 재입력"
                className={`min-h-[46px] w-full rounded-lg border bg-white pl-3.5 pr-11 text-sm text-[#0F172A] placeholder:text-[#94A3B8] transition-colors ${
                  fieldErrors.passwordConfirm
                    ? 'border-[#DC2626]'
                    : passwordConfirm && passwordConfirm === password
                      ? 'border-[#15803D]'
                      : 'border-[#CBD5E1] focus:border-[#1D4ED8]'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowPasswordConfirm((prev) => !prev)}
                aria-label={showPasswordConfirm ? '비밀번호 확인 숨기기' : '비밀번호 확인 보기'}
                className="absolute right-0 top-0 flex h-[46px] w-[44px] cursor-pointer items-center justify-center text-[#64748B] hover:text-[#0F172A]"
              >
                {showPasswordConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {fieldErrors.passwordConfirm ? (
              <p className="text-xs text-[#DC2626]">{fieldErrors.passwordConfirm}</p>
            ) : passwordConfirm && passwordConfirm === password ? (
              <p className="flex items-center gap-1 text-xs text-[#15803D]">
                <Check className="h-3.5 w-3.5 shrink-0" />
                <span>비밀번호가 일치합니다.</span>
              </p>
            ) : null}
          </div>
        </div>

        {/* 주민등록번호 */}
        <div className="space-y-2 border-t border-[#E2E8F0] pt-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <label htmlFor="signup-rrn-front" className="text-sm font-medium text-[#0F172A]">
              주민등록번호 <span className="text-[#DC2626]">*</span>
            </label>
            <div className="inline-flex rounded-lg bg-[#F1F5F9] p-1 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => handleRrnModeChange('full')}
                className={`min-h-[34px] cursor-pointer whitespace-nowrap shrink-0 rounded-md px-3 text-xs font-medium transition-colors ${
                  rrnMode === 'full'
                    ? 'bg-white text-[#0F172A] shadow-sm'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                전체 13자리
              </button>
              <button
                type="button"
                onClick={() => handleRrnModeChange('partial')}
                className={`min-h-[34px] cursor-pointer whitespace-nowrap shrink-0 rounded-md px-3 text-xs font-medium transition-colors ${
                  rrnMode === 'partial'
                    ? 'bg-white text-[#0F172A] shadow-sm'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                앞 6자리 + 뒤 1자리
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              id="signup-rrn-front"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              value={rrnFront}
              onChange={(e) => {
                const digits = sanitizeDigits(e.target.value, 6);
                setRrnFront(digits);
                clearFieldError('rrn');
                if (digits.length === 6) {
                  rrnBackRef.current?.focus();
                }
              }}
              placeholder="YYMMDD"
              aria-label="주민등록번호 앞 6자리"
              className={`min-h-[46px] flex-1 min-w-0 rounded-lg border bg-white px-3.5 font-mono text-sm tabular-nums tracking-wider text-[#0F172A] placeholder:font-sans placeholder:tracking-normal placeholder:text-[#94A3B8] ${
                fieldErrors.rrn ? 'border-[#DC2626]' : 'border-[#CBD5E1] focus:border-[#1D4ED8]'
              }`}
            />
            <span aria-hidden="true" className="text-base font-medium text-[#64748B]">
              -
            </span>
            {rrnMode === 'full' ? (
              <div className="relative flex-1 min-w-0">
                <input
                  ref={rrnBackRef}
                  id="signup-rrn-back"
                  type={showRrnBack ? 'text' : 'password'}
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={7}
                  value={rrnBack}
                  onChange={(e) => {
                    setRrnBack(sanitizeDigits(e.target.value, 7));
                    clearFieldError('rrn');
                  }}
                  placeholder="뒷 7자리"
                  aria-label="주민등록번호 뒤 7자리"
                  className={`min-h-[46px] w-full rounded-lg border bg-white pl-3.5 pr-11 font-mono text-sm tabular-nums tracking-wider text-[#0F172A] placeholder:font-sans placeholder:tracking-normal placeholder:text-[#94A3B8] ${
                    fieldErrors.rrn ? 'border-[#DC2626]' : 'border-[#CBD5E1] focus:border-[#1D4ED8]'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowRrnBack((prev) => !prev)}
                  aria-label={showRrnBack ? '주민등록번호 뒷자리 가리기' : '주민등록번호 뒷자리 보기'}
                  className="absolute right-0 top-0 flex h-[46px] w-[44px] cursor-pointer items-center justify-center text-[#64748B] hover:text-[#0F172A]"
                >
                  {showRrnBack ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            ) : (
              <div className="flex flex-1 min-w-0 items-center gap-2">
                <input
                  ref={rrnBackRef}
                  id="signup-rrn-back"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={1}
                  value={rrnBack}
                  onChange={(e) => {
                    setRrnBack(sanitizeDigits(e.target.value, 1));
                    clearFieldError('rrn');
                  }}
                  placeholder="1"
                  aria-label="성별 식별 번호 1자리"
                  className={`min-h-[46px] w-14 shrink-0 rounded-lg border bg-white text-center font-mono text-sm tabular-nums text-[#0F172A] placeholder:text-[#94A3B8] ${
                    fieldErrors.rrn ? 'border-[#DC2626]' : 'border-[#CBD5E1] focus:border-[#1D4ED8]'
                  }`}
                />
                <span
                  aria-hidden="true"
                  className="truncate font-mono text-sm tracking-[0.22em] text-[#94A3B8]"
                >
                  ••••••
                </span>
              </div>
            )}
          </div>
          {fieldErrors.rrn ? (
            <p className="flex items-center gap-1.5 text-xs text-[#DC2626]">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{fieldErrors.rrn}</span>
            </p>
          ) : (
            <p className="text-xs leading-relaxed text-[#64748B]">
              {rrnMode === 'full'
                ? '전체 번호는 서버에서 암호화(AES-256-GCM)되어 저장되며 화면에는 마스킹(예: 900101-1******)으로만 표시됩니다.'
                : '개인정보보호법 기준에 맞춘 최소 수집 방식으로, 생년월일과 성별 코드만 저장합니다.'}
            </p>
          )}
        </div>

        {/* 이메일 / 전화번호 */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="signup-email" className="block text-sm font-medium text-[#0F172A]">
              이메일 <span className="text-[#DC2626]">*</span>
            </label>
            <input
              id="signup-email"
              type="email"
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                clearFieldError('email');
              }}
              placeholder="name@example.com"
              className={`min-h-[46px] w-full rounded-lg border bg-white px-3.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] transition-colors ${
                fieldErrors.email ? 'border-[#DC2626]' : 'border-[#CBD5E1] focus:border-[#1D4ED8]'
              }`}
            />
            {fieldErrors.email && <p className="text-xs text-[#DC2626]">{fieldErrors.email}</p>}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="signup-phone" className="block text-sm font-medium text-[#0F172A]">
              전화번호 <span className="text-[#DC2626]">*</span>
            </label>
            <input
              id="signup-phone"
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => {
                setPhone(formatPhoneNumber(e.target.value));
                clearFieldError('phone');
              }}
              placeholder="010-1234-5678"
              className={`min-h-[46px] w-full rounded-lg border bg-white px-3.5 font-mono text-sm tabular-nums text-[#0F172A] placeholder:font-sans placeholder:text-[#94A3B8] transition-colors ${
                fieldErrors.phone ? 'border-[#DC2626]' : 'border-[#CBD5E1] focus:border-[#1D4ED8]'
              }`}
            />
            {fieldErrors.phone && <p className="text-xs text-[#DC2626]">{fieldErrors.phone}</p>}
          </div>
        </div>

        {/* 주소 */}
        <div className="space-y-2 border-t border-[#E2E8F0] pt-5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="signup-address" className="text-sm font-medium text-[#0F172A]">
              주소 <span className="text-[#DC2626]">*</span>
            </label>
            <button
              type="button"
              onClick={() => {
                setManualAddress((prev) => !prev);
                setAddressNotice(null);
              }}
              className="cursor-pointer whitespace-nowrap shrink-0 text-xs font-medium text-[#1D4ED8] hover:underline"
            >
              {manualAddress ? '주소 검색 사용' : '직접 입력하기'}
            </button>
          </div>

          <div className="flex gap-2">
            <input
              id="signup-postal"
              type="text"
              inputMode="numeric"
              maxLength={5}
              readOnly={!manualAddress}
              value={postalCode}
              onChange={(e) => {
                setPostalCode(sanitizeDigits(e.target.value, 5));
                clearFieldError('address');
              }}
              placeholder="우편번호"
              aria-label="우편번호"
              className={`min-h-[46px] w-32 shrink-0 rounded-lg border px-3.5 font-mono text-sm tabular-nums text-[#0F172A] placeholder:font-sans placeholder:text-[#94A3B8] ${
                manualAddress ? 'bg-white' : 'bg-[#F8FAFC]'
              } ${fieldErrors.address ? 'border-[#DC2626]' : 'border-[#CBD5E1] focus:border-[#1D4ED8]'}`}
            />
            <button
              type="button"
              onClick={handleSearchAddress}
              disabled={searchingAddress}
              className="inline-flex min-h-[46px] flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] px-4 text-sm font-medium text-[#0F172A] transition-colors hover:bg-[#F1F5F9] disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none"
            >
              {searchingAddress ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
              <span>우편번호 검색</span>
            </button>
          </div>

          <input
            id="signup-address"
            type="text"
            autoComplete="street-address"
            readOnly={!manualAddress}
            value={address}
            onChange={(e) => {
              setAddress(e.target.value);
              clearFieldError('address');
            }}
            onClick={() => {
              if (!manualAddress && !address) {
                void handleSearchAddress();
              }
            }}
            placeholder={
              manualAddress
                ? '도로명 또는 지번 주소 직접 입력'
                : '우편번호 검색 버튼을 누르거나 직접 입력하세요'
            }
            className={`min-h-[46px] w-full rounded-lg border px-3.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] ${
              manualAddress ? 'bg-white' : 'bg-[#F8FAFC] cursor-pointer'
            } ${fieldErrors.address ? 'border-[#DC2626]' : 'border-[#CBD5E1] focus:border-[#1D4ED8]'}`}
          />

          <input
            id="signup-address-detail"
            type="text"
            autoComplete="address-line2"
            value={addressDetail}
            onChange={(e) => setAddressDetail(e.target.value)}
            placeholder="상세 주소 (동, 호수 등)"
            aria-label="상세 주소"
            className="min-h-[46px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#1D4ED8]"
          />

          {addressNotice && <p className="text-xs text-[#475569]">{addressNotice}</p>}
          {fieldErrors.address && <p className="text-xs text-[#DC2626]">{fieldErrors.address}</p>}
        </div>

        {/* 약관 동의 */}
        <div className="space-y-3 border-t border-[#E2E8F0] pt-5">
          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg bg-[#F8FAFC] px-3.5 py-2.5 text-sm font-semibold text-[#0F172A]">
            <input
              type="checkbox"
              checked={allAgreed}
              onChange={(e) => handleToggleAllTerms(e.target.checked)}
              className="h-4.5 w-4.5 accent-[#1D4ED8]"
            />
            <span>약관 전체 동의</span>
          </label>

          <div className="space-y-1.5 pl-1">
            <div className="flex min-h-[38px] items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[#334155]">
                <input
                  type="checkbox"
                  checked={agreeTerms}
                  onChange={(e) => {
                    setAgreeTerms(e.target.checked);
                    if (e.target.checked && agreePrivacy) clearFieldError('terms');
                  }}
                  className="h-4 w-4 accent-[#1D4ED8]"
                />
                <span>[필수] 서비스 이용약관 동의</span>
              </label>
              <button
                type="button"
                onClick={() => setModalKind('service')}
                className="cursor-pointer whitespace-nowrap shrink-0 text-xs text-[#64748B] underline underline-offset-2 hover:text-[#0F172A]"
              >
                보기
              </button>
            </div>

            <div className="flex min-h-[38px] items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[#334155]">
                <input
                  type="checkbox"
                  checked={agreePrivacy}
                  onChange={(e) => {
                    setAgreePrivacy(e.target.checked);
                    if (agreeTerms && e.target.checked) clearFieldError('terms');
                  }}
                  className="h-4 w-4 accent-[#1D4ED8]"
                />
                <span>[필수] 개인정보 수집 및 이용 동의</span>
              </label>
              <button
                type="button"
                onClick={() => setModalKind('privacy')}
                className="cursor-pointer whitespace-nowrap shrink-0 text-xs text-[#64748B] underline underline-offset-2 hover:text-[#0F172A]"
              >
                보기
              </button>
            </div>

            <div className="flex min-h-[38px] items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[#334155]">
                <input
                  type="checkbox"
                  checked={marketingAgreed}
                  onChange={(e) => setMarketingAgreed(e.target.checked)}
                  className="h-4 w-4 accent-[#1D4ED8]"
                />
                <span>[선택] 마케팅 및 혜택 정보 수신 동의</span>
              </label>
              <button
                type="button"
                onClick={() => setModalKind('marketing')}
                className="cursor-pointer whitespace-nowrap shrink-0 text-xs text-[#64748B] underline underline-offset-2 hover:text-[#0F172A]"
              >
                보기
              </button>
            </div>
          </div>

          {fieldErrors.terms && <p className="text-xs text-[#DC2626]">{fieldErrors.terms}</p>}
        </div>

        {submitError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-3 text-sm text-[#B91C1C]"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{submitError}</span>
          </div>
        )}

        <div className="space-y-3 pt-1">
          <button
            type="submit"
            disabled={submitting}
            className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-70"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{submitting ? '가입 처리 중...' : '회원가입 완료'}</span>
          </button>

          <p className="text-center text-sm text-[#475569]">
            이미 계정이 있으신가요?{' '}
            <button
              type="button"
              onClick={onGoLogin}
              className="cursor-pointer font-semibold text-[#1D4ED8] hover:underline"
            >
              로그인하기
            </button>
          </p>
        </div>
      </form>

      <TermsModal kind={modalKind} onClose={() => setModalKind(null)} />
    </div>
  );
}
