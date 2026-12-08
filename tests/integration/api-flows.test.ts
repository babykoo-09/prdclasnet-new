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
  GET as getProjectHandler,
  PATCH as updateProjectHandler,
  DELETE as deleteProjectHandler,
} from '@/app/api/projects/[id]/route';
import { GET as listSectionsHandler } from '@/app/api/projects/[id]/sections/route';
import {
  GET as getSectionHandler,
  PATCH as updateSectionHandler,
} from '@/app/api/projects/[id]/sections/[section]/route';
import {
  GET as listVersionsHandler,
  POST as restoreVersionHandler,
} from '@/app/api/projects/[id]/sections/[section]/versions/route';
import { GET as listMessagesHandler } from '@/app/api/projects/[id]/messages/route';
import { POST as orchestrateHandler } from '@/app/api/orchestrate/route';
import {
  GET as listCritiquesHandler,
  POST as runCritiqueHandler,
} from '@/app/api/prd/[id]/critique/route';
import { POST as applyFixHandler } from '@/app/api/critique/[id]/apply-fix/route';
import { POST as rewriteSectionHandler } from '@/app/api/prd/[id]/rewrite-section/route';
import { POST as checkoutHandler } from '@/app/api/billing/checkout/route';
import { POST as transferConfirmHandler } from '@/app/api/billing/transfer/confirm/route';
import { POST as transferVerifyHandler } from '@/app/api/billing/transfer/verify/route';
import { POST as transferCancelHandler } from '@/app/api/billing/transfer/cancel/route';
import { GET as billingStatusHandler } from '@/app/api/billing/status/route';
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
    delete process.env.GEMINI_API_KEY;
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

  it('registers clean without demo workspace, creates project, orchestrates AI, critiques & auto-fixes, and restores versions', async () => {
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
    expect(regJson.redirectTo).toBe('/projects');
    const sessionCookie = regRes.cookies.get(SESSION_COOKIE_NAME)?.value;
    expect(sessionCookie).toBeTruthy();

    // New user starts with 0 projects (no demo workspace)
    const initialListRes = await listProjectsHandler(
      makeJsonRequest('http://localhost:3000/api/projects', 'GET', undefined, sessionCookie)
    );
    expect(initialListRes.status).toBe(200);
    expect(await initialListRes.json()).toEqual([]);

    // 2. Create first real project
    const createRes = await createProjectHandler(
      makeJsonRequest(
        'http://localhost:3000/api/projects',
        'POST',
        {
          name: 'Aplikasi Logistik Armada',
          description: 'Pelacakan pengiriman barang dan manajemen rute kurir.',
          domain: 'web_saas',
          has_ai_features: true,
        },
        sessionCookie
      )
    );
    expect(createRes.status).toBe(201);
    const createdProj = (await createRes.json()) as { id: string };
    const projectId = createdProj.id;

    // Login again and verify redirectTo goes straight to own PRD composer workspace
    const loginRes = await loginHandler(
      makeJsonRequest('http://localhost:3000/api/auth/login', 'POST', {
        email: 'andi@clasnet.id',
        password: 'password123',
      })
    );
    expect(loginRes.status).toBe(200);
    const loginJson = (await loginRes.json()) as { redirectTo: string };
    expect(loginJson.redirectTo).toBe(`/projects/${projectId}`);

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

  it('enforces plan quota limits, unlocks quota after signed billing webhook, and disables temporary account endpoints', async () => {
    // 1. Register user (starts with 0 projects, Free max = 2)
    const regRes = await registerHandler(
      makeJsonRequest('http://localhost:3000/api/auth/register', 'POST', {
        name: 'Budi',
        email: 'budi@clasnet.id',
        password: 'password123',
      })
    );
    const cookie = regRes.cookies.get(SESSION_COOKIE_NAME)!.value;

    // 2. Create 1st & 2nd project (allowed under Free max = 2)
    const p1 = await createProjectHandler(
      makeJsonRequest(
        'http://localhost:3000/api/projects',
        'POST',
        { name: 'Proyek Pertama', domain: 'web_saas', has_ai_features: false },
        cookie
      )
    );
    expect(p1.status).toBe(201);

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

    // 6. Temporary account endpoints are disabled cleanly (410 Gone)
    const tmpRes = await tempAccountHandler(
      makeJsonRequest('http://localhost:3000/api/auth/temp-account', 'POST', {})
    );
    expect(tmpRes.status).toBe(410);

    const upgRes = await upgradeAccountHandler(
      makeJsonRequest('http://localhost:3000/api/auth/upgrade-account', 'POST', {}, cookie)
    );
    expect(upgRes.status).toBe(410);
  });

  it('strictly prevents newly registered or logged-in users from seeing or mutating another user PRD projects', async () => {
    // User A registers and creates a confidential PRD
    const regA = await registerHandler(
      makeJsonRequest('http://localhost:3000/api/auth/register', 'POST', {
        name: 'Pengguna A',
        email: 'usera@perusahaan.id',
        password: 'password123',
      })
    );
    const cookieA = regA.cookies.get(SESSION_COOKIE_NAME)!.value;

    const projARes = await createProjectHandler(
      makeJsonRequest(
        'http://localhost:3000/api/projects',
        'POST',
        {
          name: 'PRD Internal Rahasia A',
          description: 'Dokumen eksklusif pengguna A',
          domain: 'fintech',
          has_ai_features: true,
        },
        cookieA
      )
    );
    expect(projARes.status).toBe(201);
    const projA = (await projARes.json()) as { id: string };

    await updateSectionHandler(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${projA.id}/sections/1`,
        'PATCH',
        { content_markdown: '<h1>Rahasia A</h1>', source: 'manual' },
        cookieA
      ),
      { params: Promise.resolve({ id: projA.id, section: '1' }) }
    );

    const critiqueARes = await runCritiqueHandler(
      makeJsonRequest(
        `http://localhost:3000/api/prd/${projA.id}/critique`,
        'POST',
        {},
        cookieA
      ),
      { params: Promise.resolve({ id: projA.id }) }
    );
    const critiqueA = (await critiqueARes.json()) as { id: string; issues: Array<{ id: string }> };

    // User B registers and logs in
    const regB = await registerHandler(
      makeJsonRequest('http://localhost:3000/api/auth/register', 'POST', {
        name: 'Pengguna B',
        email: 'userb@kompetitor.id',
        password: 'password123',
      })
    );
    expect(regB.status).toBe(201);
    const cookieB = regB.cookies.get(SESSION_COOKIE_NAME)!.value;

    // 1. User B project list is completely empty (cannot see User A's project or demo projects)
    const listBRes = await listProjectsHandler(
      makeJsonRequest('http://localhost:3000/api/projects', 'GET', undefined, cookieB)
    );
    expect(listBRes.status).toBe(200);
    expect(await listBRes.json()).toEqual([]);

    // 2. Every single direct access / mutation attempt by User B against User A's project fails with 404
    const getProjB = await getProjectHandler(
      makeJsonRequest(`http://localhost:3000/api/projects/${projA.id}`, 'GET', undefined, cookieB),
      { params: Promise.resolve({ id: projA.id }) }
    );
    expect(getProjB.status).toBe(404);

    const patchProjB = await updateProjectHandler(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${projA.id}`,
        'PATCH',
        { name: 'Dibajak B' },
        cookieB
      ),
      { params: Promise.resolve({ id: projA.id }) }
    );
    expect(patchProjB.status).toBe(404);

    const delProjB = await deleteProjectHandler(
      makeJsonRequest(`http://localhost:3000/api/projects/${projA.id}`, 'DELETE', undefined, cookieB),
      { params: Promise.resolve({ id: projA.id }) }
    );
    expect(delProjB.status).toBe(404);

    const listSecB = await listSectionsHandler(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${projA.id}/sections`,
        'GET',
        undefined,
        cookieB
      ),
      { params: Promise.resolve({ id: projA.id }) }
    );
    expect(listSecB.status).toBe(404);

    const getSecB = await getSectionHandler(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${projA.id}/sections/1`,
        'GET',
        undefined,
        cookieB
      ),
      { params: Promise.resolve({ id: projA.id, section: '1' }) }
    );
    expect(getSecB.status).toBe(404);

    const patchSecB = await updateSectionHandler(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${projA.id}/sections/1`,
        'PATCH',
        { content_markdown: '<p>Timpa A</p>' },
        cookieB
      ),
      { params: Promise.resolve({ id: projA.id, section: '1' }) }
    );
    expect(patchSecB.status).toBe(404);

    const listVerB = await listVersionsHandler(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${projA.id}/sections/1/versions`,
        'GET',
        undefined,
        cookieB
      ),
      { params: Promise.resolve({ id: projA.id, section: '1' }) }
    );
    expect(listVerB.status).toBe(404);

    const listMsgB = await listMessagesHandler(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${projA.id}/messages`,
        'GET',
        undefined,
        cookieB
      ),
      { params: Promise.resolve({ id: projA.id }) }
    );
    expect(listMsgB.status).toBe(404);

    const orchB = await orchestrateHandler(
      makeJsonRequest(
        'http://localhost:3000/api/orchestrate',
        'POST',
        { projectId: projA.id, userMessage: 'Ambil isi PRD A', action: 'GENERATE_SECTION' },
        cookieB
      )
    );
    expect(orchB.status).toBe(404);

    const listCritB = await listCritiquesHandler(
      makeJsonRequest(`http://localhost:3000/api/prd/${projA.id}/critique`, 'GET', undefined, cookieB),
      { params: Promise.resolve({ id: projA.id }) }
    );
    expect(listCritB.status).toBe(404);

    const applyFixB = await applyFixHandler(
      makeJsonRequest(
        `http://localhost:3000/api/critique/${critiqueA.id}/apply-fix`,
        'POST',
        { issueId: critiqueA.issues[0].id },
        cookieB
      ),
      { params: Promise.resolve({ id: critiqueA.id }) }
    );
    expect(applyFixB.status).toBe(404);

    // 3. Verify User A's project & section remain intact
    const verifyA = await getSectionHandler(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${projA.id}/sections/1`,
        'GET',
        undefined,
        cookieA
      ),
      { params: Promise.resolve({ id: projA.id, section: '1' }) }
    );
    expect(verifyA.status).toBe(200);
    const verifyAJson = (await verifyA.json()) as { content_markdown: string };
    expect(verifyAJson.content_markdown).toContain('Rahasia A');
  });

  it('generates complete 11-chapter PRD content without stubs, meta-leaks, or echoed navigation filler', async () => {
    const regRes = await registerHandler(
      makeJsonRequest('http://localhost:3000/api/auth/register', 'POST', {
        name: 'Siti Aminah',
        email: 'siti@desa.id',
        password: 'password123',
      })
    );
    const cookie = regRes.cookies.get(SESSION_COOKIE_NAME)!.value;

    const projRes = await createProjectHandler(
      makeJsonRequest(
        'http://localhost:3000/api/projects',
        'POST',
        {
          name: 'Aplikasi Pelayanan Desa',
          description:
            'Aplikasi mobile untuk pengajuan surat keterangan oleh warga desa secara online hingga pelacakan tanda tangan kepala desa.',
          domain: 'mobile_app',
          has_ai_features: true,
        },
        cookie
      )
    );
    expect(projRes.status).toBe(201);
    const project = (await projRes.json()) as { id: string };

    for (let sec = 1; sec <= 11; sec++) {
      const res = await orchestrateHandler(
        makeJsonRequest(
          'http://localhost:3000/api/orchestrate',
          'POST',
          {
            projectId: project.id,
            action: 'GENERATE_SECTION',
            sectionNumber: String(sec),
            userMessage:
              sec === 1
                ? 'Outline disetujui. Silakan buat bab pertama (Bab 1).'
                : `Bab ${sec - 1} sudah selesai, lanjut susun bab berikutnya.`,
          },
          cookie
        )
      );
      expect(res.status).toBe(200);
      const data = (await res.json()) as {
        payload: { section_number: string; content_markdown: string };
      };
      const md = data.payload.content_markdown;
      expect(data.payload.section_number).toBe(String(sec));
      expect(md.length).toBeGreaterThan(700);
      expect(md).not.toContain('Ringkasan Kontekstual');
      expect(md).not.toContain('Orkestrator Multi-Provider');
      expect(md).not.toContain('sudah selesai, lanjut susun bab berikutnya');
      if (sec === 4) {
        expect(md).toContain('Given');
        expect(md).toContain('When');
        expect(md).toContain('Then');
      }
      if (sec === 6) {
        expect(md).toContain('Aplikasi Pelayanan Desa');
        expect(md).toContain('F1-Score');
      }
    }
  });

  it('completes bank transfer upgrade workflow end-to-end with cross-user session isolation', async () => {
    const regA = await registerHandler(
      makeJsonRequest('http://localhost:3000/api/auth/register', 'POST', {
        name: 'Rina Transfer',
        email: 'rina@clasnet.id',
        password: 'password123',
      })
    );
    const cookieA = regA.cookies.get(SESSION_COOKIE_NAME)!.value;

    const regB = await registerHandler(
      makeJsonRequest('http://localhost:3000/api/auth/register', 'POST', {
        name: 'Bambang Lain',
        email: 'bambang@clasnet.id',
        password: 'password123',
      })
    );
    const cookieB = regB.cookies.get(SESSION_COOKIE_NAME)!.value;

    // Fill Free quota (2 projects)
    await createProjectHandler(
      makeJsonRequest(
        'http://localhost:3000/api/projects',
        'POST',
        { name: 'Proyek Satu', domain: 'web_saas', has_ai_features: false },
        cookieA
      )
    );
    await createProjectHandler(
      makeJsonRequest(
        'http://localhost:3000/api/projects',
        'POST',
        { name: 'Proyek Dua', domain: 'web_saas', has_ai_features: false },
        cookieA
      )
    );

    // Initiate Bank Transfer checkout
    const chkRes = await checkoutHandler(
      makeJsonRequest(
        'http://localhost:3000/api/billing/checkout',
        'POST',
        { planId: 'lite', paymentMethod: 'bank_transfer', bankCode: 'BCA' },
        cookieA
      )
    );
    expect(chkRes.status).toBe(201);
    const chkJson = (await chkRes.json()) as {
      activated: boolean;
      session: { id: string; status: string; bank_code: string; total_transfer_idr: number };
    };
    expect(chkJson.activated).toBe(false);
    expect(chkJson.session.status).toBe('pending');
    expect(chkJson.session.bank_code).toBe('BCA');
    expect(chkJson.session.total_transfer_idr).toBeGreaterThan(32000);

    // Quota still blocked before transfer is confirmed & verified
    const blockedRes = await createProjectHandler(
      makeJsonRequest(
        'http://localhost:3000/api/projects',
        'POST',
        { name: 'Proyek Tiga Terblokir', domain: 'web_saas', has_ai_features: false },
        cookieA
      )
    );
    expect(blockedRes.status).toBe(403);

    // Cross-user isolation: User B cannot confirm or cancel User A's transfer session
    const crossConfirm = await transferConfirmHandler(
      makeJsonRequest(
        'http://localhost:3000/api/billing/transfer/confirm',
        'POST',
        {
          sessionId: chkJson.session.id,
          senderBank: 'BCA',
          senderName: 'Bambang',
          transferReference: 'HIJACK',
          transferDate: '2026-12-07',
        },
        cookieB
      )
    );
    expect(crossConfirm.status).toBe(404);

    // User A submits transfer confirmation
    const confirmRes = await transferConfirmHandler(
      makeJsonRequest(
        'http://localhost:3000/api/billing/transfer/confirm',
        'POST',
        {
          sessionId: chkJson.session.id,
          senderBank: 'BCA',
          senderName: 'Rina Transfer',
          transferReference: 'TR-BCA-99210',
          transferDate: '2026-12-07',
        },
        cookieA
      )
    );
    expect(confirmRes.status).toBe(200);
    const confirmJson = (await confirmRes.json()) as { session: { status: string } };
    expect(confirmJson.session.status).toBe('awaiting_verification');

    // User A verifies & activates transfer payment
    const verifyRes = await transferVerifyHandler(
      makeJsonRequest(
        'http://localhost:3000/api/billing/transfer/verify',
        'POST',
        { sessionId: chkJson.session.id },
        cookieA
      )
    );
    expect(verifyRes.status).toBe(200);
    const verifyJson = (await verifyRes.json()) as {
      activated: boolean;
      plan: string;
      limit: number;
    };
    expect(verifyJson.activated).toBe(true);
    expect(verifyJson.plan).toBe('lite');
    expect(verifyJson.limit).toBe(3);

    // Cookie updated / status shows active Lite plan and session history
    const updatedCookieA = verifyRes.cookies.get(SESSION_COOKIE_NAME)?.value || cookieA;
    const statusRes = await billingStatusHandler(
      makeJsonRequest('http://localhost:3000/api/billing/status', 'GET', undefined, updatedCookieA)
    );
    expect(statusRes.status).toBe(200);
    const statusJson = (await statusRes.json()) as {
      plan: string;
      sessions: Array<{ id: string; status: string }>;
    };
    expect(statusJson.plan).toBe('lite');
    expect(statusJson.sessions.some((s) => s.id === chkJson.session.id && s.status === 'paid')).toBe(
      true
    );

    // 3rd project now allowed
    const p3Allowed = await createProjectHandler(
      makeJsonRequest(
        'http://localhost:3000/api/projects',
        'POST',
        { name: 'Proyek Tiga Berhasil', domain: 'web_saas', has_ai_features: false },
        updatedCookieA
      )
    );
    expect(p3Allowed.status).toBe(201);

    // Create & cancel another transfer session
    const chk2 = await checkoutHandler(
      makeJsonRequest(
        'http://localhost:3000/api/billing/checkout',
        'POST',
        { planId: 'corporate', paymentMethod: 'bank_transfer', bankCode: 'BRI' },
        updatedCookieA
      )
    );
    const chk2Json = (await chk2.json()) as { session: { id: string } };
    const cancelRes = await transferCancelHandler(
      makeJsonRequest(
        'http://localhost:3000/api/billing/transfer/cancel',
        'POST',
        { sessionId: chk2Json.session.id },
        updatedCookieA
      )
    );
    expect(cancelRes.status).toBe(200);
    const cancelJson = (await cancelRes.json()) as { session: { status: string } };
    expect(cancelJson.session.status).toBe('cancelled');
  });

  it('detects all missed PRD chapters in Audit, fills skipped chapters, and rewrites specific chapters with isolation', async () => {
    const regA = await registerHandler(
      makeJsonRequest('http://localhost:3000/api/auth/register', 'POST', {
        name: 'Dewi PM',
        email: 'dewi@clasnet.id',
        password: 'password123',
      })
    );
    const cookieA = regA.cookies.get(SESSION_COOKIE_NAME)!.value;

    const regB = await registerHandler(
      makeJsonRequest('http://localhost:3000/api/auth/register', 'POST', {
        name: 'Eko Lain',
        email: 'eko@clasnet.id',
        password: 'password123',
      })
    );
    const cookieB = regB.cookies.get(SESSION_COOKIE_NAME)!.value;

    const projRes = await createProjectHandler(
      makeJsonRequest(
        'http://localhost:3000/api/projects',
        'POST',
        {
          name: 'Sistem Antrean Klinik',
          description: 'Aplikasi reservasi antrean pasien dan rekam medis rawat jalan.',
          domain: 'mobile_app',
          has_ai_features: false,
        },
        cookieA
      )
    );
    const proj = (await projRes.json()) as { id: string };

    // Only fill Bab 1 (skipping Bab 2..5 and 7..11)
    await updateSectionHandler(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${proj.id}/sections/1`,
        'PATCH',
        {
          content_markdown:
            '<h1>1. Executive Summary</h1><p>Sistem antrean klinik digital untuk memangkas waktu tunggu pasien hingga 50% di seluruh poliklinik rawat jalan dan integrasi pendaftaran BPJS Kesehatan.</p>',
          source: 'manual',
        },
        cookieA
      ),
      { params: Promise.resolve({ id: proj.id, section: '1' }) }
    );

    // Run Audit -> must flag missed chapters including Bab 3, 5, 8, 9, 11 (and skip Bab 6 since has_ai_features is false)
    const auditRes = await runCritiqueHandler(
      makeJsonRequest(
        `http://localhost:3000/api/prd/${proj.id}/critique`,
        'POST',
        {},
        cookieA
      ),
      { params: Promise.resolve({ id: proj.id }) }
    );
    expect(auditRes.status).toBe(201);
    const auditJson = (await auditRes.json()) as {
      issues: Array<{ sectionNumber: string; category: string; fixed: boolean }>;
    };
    const flaggedChapters = new Set(auditJson.issues.map((i) => i.sectionNumber));
    expect(flaggedChapters.has('2')).toBe(true);
    expect(flaggedChapters.has('3')).toBe(true);
    expect(flaggedChapters.has('5')).toBe(true);
    expect(flaggedChapters.has('8')).toBe(true);
    expect(flaggedChapters.has('6')).toBe(false);

    // Cross-user isolation on rewrite-section
    const crossRewrite = await rewriteSectionHandler(
      makeJsonRequest(
        `http://localhost:3000/api/prd/${proj.id}/rewrite-section`,
        'POST',
        { mode: 'missing' },
        cookieB
      ),
      { params: Promise.resolve({ id: proj.id }) }
    );
    expect(crossRewrite.status).toBe(404);

    // Fill all missing chapters via rewrite-section (mode: 'missing')
    const fillMissingRes = await rewriteSectionHandler(
      makeJsonRequest(
        `http://localhost:3000/api/prd/${proj.id}/rewrite-section`,
        'POST',
        { mode: 'missing' },
        cookieA
      ),
      { params: Promise.resolve({ id: proj.id }) }
    );
    expect(fillMissingRes.status).toBe(200);
    const fillJson = (await fillMissingRes.json()) as {
      rewrittenCount: number;
      updatedSections: Array<{ sectionNumber: string; content_markdown: string }>;
    };
    // 10 expected chapters minus Bab 1 = 9 missing chapters filled
    expect(fillJson.rewrittenCount).toBe(9);
    expect(fillJson.updatedSections.some((s) => s.sectionNumber === '6')).toBe(false);

    // Rewrite a specific chapter (Bab 4) with custom direction
    const rewriteBab4 = await rewriteSectionHandler(
      makeJsonRequest(
        `http://localhost:3000/api/prd/${proj.id}/rewrite-section`,
        'POST',
        {
          sectionNumbers: ['4'],
          mode: 'rewrite',
          instruction: 'Fokus pada skenario antrean prioritas lansia dan cetak nomor antrean QR.',
        },
        cookieA
      ),
      { params: Promise.resolve({ id: proj.id }) }
    );
    expect(rewriteBab4.status).toBe(200);
    const bab4Json = (await rewriteBab4.json()) as {
      rewrittenCount: number;
      updatedSections: Array<{ sectionNumber: string; content_markdown: string }>;
    };
    expect(bab4Json.rewrittenCount).toBe(1);
    expect(bab4Json.updatedSections[0].content_markdown).toContain('Sistem Antrean Klinik');

    // Verify all 10 expected sections exist in project
    const secListRes = await listSectionsHandler(
      makeJsonRequest(
        `http://localhost:3000/api/projects/${proj.id}/sections`,
        'GET',
        undefined,
        cookieA
      ),
      { params: Promise.resolve({ id: proj.id }) }
    );
    const secList = (await secListRes.json()) as Array<{ section_number: string }>;
    expect(secList).toHaveLength(10);
  });
});
