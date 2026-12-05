import crypto from 'crypto';
import type { NextRequest, NextResponse } from 'next/server';
import {
  mutateLocalDb,
  readLocalDb,
  type StoredLocalUser,
} from '@/lib/persistence/local-db';
import { normalizePlanTier, type PlanTier } from '@/lib/billing/plans';

export const SESSION_COOKIE_NAME = 'clasnet_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 hari
const PASSWORD_RESET_TTL_MS = 1000 * 60 * 15; // 15 menit

export type LocalUserRecord = StoredLocalUser;

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  isTemporary: boolean;
  plan: PlanTier;
}

interface SessionPayload extends SessionUser {
  exp: number;
}

function getSessionSecret(): string {
  if (process.env.AUTH_SESSION_SECRET && process.env.AUTH_SESSION_SECRET.length >= 16) {
    return process.env.AUTH_SESSION_SECRET;
  }
  const db = readLocalDb();
  return db.sessionSecret;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;

  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function toSessionUser(record: StoredLocalUser): SessionUser {
  return {
    id: record.id,
    email: record.email,
    name: record.name,
    isTemporary: Boolean(record.isTemporary),
    plan: normalizePlanTier(record.plan),
  };
}

export function signSessionToken(user: SessionUser): string {
  const payload: SessionPayload = {
    id: user.id,
    email: user.email,
    name: user.name,
    isTemporary: user.isTemporary,
    plan: normalizePlanTier(user.plan),
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('hex');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): SessionUser | null {
  if (!token) return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;

  const encoded = token.slice(0, dotIdx);
  const sigHex = token.slice(dotIdx + 1);
  if (!encoded || !sigHex) return null;

  try {
    const expectedSigHex = crypto
      .createHmac('sha256', getSessionSecret())
      .update(encoded)
      .digest('hex');

    const sigBuf = Buffer.from(sigHex, 'hex');
    const expectedBuf = Buffer.from(expectedSigHex, 'hex');
    if (sigBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!decoded || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) {
      return null;
    }
    if (!decoded.id || !decoded.email) return null;

    const dbUser = readLocalDb().users.find((u) => u.id === decoded.id);
    if (dbUser) {
      return toSessionUser(dbUser);
    }

    return {
      id: decoded.id,
      email: decoded.email,
      name: decoded.name || decoded.email.split('@')[0],
      isTemporary: Boolean(decoded.isTemporary),
      plan: normalizePlanTier(decoded.plan),
    };
  } catch {
    return null;
  }
}

export function getLocalUserById(userId: string): SessionUser | null {
  const found = readLocalDb().users.find((u) => u.id === userId);
  return found ? toSessionUser(found) : null;
}

export function registerLocalUser(input: {
  name?: string;
  email: string;
  password: string;
}): { user?: SessionUser; error?: string; status?: number } {
  const email = normalizeEmail(input.email);

  return mutateLocalDb((db) => {
    if (db.users.some((u) => u.email === email)) {
      return {
        error: 'Email sudah terdaftar. Silakan masuk atau gunakan email lain.',
        status: 409,
      };
    }

    const displayName = input.name?.trim() || email.split('@')[0];
    const now = new Date().toISOString();
    const record: StoredLocalUser = {
      id: `usr-${crypto.randomUUID()}`,
      email,
      name: displayName,
      passwordHash: hashPassword(input.password),
      isTemporary: false,
      plan: 'free',
      createdAt: now,
      updatedAt: now,
    };

    db.users.push(record);
    return { user: toSessionUser(record) };
  });
}

export function authenticateLocalUser(input: {
  email: string;
  password: string;
}): { user?: SessionUser; error?: string } {
  const email = normalizeEmail(input.email);
  const record = readLocalDb().users.find((u) => u.email === email);

  if (!record || !verifyPassword(input.password, record.passwordHash)) {
    return { error: 'Email atau kata sandi tidak valid.' };
  }

  return { user: toSessionUser(record) };
}

export function createTemporaryLocalUser(): {
  user: SessionUser;
  temporaryPassword: string;
} {
  const suffix = crypto.randomBytes(3).toString('hex');
  const email = `tamu-${suffix}@clasnet.local`;
  const temporaryPassword = `Tmp-${crypto.randomBytes(6).toString('base64url')}`;
  const now = new Date().toISOString();

  const record: StoredLocalUser = {
    id: `tmp-${crypto.randomUUID()}`,
    email,
    name: `Tamu Workspace (${suffix})`,
    passwordHash: hashPassword(temporaryPassword),
    isTemporary: true,
    plan: 'free',
    createdAt: now,
    updatedAt: now,
  };

  mutateLocalDb((db) => {
    db.users.push(record);
  });

  return {
    user: toSessionUser(record),
    temporaryPassword,
  };
}

export function upgradeTemporaryLocalUser(input: {
  userId: string;
  name?: string;
  email: string;
  password: string;
}): { user?: SessionUser; error?: string; status?: number } {
  const email = normalizeEmail(input.email);

  return mutateLocalDb((db) => {
    const target = db.users.find((u) => u.id === input.userId);
    if (!target) {
      return { error: 'Akun tidak ditemukan.', status: 404 };
    }
    if (!target.isTemporary) {
      return { error: 'Akun ini sudah berstatus permanen.', status: 400 };
    }

    const conflict = db.users.find((u) => u.email === email && u.id !== input.userId);
    if (conflict) {
      return {
        error: 'Email tersebut sudah digunakan oleh akun lain.',
        status: 409,
      };
    }

    target.email = email;
    target.name = input.name?.trim() || email.split('@')[0];
    target.passwordHash = hashPassword(input.password);
    target.isTemporary = false;
    target.updatedAt = new Date().toISOString();

    return { user: toSessionUser(target) };
  });
}

export function updateLocalUserProfile(input: {
  userId: string;
  name: string;
}): { user?: SessionUser; error?: string; status?: number } {
  return mutateLocalDb((db) => {
    const target = db.users.find((u) => u.id === input.userId);
    if (!target) {
      return { error: 'Akun tidak ditemukan.', status: 404 };
    }

    target.name = input.name.trim();
    target.updatedAt = new Date().toISOString();
    return { user: toSessionUser(target) };
  });
}

export function changeLocalUserPassword(input: {
  userId: string;
  currentPassword: string;
  newPassword: string;
}): { success?: boolean; error?: string; status?: number } {
  return mutateLocalDb((db) => {
    const target = db.users.find((u) => u.id === input.userId);
    if (!target) {
      return { error: 'Akun tidak ditemukan.', status: 404 };
    }

    if (!target.isTemporary && !verifyPassword(input.currentPassword, target.passwordHash)) {
      return { error: 'Kata sandi saat ini tidak sesuai.', status: 400 };
    }

    target.passwordHash = hashPassword(input.newPassword);
    target.updatedAt = new Date().toISOString();
    return { success: true };
  });
}

export function createLocalPasswordReset(emailInput: string): {
  resetToken: string | null;
  expiresAt: string | null;
} {
  const email = normalizeEmail(emailInput);
  return mutateLocalDb((db) => {
    const user = db.users.find((u) => u.email === email);
    if (!user) {
      return { resetToken: null, expiresAt: null };
    }

    const rawToken = crypto.randomBytes(24).toString('base64url');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS).toISOString();

    db.passwordResets = db.passwordResets.filter(
      (r) => r.userId !== user.id && new Date(r.expiresAt).getTime() > Date.now()
    );
    db.passwordResets.push({
      tokenHash,
      userId: user.id,
      email: user.email,
      expiresAt,
      usedAt: null,
    });

    return { resetToken: rawToken, expiresAt };
  });
}

export function resetLocalUserPassword(input: {
  token: string;
  newPassword: string;
}): { success?: boolean; error?: string; status?: number } {
  const tokenHash = crypto.createHash('sha256').update(input.token.trim()).digest('hex');

  return mutateLocalDb((db) => {
    const resetRecord = db.passwordResets.find(
      (r) => r.tokenHash === tokenHash && !r.usedAt
    );

    if (!resetRecord) {
      return { error: 'Token reset kata sandi tidak valid atau sudah digunakan.', status: 400 };
    }

    if (new Date(resetRecord.expiresAt).getTime() < Date.now()) {
      return { error: 'Token reset kata sandi telah kedaluwarsa.', status: 400 };
    }

    const user = db.users.find((u) => u.id === resetRecord.userId);
    if (!user) {
      return { error: 'Pengguna tidak ditemukan.', status: 404 };
    }

    user.passwordHash = hashPassword(input.newPassword);
    user.updatedAt = new Date().toISOString();
    resetRecord.usedAt = new Date().toISOString();

    return { success: true };
  });
}

export function updateLocalUserPlan(userId: string, plan: PlanTier): SessionUser | null {
  return mutateLocalDb((db) => {
    const user = db.users.find((u) => u.id === userId);
    if (!user) return null;
    user.plan = plan;
    user.updatedAt = new Date().toISOString();
    return toSessionUser(user);
  });
}

export function deleteLocalUserAccount(userId: string): boolean {
  return mutateLocalDb((db) => {
    const userExists = db.users.some((u) => u.id === userId);
    if (!userExists) return false;

    const ownedProjectIds = new Set(
      db.projects.filter((p) => p.owner_id === userId).map((p) => p.id)
    );

    db.users = db.users.filter((u) => u.id !== userId);
    db.passwordResets = db.passwordResets.filter((r) => r.userId !== userId);
    db.projects = db.projects.filter((p) => p.owner_id !== userId);
    db.checkoutSessions = db.checkoutSessions.filter((c) => c.user_id !== userId);
    db.aiGenerations = db.aiGenerations.filter((g) => !ownedProjectIds.has(g.project_id));
    db.seededUsers = db.seededUsers.filter((id) => id !== userId);

    for (const pid of ownedProjectIds) {
      delete db.sections[pid];
      delete db.sectionVersions[pid];
      delete db.messages[pid];
      delete db.critiques[pid];
    }

    return true;
  });
}

export function isHttpsRequest(request: Request | NextRequest): boolean {
  const forwardedProto = request.headers.get('x-forwarded-proto');
  if (forwardedProto) {
    return forwardedProto.split(',')[0].trim().toLowerCase() === 'https';
  }
  const forwarded = request.headers.get('forwarded');
  if (forwarded && /proto=https/i.test(forwarded)) {
    return true;
  }
  const forwardedSsl = request.headers.get('x-forwarded-ssl');
  if (forwardedSsl?.trim().toLowerCase() === 'on') {
    return true;
  }
  const origin = request.headers.get('origin');
  if (origin && origin.startsWith('https://')) {
    return true;
  }
  const referer = request.headers.get('referer');
  if (referer && referer.startsWith('https://')) {
    return true;
  }
  return request.url.startsWith('https://');
}

export function attachSessionCookie(
  response: NextResponse,
  request: Request | NextRequest,
  user: SessionUser
): void {
  const token = signSessionToken(user);
  const secure = isHttpsRequest(request);

  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    path: '/',
    maxAge: SESSION_TTL_MS / 1000,
    sameSite: secure ? 'none' : 'lax',
    secure,
    ...(secure ? { partitioned: true } : {}),
  });
}

export function clearSessionCookie(
  response: NextResponse,
  request: Request | NextRequest
): void {
  const secure = isHttpsRequest(request);

  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    path: '/',
    maxAge: 0,
    sameSite: secure ? 'none' : 'lax',
    secure,
    ...(secure ? { partitioned: true } : {}),
  });
}

function isInternalHost(host: string | null): boolean {
  if (!host) return false;
  const hostname = host.split(':')[0].toLowerCase();
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '0.0.0.0';
}

export function verifyMutationOrigin(request: Request | NextRequest): boolean {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  const xRequestedWith = request.headers.get('x-requested-with');
  const origin = request.headers.get('origin');
  const forwardedHost = request.headers.get('x-forwarded-host');
  const directHost = request.headers.get('host');
  const allowedHosts = new Set<string>();

  if (forwardedHost) {
    forwardedHost.split(',').forEach((h) => allowedHosts.add(h.trim()));
  }
  if (directHost) {
    allowedHosts.add(directHost.trim());
  }
  if (process.env.APP_URL) {
    try {
      allowedHosts.add(new URL(process.env.APP_URL).host);
    } catch {
      // ignore invalid APP_URL
    }
  }

  if (origin) {
    try {
      const originHost = new URL(origin).host;
      if (allowedHosts.has(originHost)) {
        return true;
      }
      // Behind Cloud Run / AI Studio reverse proxies, `Host` can be rewritten to localhost:3000
      // while the browser sends `Origin: https://ais-...run.app` + custom `X-Requested-With` header.
      if (
        xRequestedWith === 'XMLHttpRequest' &&
        (isInternalHost(directHost) || originHost.endsWith('.run.app'))
      ) {
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  if (xRequestedWith === 'XMLHttpRequest') {
    return true;
  }

  const referer = request.headers.get('referer');
  if (referer) {
    try {
      const refHost = new URL(referer).host;
      if (allowedHosts.has(refHost) || isInternalHost(directHost)) {
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  return false;
}
