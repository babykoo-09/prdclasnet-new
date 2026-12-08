import fs from 'fs';
import os from 'os';
import path from 'path';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  authenticateLocalUser,
  createLocalPasswordReset,
  deleteLocalUserAccount,
  getRequestOrigin,
  isHttpsRequest,
  registerLocalUser,
  resetLocalUserPassword,
  signSessionToken,
  verifyMutationOrigin,
  verifySessionToken,
} from '@/lib/auth/local-auth';
import { resetLocalDbCacheForTests } from '@/lib/persistence/local-db';
import { previewStore } from '@/lib/supabase/preview-store';

describe('Persistent Local DB, Auth & Multi-User Isolation', () => {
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

  it('starts new users with zero demo projects and strictly isolates projects across users', () => {
    const userA = registerLocalUser({
      name: 'Pemilik A',
      email: 'a@clasnet.id',
      password: 'password123',
    }).user!;

    const userB = registerLocalUser({
      name: 'Pemilik B',
      email: 'b@clasnet.id',
      password: 'password123',
    }).user!;

    // Neither user receives seeded demo projects
    expect(previewStore.listProjects(userA.id)).toHaveLength(0);
    expect(previewStore.listProjects(userB.id)).toHaveLength(0);

    const projectA = previewStore.createProject(
      {
        name: 'Proyek Rahasia A',
        description: 'Hanya milik User A',
        domain: 'web_saas',
        has_ai_features: true,
      },
      userA.id
    );
    previewStore.upsertSection(
      projectA.id,
      '1',
      { title: 'Executive Summary', content_markdown: '<h1>Rahasia A</h1>' },
      userA.id
    );

    // User B still sees 0 projects and cannot read/modify User A's project
    expect(previewStore.listProjects(userB.id)).toHaveLength(0);
    expect(previewStore.getProject(projectA.id, userB.id)).toBeNull();
    expect(previewStore.listSections(projectA.id, userB.id)).toBeNull();
    expect(previewStore.getSection(projectA.id, '1', userB.id)).toBeNull();
    expect(previewStore.listMessages(projectA.id, userB.id)).toBeNull();
    expect(previewStore.deleteProject(projectA.id, userB.id)).toBe(false);
    expect(previewStore.getProject(projectA.id, userA.id)).not.toBeNull();
  });

  it('supports password reset tokens, cascading account deletion, and invalidates deleted session tokens', () => {
    const reg = registerLocalUser({
      name: 'Sinta',
      email: 'sinta@clasnet.id',
      password: 'old-password',
    });
    const userId = reg.user!.id;
    const token = signSessionToken(reg.user!);
    expect(verifySessionToken(token)?.id).toBe(userId);

    previewStore.createProject(
      {
        name: 'Proyek Sinta',
        domain: 'web_saas',
        has_ai_features: false,
      },
      userId
    );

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
    // Token signed for a deleted user must no longer authenticate
    expect(verifySessionToken(token)).toBeNull();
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

  it('supports plain HTTP LAN IP and custom port requests for cookies, origin checks, and redirects', () => {
    const lanReq = new NextRequest('http://0.0.0.0:8080/api/auth/login', {
      method: 'POST',
      headers: {
        host: '192.168.1.50:8080',
        origin: 'http://192.168.1.50:8080',
      },
    });

    expect(isHttpsRequest(lanReq)).toBe(false);
    expect(verifyMutationOrigin(lanReq)).toBe(true);
    expect(getRequestOrigin(lanReq)).toBe('http://192.168.1.50:8080');

    const defaultPortReq = new NextRequest('http://0.0.0.0:80/api/projects', {
      method: 'POST',
      headers: {
        host: '10.0.0.25:80',
        origin: 'http://10.0.0.25',
      },
    });
    expect(verifyMutationOrigin(defaultPortReq)).toBe(true);
  });
});
