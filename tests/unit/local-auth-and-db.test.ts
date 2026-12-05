import fs from 'fs';
import os from 'os';
import path from 'path';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  authenticateLocalUser,
  createLocalPasswordReset,
  createTemporaryLocalUser,
  deleteLocalUserAccount,
  isHttpsRequest,
  registerLocalUser,
  resetLocalUserPassword,
  signSessionToken,
  upgradeTemporaryLocalUser,
  verifyMutationOrigin,
  verifySessionToken,
} from '@/lib/auth/local-auth';
import { resetLocalDbCacheForTests } from '@/lib/persistence/local-db';
import { previewStore } from '@/lib/supabase/preview-store';

describe('Persistent Local DB, Auth & Proxy Headers', () => {
  let tmpDir = '';

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clasnet-auth-test-'));
    process.env.CLASNET_LOCAL_DB_DIR = tmpDir;
    resetLocalDbCacheForTests();
  });

  afterEach(() => {
    delete process.env.CLASNET_LOCAL_DB_DIR;
    resetLocalDbCacheForTests();
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('persists registered users across cache resets and rejects duplicate emails', () => {
    const reg = registerLocalUser({
      name: 'Raka Pratama',
      email: 'Raka@Example.com',
      password: 'password123',
    });
    expect(reg.user).toBeDefined();
    expect(reg.user?.email).toBe('raka@example.com');

    const dup = registerLocalUser({
      email: 'raka@example.com',
      password: 'password123',
    });
    expect(dup.status).toBe(409);

    // Simulate server restart by clearing in-memory cache
    resetLocalDbCacheForTests();

    const login = authenticateLocalUser({
      email: 'raka@example.com',
      password: 'password123',
    });
    expect(login.user?.id).toBe(reg.user?.id);

    const token = signSessionToken(login.user!);
    expect(verifySessionToken(token)?.email).toBe('raka@example.com');
  });

  it('upgrades a temporary user to permanent while preserving all PRD projects', () => {
    const { user: tempUser } = createTemporaryLocalUser();
    expect(tempUser.isTemporary).toBe(true);

    previewStore.seedStarterProjectsForUser(tempUser.id);
    const custom = previewStore.createProject(
      {
        name: 'Proyek Tamu Penting',
        description: 'Harus tetap ada setelah upgrade akun',
        domain: 'web_saas',
        has_ai_features: true,
      },
      tempUser.id
    );

    const upgraded = upgradeTemporaryLocalUser({
      userId: tempUser.id,
      name: 'Pemilik Permanen',
      email: 'pemilik@clasnet.id',
      password: 'secret-password-99',
    });
    expect(upgraded.user?.isTemporary).toBe(false);
    expect(upgraded.user?.email).toBe('pemilik@clasnet.id');

    resetLocalDbCacheForTests();
    const ownedProjects = previewStore.listProjects(tempUser.id);
    expect(ownedProjects.some((p) => p.id === custom.id)).toBe(true);
  });

  it('supports password reset tokens and cascading account deletion', () => {
    const reg = registerLocalUser({
      name: 'Sinta',
      email: 'sinta@clasnet.id',
      password: 'old-password',
    });
    const userId = reg.user!.id;
    previewStore.seedStarterProjectsForUser(userId);

    const resetReq = createLocalPasswordReset('sinta@clasnet.id');
    expect(resetReq.resetToken).toBeTruthy();

    const applied = resetLocalUserPassword({
      token: resetReq.resetToken!,
      newPassword: 'new-password-2026',
    });
    expect(applied.success).toBe(true);

    expect(
      authenticateLocalUser({ email: 'sinta@clasnet.id', password: 'old-password' }).user
    ).toBeUndefined();
    expect(
      authenticateLocalUser({ email: 'sinta@clasnet.id', password: 'new-password-2026' }).user?.id
    ).toBe(userId);

    const deleted = deleteLocalUserAccount(userId);
    expect(deleted).toBe(true);
    expect(previewStore.listProjects(userId)).toHaveLength(0);
  });

  it('detects HTTPS and allows reverse-proxied AI Studio run.app mutations safely', () => {
    const proxiedReq = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: {
        host: 'localhost:3000',
        origin: 'https://ais-dev-example123.asia-northeast1.run.app',
        'x-forwarded-proto': 'https',
        'x-requested-with': 'XMLHttpRequest',
      },
    });

    expect(isHttpsRequest(proxiedReq)).toBe(true);
    expect(verifyMutationOrigin(proxiedReq)).toBe(true);

    const crossSiteReq = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: {
        host: 'app.clasnet.id',
        origin: 'https://evil-attacker.example.com',
      },
    });
    expect(verifyMutationOrigin(crossSiteReq)).toBe(false);
  });
});
