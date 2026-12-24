import type { RrnMode } from '../types.ts';

export const USERNAME_REGEX = /^[a-z0-9_]{4,20}$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const KOREAN_PHONE_REGEX = /^01[016789]-\d{3,4}-\d{4}$/;

export function formatPhoneNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 7) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  if (digits.length <= 10) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7, 11)}`;
}

export function sanitizeDigits(raw: string, maxLength: number): string {
  return raw.replace(/\D/g, '').slice(0, maxLength);
}

export interface PasswordStrength {
  score: number;
  label: '입력 전' | '약함' | '보통' | '안전';
  valid: boolean;
  hint: string;
}

export function evaluatePassword(password: string): PasswordStrength {
  if (!password) {
    return {
      score: 0,
      label: '입력 전',
      valid: false,
      hint: '영문, 숫자, 특수문자를 조합해 8자 이상 입력하세요.',
    };
  }

  let score = 0;
  const hasLength = password.length >= 8;
  const hasStrongLength = password.length >= 12;
  const hasLetter = /[A-Za-z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSpecial = /[^A-Za-z0-9\s]/.test(password);

  if (hasLength) score += 1;
  if (hasLetter) score += 1;
  if (hasNumber) score += 1;
  if (hasSpecial) score += 1;
  if (hasStrongLength && score === 4) score = 5;

  const valid = hasLength && hasLetter && hasNumber && hasSpecial && !/\s/.test(password);

  if (!valid) {
    if (/\s/.test(password)) {
      return { score: 1, label: '약함', valid: false, hint: '비밀번호에는 공백을 포함할 수 없습니다.' };
    }
    if (!hasLength) {
      return { score: 1, label: '약함', valid: false, hint: '최소 8자 이상 입력해 주세요.' };
    }
    return {
      score: Math.min(score, 2),
      label: '약함',
      valid: false,
      hint: '영문, 숫자, 특수문자를 모두 포함해 주세요.',
    };
  }

  if (score >= 5) {
    return { score: 4, label: '안전', valid: true, hint: '매우 안전한 비밀번호입니다.' };
  }
  return { score: 3, label: '보통', valid: true, hint: '사용 가능한 비밀번호입니다.' };
}

function isValidBirthDate(front: string, genderDigit: string): boolean {
  const yy = Number(front.slice(0, 2));
  const mm = Number(front.slice(2, 4));
  const dd = Number(front.slice(4, 6));

  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return false;

  let century = 1900;
  if (['3', '4', '7', '8'].includes(genderDigit)) century = 2000;
  else if (['9', '0'].includes(genderDigit)) century = 1800;

  const fullYear = century + yy;
  const date = new Date(Date.UTC(fullYear, mm - 1, dd));
  if (
    date.getUTCFullYear() !== fullYear ||
    date.getUTCMonth() !== mm - 1 ||
    date.getUTCDate() !== dd
  ) {
    return false;
  }

  const now = new Date();
  if (date.getTime() > now.getTime()) return false;
  return true;
}

export interface RrnValidationResult {
  valid: boolean;
  error?: string;
  masked?: string;
  normalized?: string;
}

export function validateRrn(
  frontRaw: string,
  backRaw: string,
  mode: RrnMode,
): RrnValidationResult {
  const front = frontRaw.replace(/\D/g, '');
  const back = backRaw.replace(/\D/g, '');

  if (front.length !== 6) {
    return { valid: false, error: '주민등록번호 앞 6자리(생년월일)를 입력해 주세요.' };
  }

  const expectedBackLen = mode === 'full' ? 7 : 1;
  if (back.length !== expectedBackLen) {
    return {
      valid: false,
      error:
        mode === 'full'
          ? '주민등록번호 뒤 7자리를 모두 입력해 주세요.'
          : '성별 식별 번호(뒤 1자리)를 입력해 주세요.',
    };
  }

  const genderDigit = back[0];
  if (!['1', '2', '3', '4', '5', '6', '7', '8'].includes(genderDigit)) {
    return { valid: false, error: '뒷자리 첫 번호는 1~8 사이여야 합니다.' };
  }

  if (!isValidBirthDate(front, genderDigit)) {
    return { valid: false, error: '유효하지 않은 생년월일 형식입니다.' };
  }

  const masked = `${front}-${genderDigit}******`;
  const normalized = mode === 'full' ? `${front}-${back}` : `${front}-${genderDigit}`;

  return { valid: true, masked, normalized };
}

export function validateUsername(raw: string): string | null {
  const username = raw.trim().toLowerCase();
  if (!username) return '아이디를 입력해 주세요.';
  if (!USERNAME_REGEX.test(username)) {
    return '영문 소문자, 숫자, 밑줄(_)을 사용해 4~20자로 입력해 주세요.';
  }
  return null;
}

export function validateEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  if (!email) return '이메일을 입력해 주세요.';
  if (email.length > 160 || !EMAIL_REGEX.test(email)) {
    return '올바른 이메일 형식을 입력해 주세요.';
  }
  return null;
}

export function validatePhone(raw: string): string | null {
  const phone = formatPhoneNumber(raw);
  if (!phone) return '전화번호를 입력해 주세요.';
  if (!KOREAN_PHONE_REGEX.test(phone)) {
    return '휴대폰 번호(010-0000-0000) 형식으로 입력해 주세요.';
  }
  return null;
}

export function validateAddress(postalCode: string, address: string): string | null {
  const trimmedAddress = address.trim();
  if (!trimmedAddress) return '기본 주소를 검색하거나 직접 입력해 주세요.';
  if (trimmedAddress.length < 4 || trimmedAddress.length > 200) {
    return '기본 주소를 정확히 입력해 주세요.';
  }
  const trimmedPostal = postalCode.trim();
  if (trimmedPostal && !/^\d{5}$/.test(trimmedPostal)) {
    return '우편번호는 5자리 숫자로 입력해 주세요.';
  }
  return null;
}
