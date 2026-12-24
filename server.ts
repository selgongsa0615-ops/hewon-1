import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response, type NextFunction } from 'express';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { MemberProfile, RrnMode, StorageMode } from './src/types.ts';
import {
  evaluatePassword,
  formatPhoneNumber,
  validateAddress,
  validateEmail,
  validatePhone,
  validateRrn,
  validateUsername,
} from './src/shared/validation.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Ephemeral fallbacks keep preview sessions secure when secrets are not yet configured.
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const RRN_KEY =
  process.env.RRN_ENCRYPTION_KEY && process.env.RRN_ENCRYPTION_KEY.trim().length > 0
    ? crypto.createHash('sha256').update(process.env.RRN_ENCRYPTION_KEY.trim()).digest()
    : crypto.randomBytes(32);

const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim();
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

let supabase: SupabaseClient | null = null;
let storageMode: StorageMode = 'preview';

if (SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY) {
  supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  storageMode = 'supabase';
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

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));

app.get('/api/config-status', (_req, res) => {
  res.json({ storageMode });
});

app.get('/api/check-id', async (req, res) => {
  const raw = typeof req.query.username === 'string' ? req.query.username : '';
  const errorMessage = validateUsername(raw);
  if (errorMessage) {
    res.status(400).json({ available: false, error: errorMessage });
    return;
  }

  const username = raw.trim().toLowerCase();
  try {
    const existing = await findByUsername(username);
    res.json({
      available: !existing,
      message: existing ? '이미 사용 중인 아이디입니다.' : '사용 가능한 아이디입니다.',
    });
  } catch (err) {
    console.error('[check-id]', err);
    res.status(500).json({ available: false, error: '중복 확인 중 오류가 발생했습니다.' });
  }
});

app.post('/api/signup', async (req, res) => {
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
  const addressDetail = typeof body.addressDetail === 'string' ? body.addressDetail.trim().slice(0, 120) : '';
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
    res.status(400).json({ error: rrnCheck.error || '주민등록번호 형식이 올바르지 않습니다.', field: 'rrn' });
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
    res.status(400).json({ error: '필수 이용약관 및 개인정보 처리방침에 동의해 주세요.', field: 'terms' });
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
          res.status(409).json({ error: '이미 등록된 회원 정보(아이디·이메일·주민번호)가 있습니다.' });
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
    res.status(500).json({ error: '회원가입 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' });
  }
});

app.post('/api/login', async (req, res) => {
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
    res.status(500).json({ error: '로그인 처리 중 오류가 발생했습니다.' });
  }
});

app.get('/api/me', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const member = await findById(req.memberId!);
    if (!member) {
      res.status(404).json({ error: '회원 정보를 찾을 수 없습니다.' });
      return;
    }
    res.json({ member: toPublicProfile(member), storageMode });
  } catch (err) {
    console.error('[me:get]', err);
    res.status(500).json({ error: '회원 정보를 불러오지 못했습니다.' });
  }
});

app.patch('/api/me', requireAuth, async (req: AuthedRequest, res) => {
  const body = (req.body || {}) as Record<string, unknown>;
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const phone = typeof body.phone === 'string' ? formatPhoneNumber(body.phone) : '';
  const postalCode = typeof body.postalCode === 'string' ? body.postalCode.trim() : '';
  const address = typeof body.address === 'string' ? body.address.trim() : '';
  const addressDetail = typeof body.addressDetail === 'string' ? body.addressDetail.trim().slice(0, 120) : '';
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
    res.status(500).json({ error: '정보 수정 중 오류가 발생했습니다.' });
  }
});

app.delete('/api/me', requireAuth, async (req: AuthedRequest, res) => {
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
    res.status(500).json({ error: '회원 탈퇴 처리 중 오류가 발생했습니다.' });
  }
});

async function startServer() {
  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT} (mode: ${storageMode})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

export default app;
