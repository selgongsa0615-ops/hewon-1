import crypto from 'node:crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type RrnMode = 'full' | 'partial';
export type StorageMode = 'supabase' | 'preview';

export interface MemberProfile {
  id: string;
  username: string;
  rrnMode: RrnMode;
  rrnMasked: string;
  email: string;
  phone: string;
  postalCode: string;
  address: string;
  addressDetail: string;
  marketingAgreed: boolean;
  createdAt: string;
  updatedAt: string;
}

const USERNAME_REGEX = /^[a-z0-9_]{4,20}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const KOREAN_PHONE_REGEX = /^01[016789]-\d{3,4}-\d{4}$/;

function cleanEnvValue(value: string | undefined): string {
  return (value || '').trim().replace(/^["']|["']$/g, '');
}

function formatPhoneNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 7) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  if (digits.length <= 10) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7, 11)}`;
}

function validateUsername(raw: string): string | null {
  const username = raw.trim().toLowerCase();
  if (!username) return '아이디를 입력해 주세요.';
  if (!USERNAME_REGEX.test(username)) {
    return '영문 소문자, 숫자, 밑줄(_)을 사용해 4~20자로 입력해 주세요.';
  }
  return null;
}

function evaluatePassword(password: string): { valid: boolean; hint: string } {
  if (!password) {
    return { valid: false, hint: '영문, 숫자, 특수문자를 조합해 8자 이상 입력하세요.' };
  }
  if (/\s/.test(password)) {
    return { valid: false, hint: '비밀번호에는 공백을 포함할 수 없습니다.' };
  }
  if (password.length < 8) {
    return { valid: false, hint: '최소 8자 이상 입력해 주세요.' };
  }
  const hasLetter = /[A-Za-z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSpecial = /[^A-Za-z0-9\s]/.test(password);
  if (!hasLetter || !hasNumber || !hasSpecial) {
    return { valid: false, hint: '영문, 숫자, 특수문자를 모두 포함해 주세요.' };
  }
  return { valid: true, hint: '사용 가능한 비밀번호입니다.' };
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
  return date.getTime() <= Date.now();
}

function validateRrn(frontRaw: string, backRaw: string, mode: RrnMode) {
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

  return {
    valid: true,
    masked: `${front}-${genderDigit}******`,
    normalized: mode === 'full' ? `${front}-${back}` : `${front}-${genderDigit}`,
  };
}

function validateEmail(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  if (!email) return '이메일을 입력해 주세요.';
  if (email.length > 160 || !EMAIL_REGEX.test(email)) {
    return '올바른 이메일 형식을 입력해 주세요.';
  }
  return null;
}

function validatePhone(raw: string): string | null {
  const phone = formatPhoneNumber(raw);
  if (!phone) return '전화번호를 입력해 주세요.';
  if (!KOREAN_PHONE_REGEX.test(phone)) {
    return '휴대폰 번호(010-0000-0000) 형식으로 입력해 주세요.';
  }
  return null;
}

function validateAddress(postalCode: string, address: string): string | null {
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

const rawSessionSecret = cleanEnvValue(process.env.SESSION_SECRET);
const rawRrnKey = cleanEnvValue(process.env.RRN_ENCRYPTION_KEY);

const SESSION_SECRET =
  rawSessionSecret.length >= 16 ? rawSessionSecret : crypto.randomBytes(32).toString('hex');

const RRN_KEY =
  rawRrnKey.length > 0
    ? crypto.createHash('sha256').update(rawRrnKey).digest()
    : crypto.randomBytes(32);

if (process.env.VERCEL && (rawSessionSecret.length < 16 || rawRrnKey.length === 0)) {
  console.warn(
    '[config] Vercel 환경 변수 SESSION_SECRET 또는 RRN_ENCRYPTION_KEY 가 비어 있어 임시 키를 사용합니다.',
  );
}

const SUPABASE_URL = cleanEnvValue(process.env.SUPABASE_URL).replace(/\/+$/, '');
const SUPABASE_SERVICE_ROLE_KEY = cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY);

function detectJwtRole(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      role?: unknown;
    };
    return typeof payload.role === 'string' ? payload.role : null;
  } catch {
    return null;
  }
}

let supabase: SupabaseClient | null = null;
let storageMode: StorageMode = 'preview';
let supabaseConfigError: string | null = null;

if (SUPABASE_URL || SUPABASE_SERVICE_ROLE_KEY) {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    supabaseConfigError =
      'SUPABASE_URL과 SUPABASE_SERVICE_ROLE_KEY 두 환경 변수를 모두 설정해야 합니다.';
  } else {
    try {
      const parsedUrl = new URL(SUPABASE_URL);
      if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        throw new Error('INVALID_PROTOCOL');
      }
      if (parsedUrl.hostname === 'supabase.com' || parsedUrl.pathname.includes('/dashboard/')) {
        supabaseConfigError =
          'SUPABASE_URL에 대시보드 주소가 입력되었습니다. Settings > API의 https://프로젝트ID.supabase.co 주소를 입력해 주세요.';
      } else if (SUPABASE_SERVICE_ROLE_KEY.startsWith('sb_publishable_')) {
        supabaseConfigError =
          'SUPABASE_SERVICE_ROLE_KEY에 Publishable(공개) 키가 입력되었습니다. Secret(service_role) 키로 교체해 주세요.';
      } else if (detectJwtRole(SUPABASE_SERVICE_ROLE_KEY) === 'anon') {
        supabaseConfigError =
          'SUPABASE_SERVICE_ROLE_KEY에 anon(공개) 키가 입력되었습니다. service_role 비밀 키로 교체해 주세요.';
      } else {
        supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
          },
        });
        storageMode = 'supabase';
      }
    } catch {
      supabaseConfigError =
        'SUPABASE_URL 형식이 올바르지 않습니다. https://프로젝트ID.supabase.co 형식으로 입력해 주세요.';
      console.error('[config] Invalid SUPABASE_URL format');
    }
  }
}

interface StoredMemberRecord {
  id: string;
  username: string;
  password_hash: string;
  rrn_mode: RrnMode;
  rrn_masked: string;
  rrn_encrypted: string | null;
  rrn_hash: string | null;
  email: string;
  phone: string;
  postal_code: string;
  address: string;
  address_detail: string;
  marketing_agreed: boolean;
  created_at: string;
  updated_at: string;
}

const previewMembers = new Map<string, StoredMemberRecord>();

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;

  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function encryptRrn(normalizedRrn: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', RRN_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(normalizedRrn, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

function hashRrnForDuplicateCheck(normalizedRrn: string): string {
  return crypto.createHmac('sha256', RRN_KEY).update(normalizedRrn).digest('hex');
}

function createSessionToken(memberId: string, username: string): string {
  const payload = {
    sub: memberId,
    username,
    exp: Date.now() + 1000 * 60 * 60 * 24,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

function verifySessionToken(token: string): { sub: string; username: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as {
      sub?: unknown;
      username?: unknown;
      exp?: unknown;
    };
    if (
      typeof parsed.sub !== 'string' ||
      typeof parsed.username !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return { sub: parsed.sub, username: parsed.username };
  } catch {
    return null;
  }
}

function toPublicProfile(record: StoredMemberRecord): MemberProfile {
  return {
    id: record.id,
    username: record.username,
    rrnMode: record.rrn_mode,
    rrnMasked: record.rrn_masked,
    email: record.email,
    phone: record.phone,
    postalCode: record.postal_code,
    address: record.address,
    addressDetail: record.address_detail,
    marketingAgreed: record.marketing_agreed,
    createdAt: record.created_at,
    updatedAt: record.updated_at,
  };
}

function mapSupabaseErrorMessage(err: unknown, fallback: string): string {
  const cause = (err as { cause?: { code?: string; message?: string; status?: number } })?.cause;
  const rawCode = typeof cause?.code === 'string' ? cause.code.trim() : '';
  const safeCode = /^[A-Za-z0-9_]{2,16}$/.test(rawCode) ? rawCode : '';
  const msg = (cause?.message || '').toLowerCase();

  if (supabaseConfigError) {
    return supabaseConfigError;
  }
  if (rawCode === '42501' || msg.includes('permission denied')) {
    return `DB 접근 권한 오류입니다(코드: ${safeCode || '42501'}). Vercel의 SUPABASE_SERVICE_ROLE_KEY에 anon/publishable 키가 아닌 service_role(secret) 키가 들어있는지 확인해 주세요.`;
  }
  if (
    rawCode === '42P01' ||
    rawCode === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist') && msg.includes('relation')
  ) {
    return `members 테이블을 찾을 수 없습니다(코드: ${safeCode || 'PGRST205'}). SQL Editor에서 schema.sql 실행 후 Supabase를 새로고침해 주세요.`;
  }
  if (rawCode === '42703' || rawCode === 'PGRST204' || msg.includes('could not find the')) {
    return `members 테이블 컬럼이 최신 스키마와 일치하지 않습니다(코드: ${safeCode || '42703'}). SQL Editor에서 schema.sql을 다시 실행해 주세요.`;
  }
  if (
    msg.includes('invalid api key') ||
    msg.includes('unregistered api key') ||
    msg.includes('jwt') ||
    rawCode === 'PGRST301' ||
    rawCode === '401' ||
    rawCode === '403' ||
    cause?.status === 401 ||
    cause?.status === 403
  ) {
    return `Supabase API 키 인증에 실패했습니다(${safeCode ? `코드: ${safeCode}` : '인증 오류'}). Vercel의 SUPABASE_SERVICE_ROLE_KEY를 다시 확인해 주세요.`;
  }
  if (
    msg.includes('fetch failed') ||
    msg.includes('enotfound') ||
    msg.includes('econnrefused') ||
    msg.includes('timed out') ||
    msg.includes('getaddrinfo')
  ) {
    return 'Supabase 서버에 접속할 수 없습니다. SUPABASE_URL(https://프로젝트ID.supabase.co) 주소를 확인해 주세요.';
  }
  return safeCode ? `${fallback} (코드: ${safeCode})` : fallback;
}

interface AuthedRequest extends Request {
  memberId?: string;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: '로그인이 필요합니다.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const claims = verifySessionToken(token);
  if (!claims) {
    res.status(401).json({ error: '세션이 만료되었습니다. 다시 로그인해 주세요.' });
    return;
  }
  req.memberId = claims.sub;
  next();
}

const PUBLIC_COLUMNS =
  'id, username, rrn_mode, rrn_masked, email, phone, postal_code, address, address_detail, marketing_agreed, created_at, updated_at';

async function existsByUsername(username: string): Promise<boolean> {
  if (supabase) {
    const { data, error } = await supabase
      .from('members')
      .select('id')
      .eq('username', username)
      .maybeSingle();
    if (error) throw new Error('DB_READ_FAILED', { cause: error });
    return Boolean(data);
  }
  for (const member of previewMembers.values()) {
    if (member.username === username) return true;
  }
  return false;
}

async function findByUsername(username: string): Promise<StoredMemberRecord | null> {
  if (supabase) {
    const { data, error } = await supabase
      .from('members')
      .select(`${PUBLIC_COLUMNS}, password_hash`)
      .eq('username', username)
      .maybeSingle();
    if (error) throw new Error('DB_READ_FAILED', { cause: error });
    return (data as StoredMemberRecord | null) ?? null;
  }
  for (const member of previewMembers.values()) {
    if (member.username === username) return member;
  }
  return null;
}

async function findById(id: string): Promise<StoredMemberRecord | null> {
  if (supabase) {
    const { data, error } = await supabase
      .from('members')
      .select(PUBLIC_COLUMNS)
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error('DB_READ_FAILED', { cause: error });
    return (data as StoredMemberRecord | null) ?? null;
  }
  return previewMembers.get(id) ?? null;
}

async function findByEmail(email: string): Promise<StoredMemberRecord | null> {
  if (supabase) {
    const { data, error } = await supabase
      .from('members')
      .select('id, email')
      .eq('email', email)
      .maybeSingle();
    if (error) throw new Error('DB_READ_FAILED', { cause: error });
    return (data as StoredMemberRecord | null) ?? null;
  }
  for (const member of previewMembers.values()) {
    if (member.email === email) return member;
  }
  return null;
}

async function findByRrnHash(rrnHash: string): Promise<StoredMemberRecord | null> {
  if (supabase) {
    const { data, error } = await supabase
      .from('members')
      .select('id')
      .eq('rrn_hash', rrnHash)
      .maybeSingle();
    if (error) throw new Error('DB_READ_FAILED', { cause: error });
    return (data as StoredMemberRecord | null) ?? null;
  }
  for (const member of previewMembers.values()) {
    if (member.rrn_hash === rrnHash) return member;
  }
  return null;
}

export const apiApp = express();
apiApp.disable('x-powered-by');
apiApp.use(express.json({ limit: '16kb' }));

apiApp.get('/api/config-status', (_req, res) => {
  res.json({ storageMode });
});

apiApp.get('/api/check-id', async (req, res) => {
  if (supabaseConfigError) {
    res.status(500).json({ available: false, error: supabaseConfigError });
    return;
  }
  const raw = typeof req.query.username === 'string' ? req.query.username : '';
  const errorMessage = validateUsername(raw);
  if (errorMessage) {
    res.status(400).json({ available: false, error: errorMessage });
    return;
  }

  const username = raw.trim().toLowerCase();
  try {
    const exists = await existsByUsername(username);
    res.json({
      available: !exists,
      message: exists ? '이미 사용 중인 아이디입니다.' : '사용 가능한 아이디입니다.',
    });
  } catch (err) {
    console.error('[check-id]', err);
    res.status(500).json({
      available: false,
      error: mapSupabaseErrorMessage(err, '중복 확인 중 오류가 발생했습니다.'),
    });
  }
});

apiApp.post('/api/signup', async (req, res) => {
  if (supabaseConfigError) {
    res.status(500).json({ error: supabaseConfigError });
    return;
  }
  const body = (req.body || {}) as Record<string, unknown>;
  const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const passwordConfirm = typeof body.passwordConfirm === 'string' ? body.passwordConfirm : '';
  const rrnMode: RrnMode = body.rrnMode === 'partial' ? 'partial' : 'full';
  const rrnFront = typeof body.rrnFront === 'string' ? body.rrnFront : '';
  const rrnBack = typeof body.rrnBack === 'string' ? body.rrnBack : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const phone = typeof body.phone === 'string' ? formatPhoneNumber(body.phone) : '';
  const postalCode = typeof body.postalCode === 'string' ? body.postalCode.trim() : '';
  const address = typeof body.address === 'string' ? body.address.trim() : '';
  const addressDetail =
    typeof body.addressDetail === 'string' ? body.addressDetail.trim().slice(0, 120) : '';
  const agreeTerms = body.agreeTerms === true;
  const agreePrivacy = body.agreePrivacy === true;
  const marketingAgreed = body.marketingAgreed === true;

  const usernameErr = validateUsername(username);
  if (usernameErr) {
    res.status(400).json({ error: usernameErr, field: 'username' });
    return;
  }

  const pwCheck = evaluatePassword(password);
  if (!pwCheck.valid) {
    res.status(400).json({ error: pwCheck.hint, field: 'password' });
    return;
  }

  if (password !== passwordConfirm) {
    res.status(400).json({ error: '비밀번호 확인이 일치하지 않습니다.', field: 'passwordConfirm' });
    return;
  }

  const rrnCheck = validateRrn(rrnFront, rrnBack, rrnMode);
  if (!rrnCheck.valid || !rrnCheck.masked || !rrnCheck.normalized) {
    res
      .status(400)
      .json({ error: rrnCheck.error || '주민등록번호 형식이 올바르지 않습니다.', field: 'rrn' });
    return;
  }

  const emailErr = validateEmail(email);
  if (emailErr) {
    res.status(400).json({ error: emailErr, field: 'email' });
    return;
  }

  const phoneErr = validatePhone(phone);
  if (phoneErr) {
    res.status(400).json({ error: phoneErr, field: 'phone' });
    return;
  }

  const addressErr = validateAddress(postalCode, address);
  if (addressErr) {
    res.status(400).json({ error: addressErr, field: 'address' });
    return;
  }

  if (!agreeTerms || !agreePrivacy) {
    res
      .status(400)
      .json({ error: '필수 이용약관 및 개인정보 처리방침에 동의해 주세요.', field: 'terms' });
    return;
  }

  try {
    const [existingUser, existingEmail] = await Promise.all([
      findByUsername(username),
      findByEmail(email),
    ]);

    if (existingUser) {
      res.status(409).json({ error: '이미 사용 중인 아이디입니다.', field: 'username' });
      return;
    }
    if (existingEmail) {
      res.status(409).json({ error: '이미 등록된 이메일 주소입니다.', field: 'email' });
      return;
    }

    const rrnHash = rrnMode === 'full' ? hashRrnForDuplicateCheck(rrnCheck.normalized) : null;
    if (rrnHash) {
      const existingRrn = await findByRrnHash(rrnHash);
      if (existingRrn) {
        res.status(409).json({ error: '이미 가입된 주민등록번호입니다.', field: 'rrn' });
        return;
      }
    }

    const now = new Date().toISOString();
    const record: StoredMemberRecord = {
      id: crypto.randomUUID(),
      username,
      password_hash: hashPassword(password),
      rrn_mode: rrnMode,
      rrn_masked: rrnCheck.masked,
      rrn_encrypted: rrnMode === 'full' ? encryptRrn(rrnCheck.normalized) : null,
      rrn_hash: rrnHash,
      email,
      phone,
      postal_code: postalCode,
      address,
      address_detail: addressDetail,
      marketing_agreed: marketingAgreed,
      created_at: now,
      updated_at: now,
    };

    let savedRecord = record;
    if (supabase) {
      const { data, error } = await supabase
        .from('members')
        .insert({
          id: record.id,
          username: record.username,
          password_hash: record.password_hash,
          rrn_mode: record.rrn_mode,
          rrn_masked: record.rrn_masked,
          rrn_encrypted: record.rrn_encrypted,
          rrn_hash: record.rrn_hash,
          email: record.email,
          phone: record.phone,
          postal_code: record.postal_code,
          address: record.address,
          address_detail: record.address_detail,
          marketing_agreed: record.marketing_agreed,
        })
        .select(PUBLIC_COLUMNS)
        .single();
      if (error) {
        if (error.code === '23505') {
          res
            .status(409)
            .json({ error: '이미 등록된 회원 정보(아이디·이메일·주민번호)가 있습니다.' });
          return;
        }
        throw new Error('DB_INSERT_FAILED', { cause: error });
      }
      savedRecord = data as StoredMemberRecord;
    } else {
      previewMembers.set(record.id, record);
    }

    const token = createSessionToken(savedRecord.id, savedRecord.username);
    res.status(201).json({
      token,
      member: toPublicProfile(savedRecord),
      storageMode,
    });
  } catch (err) {
    console.error('[signup]', err);
    res.status(500).json({
      error: mapSupabaseErrorMessage(
        err,
        '회원가입 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.',
      ),
    });
  }
});

apiApp.post('/api/login', async (req, res) => {
  if (supabaseConfigError) {
    res.status(500).json({ error: supabaseConfigError });
    return;
  }
  const body = (req.body || {}) as Record<string, unknown>;
  const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!username || !password) {
    res.status(400).json({ error: '아이디와 비밀번호를 모두 입력해 주세요.' });
    return;
  }

  try {
    const member = await findByUsername(username);
    if (!member || !verifyPassword(password, member.password_hash)) {
      res.status(401).json({ error: '아이디 또는 비밀번호가 일치하지 않습니다.' });
      return;
    }

    const token = createSessionToken(member.id, member.username);
    res.json({
      token,
      member: toPublicProfile(member),
      storageMode,
    });
  } catch (err) {
    console.error('[login]', err);
    res.status(500).json({
      error: mapSupabaseErrorMessage(err, '로그인 처리 중 오류가 발생했습니다.'),
    });
  }
});

apiApp.get('/api/me', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const member = await findById(req.memberId!);
    if (!member) {
      res.status(404).json({ error: '회원 정보를 찾을 수 없습니다.' });
      return;
    }
    res.json({ member: toPublicProfile(member), storageMode });
  } catch (err) {
    console.error('[me:get]', err);
    res.status(500).json({
      error: mapSupabaseErrorMessage(err, '회원 정보를 불러오지 못했습니다.'),
    });
  }
});

apiApp.patch('/api/me', requireAuth, async (req: AuthedRequest, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const phone = typeof body.phone === 'string' ? formatPhoneNumber(body.phone) : '';
  const postalCode = typeof body.postalCode === 'string' ? body.postalCode.trim() : '';
  const address = typeof body.address === 'string' ? body.address.trim() : '';
  const addressDetail =
    typeof body.addressDetail === 'string' ? body.addressDetail.trim().slice(0, 120) : '';
  const marketingAgreed = body.marketingAgreed === true;

  const emailErr = validateEmail(email);
  if (emailErr) {
    res.status(400).json({ error: emailErr });
    return;
  }
  const phoneErr = validatePhone(phone);
  if (phoneErr) {
    res.status(400).json({ error: phoneErr });
    return;
  }
  const addressErr = validateAddress(postalCode, address);
  if (addressErr) {
    res.status(400).json({ error: addressErr });
    return;
  }

  try {
    const existingEmail = await findByEmail(email);
    if (existingEmail && existingEmail.id !== req.memberId) {
      res.status(409).json({ error: '다른 회원이 사용 중인 이메일입니다.' });
      return;
    }

    const updatedAt = new Date().toISOString();
    if (supabase) {
      const { data, error } = await supabase
        .from('members')
        .update({
          email,
          phone,
          postal_code: postalCode,
          address,
          address_detail: addressDetail,
          marketing_agreed: marketingAgreed,
          updated_at: updatedAt,
        })
        .eq('id', req.memberId!)
        .select(PUBLIC_COLUMNS)
        .single();
      if (error) throw new Error('DB_UPDATE_FAILED', { cause: error });
      res.json({ member: toPublicProfile(data as StoredMemberRecord), storageMode });
      return;
    }

    const current = previewMembers.get(req.memberId!);
    if (!current) {
      res.status(404).json({ error: '회원 정보를 찾을 수 없습니다.' });
      return;
    }
    const updated: StoredMemberRecord = {
      ...current,
      email,
      phone,
      postal_code: postalCode,
      address,
      address_detail: addressDetail,
      marketing_agreed: marketingAgreed,
      updated_at: updatedAt,
    };
    previewMembers.set(updated.id, updated);
    res.json({ member: toPublicProfile(updated), storageMode });
  } catch (err) {
    console.error('[me:patch]', err);
    res.status(500).json({
      error: mapSupabaseErrorMessage(err, '정보 수정 중 오류가 발생했습니다.'),
    });
  }
});

apiApp.delete('/api/me', requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (supabase) {
      const { error } = await supabase.from('members').delete().eq('id', req.memberId!);
      if (error) throw new Error('DB_DELETE_FAILED', { cause: error });
    } else {
      previewMembers.delete(req.memberId!);
    }
    res.json({ deleted: true });
  } catch (err) {
    console.error('[me:delete]', err);
    res.status(500).json({
      error: mapSupabaseErrorMessage(err, '회원 탈퇴 처리 중 오류가 발생했습니다.'),
    });
  }
});

export default apiApp;
