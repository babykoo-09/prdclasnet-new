import fs from 'fs';
import os from 'os';
import path from 'path';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SESSION_COOKIE_NAME } from '@/lib/auth/local-auth';
import { signWebhookPayload } from '@/lib/billing/checkout-service';
import { resetLocalDbCacheForTests } from '@/lib/persistence/local-db';
import { POST as registerHandler } from '@/app/api/auth/register/route';
import { POST as loginHandler } from '@/app/api/auth/login/route';
import { POST as tempAccountHandler } from '@/app/api/auth/temp-account/route';
import { POST as upgradeAccountHandler } from '@/app/api/auth/upgrade-account/route';
import { GET as listProjectsHandler, POST as createProjectHandler } from '@/app/api/projects/route';
import {
  GET as getSectionHandler,
  PATCH as updateSectionHandler,
} from '@/app/api/projects/[id]/sections/[section]/route';
import {
  GET as listVersionsHandler,
  POST as restoreVersionHandler,
} from '@/app/api/projects/[id]/sections/[section]/versions/route';
import { POST as orchestrateHandler } from '@/app/api/orchestrate/route';
import {
  GET as listCritiquesHandler,
  POST as runCritiqueHandler,
} from '@/app/api/prd/[id]/critique/route';
import { POST as applyFixHandler } from '@/app/api/critique/[id]/apply-fix/route';
import { POST as checkoutHandler } from '@/app/api/billing/checkout/route';
import { POST as webhookHandler } from '@/app/api/billing/webhook/route';

function makeJsonRequest(
  url: string,
  method: string,
  body?: unknown,
  cookieValue?: string,
  extraHeaders?: Record<string, string>
): NextRequest {
  const headers: Record<string, string> = {
    host: 'localhost:3000',
    origin: 'http://localhost:3000',
    'content-type': 'application/json',
    'x-requested-with': 'XMLHttpRequest',
    ...extraHeaders,
  };
  if (cookieValue) {
    headers.cookie = `${SESSION_COOKIE_NAME}=${cookieValue}`;
  }
  return new NextRequest(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe('Clasnet PRD End-to-End API Integration Flows (Local Persistent Mode)', () => {
  let tmpDir = '';

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clasnet-api-int-'));
    process.env.CLASNET_LOCAL_DB_DIR = tmpDir;
    process.env.PAYMENT_WEBHOOK_SECRET = 'integration_webhook_secret_key_999';
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.GOOGLE_GENERATIVE_AI_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.OPENAI_API_KEY;
    resetLocalDbCacheForTests();
  });

  afterEach(() => {
    delete process.env.CLASNET_LOCAL_DB_DIR;
    delete process.env.PAYMENT_WEBHOOK_SECRET;
    resetLocalDbCacheForTests();
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('registers, logs in, redirects to workspace /projects/[id], orchestrates AI, critiques & auto-fixes, and restores versions', async () => {
    // 1. Register user (including AI Studio HTTPS proxy headers check)
    const regRes = await registerHandler(
      makeJsonRequest(
        'http://localhost:3000/api/auth/register',
        'POST',
        {
          name: 'Andi Wijaya',
          email: 'andi@clasnet.id',
          password: 'password123',
        },
        undefined,
        {
          origin: 'https://ais-dev-demo.asia-northeast1.run.app',
          'x-forwarded-proto': 'https',
        }
      )
    );
    expect(regRes.status).toBe(201);
    const regJson = (await regRes.json()) as {
      user: { id: string; email: string };
      redirectTo: string;
    };
    expect(regJson.redirectTo).toMatch(/^\/projects\/.+/);
    const sessionCookie = regRes.cookies.get(SESSION_COOKIE_NAME)?.value;
    expect(sessionCookie).toBeTruthy();

    // 2. Login again and verify redirectTo goes straight to PRD composer workspace
    const loginRes = await loginHandler(
      makeJsonRequest('http://localhost:3000/api/auth/login', 'POST', {
        email: 'andi@clasnet.id',
        password: 'password123',
      })
    );
    expect(loginRes.status).toBe(200);
    const loginJson = (await loginRes.json()) as { redirectTo: string };
    expect(loginJson.redirectTo).toMatch(/^\/projects\/.+/);

    // Extract starter project ID
    const projectId = regJson.redirectTo.replace('/projects/', '');

    // 3. Edit Section 1 -> Version 1, then Edit again -> Version 2, then Restore Version 1
    const patch1 = await updateSectionHandler(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${projectId}/sections/1`,
        'PATCH',
        {
          content_markdown: '<h1>1. Executive Summary</h1><p>Versi pertama dokumen.</p>',
          source: 'manual',
          summary: 'Simpan v1',
        },
        sessionCookie
      ),
      { params: Promise.resolve({ id: projectId, section: '1' }) }
    );
    expect(patch1.status).toBe(200);

    const patch2 = await updateSectionHandler(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${projectId}/sections/1`,
        'PATCH',
        {
          content_markdown: '<h1>1. Executive Summary</h1><p>Versi kedua dokumen.</p>',
          source: 'manual',
          summary: 'Simpan v2',
        },
        sessionCookie
      ),
      { params: Promise.resolve({ id: projectId, section: '1' }) }
    );
    expect(patch2.status).toBe(200);

    const versionsRes = await listVersionsHandler(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${projectId}/sections/1/versions`,
        'GET',
        undefined,
        sessionCookie
      ),
      { params: Promise.resolve({ id: projectId, section: '1' }) }
    );
    expect(versionsRes.status).toBe(200);
    const versions = (await versionsRes.json()) as Array<{ id: string; content_markdown: string }>;
    const v1 = versions.find((v) => v.content_markdown.includes('Versi pertama'));
    expect(v1).toBeDefined();

    const restoreRes = await restoreVersionHandler(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${projectId}/sections/1/versions`,
        'POST',
        { versionId: v1!.id },
        sessionCookie
      ),
      { params: Promise.resolve({ id: projectId, section: '1' }) }
    );
    expect(restoreRes.status).toBe(200);

    const getSecRes = await getSectionHandler(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${projectId}/sections/1`,
        'GET',
        undefined,
        sessionCookie
      ),
      { params: Promise.resolve({ id: projectId, section: '1' }) }
    );
    const secData = (await getSecRes.json()) as { content_markdown: string };
    expect(secData.content_markdown).toContain('Versi pertama');

    // 4. Orchestrate AI with local project ID (non-UUID)
    const orchRes = await orchestrateHandler(
      makeJsonRequest(
        'http://localhost:3000/api/orchestrate',
        'POST',
        {
          projectId,
          userMessage: 'Buatkan kerangka PRD untuk aplikasi logistik.',
          action: 'GENERATE_OUTLINE',
        },
        sessionCookie
      )
    );
    expect(orchRes.status).toBe(200);
    const orchJson = (await orchRes.json()) as {
      action: string;
      payload: { outline?: unknown[] };
      meta?: { mode: string };
    };
    expect(orchJson.action).toBe('GENERATE_OUTLINE');
    expect(Array.isArray(orchJson.payload.outline)).toBe(true);
    expect(orchJson.meta?.mode).toBe('fallback');

    // 5. Run Critique & Apply Auto-Fix
    const critiqueRes = await runCritiqueHandler(
      makeJsonRequest(
        `http://localhost:3000/api/prd/${projectId}/critique`,
        'POST',
        {},
        sessionCookie
      ),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(critiqueRes.status).toBe(201);
    const critique = (await critiqueRes.json()) as {
      id: string;
      issues: Array<{ id: string; fixed: boolean }>;
    };
    expect(critique.issues.length).toBeGreaterThan(0);

    const listCritRes = await listCritiquesHandler(
      makeJsonRequest(
        `http://localhost:3000/api/prd/${projectId}/critique`,
        'GET',
        undefined,
        sessionCookie
      ),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(listCritRes.status).toBe(200);
    const listCrits = (await listCritRes.json()) as unknown[];
    expect(listCrits.length).toBeGreaterThanOrEqual(1);

    const fixRes = await applyFixHandler(
      makeJsonRequest(
        `http://localhost:3000/api/critique/${critique.id}/apply-fix`,
        'POST',
        { issueId: critique.issues[0].id },
        sessionCookie
      ),
      { params: Promise.resolve({ id: critique.id }) }
    );
    expect(fixRes.status).toBe(200);
    const fixJson = (await fixRes.json()) as {
      critique: { issues: Array<{ id: string; fixed: boolean }> };
      updatedSections: Array<{ sectionNumber: string }>;
    };
    expect(fixJson.critique.issues[0].fixed).toBe(true);
    expect(fixJson.updatedSections.length).toBe(1);
  });

  it('enforces plan quota limits and unlocks quota after signed billing webhook + supports temp account upgrade', async () => {
    // 1. Register user (starts with 1 seeded project, Free max = 2)
    const regRes = await registerHandler(
      makeJsonRequest('http://localhost:3000/api/auth/register', 'POST', {
        name: 'Budi',
        email: 'budi@clasnet.id',
        password: 'password123',
      })
    );
    const cookie = regRes.cookies.get(SESSION_COOKIE_NAME)!.value;

    // 2. Create 2nd project (allowed)
    const p2 = await createProjectHandler(
      makeJsonRequest(
        'http://localhost:3000/api/projects',
        'POST',
        { name: 'Proyek Kedua', domain: 'web_saas', has_ai_features: false },
        cookie
      )
    );
    expect(p2.status).toBe(201);

    // 3. Create 3rd project (blocked by Free quota limit = 2)
    const p3Blocked = await createProjectHandler(
      makeJsonRequest(
        'http://localhost:3000/api/projects',
        'POST',
        { name: 'Proyek Ketiga', domain: 'web_saas', has_ai_features: false },
        cookie
      )
    );
    expect(p3Blocked.status).toBe(403);
    const errJson = (await p3Blocked.json()) as { code: string };
    expect(errJson.code).toBe('QUOTA_EXCEEDED');

    // 4. Create checkout session (without immediate activation) and complete via signed webhook
    const chkRes = await checkoutHandler(
      makeJsonRequest(
        'http://localhost:3000/api/billing/checkout',
        'POST',
        { planId: 'standard', activateImmediately: false },
        cookie
      )
    );
    expect(chkRes.status).toBe(201);
    const chkJson = (await chkRes.json()) as { session: { id: string } };

    const webhookPayload = JSON.stringify({
      event: 'checkout.completed',
      sessionId: chkJson.session.id,
      planId: 'standard',
    });
    const sig = signWebhookPayload(webhookPayload);

    const webhookRes = await webhookHandler(
      new NextRequest('http://localhost:3000/api/billing/webhook', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-clasnet-signature': sig,
        },
        body: webhookPayload,
      })
    );
    expect(webhookRes.status).toBe(200);

    // 5. Creating 3rd project now succeeds under Standard quota (12)
    const p3Allowed = await createProjectHandler(
      makeJsonRequest(
        'http://localhost:3000/api/projects',
        'POST',
        { name: 'Proyek Ketiga Setelah Upgrade', domain: 'fintech', has_ai_features: true },
        cookie
      )
    );
    expect(p3Allowed.status).toBe(201);

    // 6. Temporary account creation + upgrade preserves projects
    const tmpRes = await tempAccountHandler(
      makeJsonRequest('http://localhost:3000/api/auth/temp-account', 'POST', {
        autoSignIn: true,
      })
    );
    expect(tmpRes.status).toBe(201);
    const tmpCookie = tmpRes.cookies.get(SESSION_COOKIE_NAME)!.value;

    const upgRes = await upgradeAccountHandler(
      makeJsonRequest(
        'http://localhost:3000/api/auth/upgrade-account',
        'POST',
        {
          name: 'Tamu Terdaftar',
          email: 'tamu-upgrade@clasnet.id',
          password: 'password123',
        },
        tmpCookie
      )
    );
    expect(upgRes.status).toBe(200);
    const listRes = await listProjectsHandler(
      makeJsonRequest('http://localhost:3000/api/projects', 'GET', undefined, tmpCookie)
    );
    const listJson = (await listRes.json()) as Array<{ id: string }>;
    expect(listJson.length).toBeGreaterThanOrEqual(1);
  });
});
