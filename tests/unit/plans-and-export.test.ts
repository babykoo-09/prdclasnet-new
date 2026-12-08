import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  PLAN_CATALOG,
  TRANSFER_BANKS,
  canCreateProjectForPlan,
  formatIdr,
  normalizePlanTier,
} from '@/lib/billing/plans';
import {
  buildPrdDocxBlob,
  buildPrdJsonDocument,
  buildPrdMarkdownDocument,
  htmlToPlainMarkdown,
  slugifyFilename,
} from '@/lib/export/prd-export';
import {
  cancelTransferSession,
  createCheckoutSessionRecord,
  signWebhookPayload,
  submitBankTransferConfirmation,
  verifyAndActivateTransferPayment,
  verifyWebhookSignature,
} from '@/lib/billing/checkout-service';
import { registerLocalUser } from '@/lib/auth/local-auth';
import { resetLocalDbCacheForTests } from '@/lib/persistence/local-db';
import type { ProjectRecord, SectionRecord } from '@/lib/api';

describe('Billing Plans & Quota Helpers', () => {
  it('normalizes valid and unknown plan tiers safely', () => {
    expect(normalizePlanTier('LITE')).toBe('lite');
    expect(normalizePlanTier('standard')).toBe('standard');
    expect(normalizePlanTier('Corporate')).toBe('corporate');
    expect(normalizePlanTier('unknown')).toBe('free');
    expect(normalizePlanTier(null)).toBe('free');
  });

  it('enforces project quotas across plans', () => {
    expect(PLAN_CATALOG.lite.maxProjects).toBe(3);
    expect(PLAN_CATALOG.standard.maxProjects).toBe(12);
    expect(PLAN_CATALOG.corporate.maxProjects).toBe(100);

    expect(
      canCreateProjectForPlan({ currentProjectCount: 1, plan: 'free' })
    ).toEqual({
      allowed: true,
      limit: 2,
      remaining: 1,
      plan: 'free',
    });

    expect(
      canCreateProjectForPlan({ currentProjectCount: 2, plan: 'free' }).allowed
    ).toBe(false);

    expect(
      canCreateProjectForPlan({ currentProjectCount: 11, plan: 'standard' }).allowed
    ).toBe(true);
    expect(
      canCreateProjectForPlan({ currentProjectCount: 12, plan: 'standard' }).allowed
    ).toBe(false);
  });
});

describe('PRD Multi-Format Export Helpers', () => {
  const sampleProject: ProjectRecord = {
    id: 'prj-export-1',
    name: 'Clasnet Smart Wallet',
    description: 'Dompet digital B2B dengan persetujuan multi-level.',
    domain: 'fintech',
    has_ai_features: false,
    status: 'draft',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-02T00:00:00.000Z',
  };

  const sampleSections: SectionRecord[] = [
    {
      section_number: '1',
      title: 'Executive Summary',
      content_markdown:
        '<h1>1. Executive Summary</h1><p>Ringkasan <strong>produk fintech</strong> untuk UMKM.</p><ul><li>Transaksi cepat</li></ul>',
      status: 'draft',
    },
    {
      section_number: '6',
      title: 'AI/ML Requirements',
      content_markdown: '<h1>6. AI/ML Requirements</h1><p>Bab ini tidak boleh ikut jika AI nonaktif.</p>',
      status: 'empty',
    },
  ];

  it('converts HTML editor output into clean Markdown and respects has_ai_features toggle', () => {
    expect(htmlToPlainMarkdown('<h2>Ringkasan</h2><p>Nilai <strong>utama</strong> &amp; target.</p>')).toBe(
      '## Ringkasan\n\nNilai **utama** & target.'
    );
    expect(slugifyFilename('Clasnet Smart Wallet!')).toBe('clasnet-smart-wallet');

    const md = buildPrdMarkdownDocument(sampleProject, sampleSections);
    expect(md).toContain('# Product Requirements Document — Clasnet Smart Wallet');
    expect(md).toContain('# 1. Executive Summary');
    expect(md).not.toContain('6. AI/ML Requirements');
  });

  it('builds structured JSON export payload and valid DOCX blob', async () => {
    const jsonDoc = buildPrdJsonDocument(
      { ...sampleProject, has_ai_features: true },
      sampleSections
    );
    expect(jsonDoc.schemaVersion).toBe('1.0');
    expect(jsonDoc.sections).toHaveLength(2);
    expect(jsonDoc.sections[0].markdown).toContain('**produk fintech**');

    const blob = await buildPrdDocxBlob(sampleProject, sampleSections);
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.size).toBeGreaterThan(500);
  });
});

describe('Billing Webhook HMAC Signatures', () => {
  let tmpDir = '';

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clasnet-billing-test-'));
    process.env.CLASNET_LOCAL_DB_DIR = tmpDir;
    process.env.PAYMENT_WEBHOOK_SECRET = 'test_webhook_secret_key_123456';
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

  it('verifies valid HMAC-SHA256 signatures and rejects tampered payloads', () => {
    const session = createCheckoutSessionRecord({
      userId: 'usr-123',
      planId: 'standard',
      origin: 'http://localhost:3000',
    });
    expect(session.status).toBe('pending');

    const rawBody = JSON.stringify({
      event: 'checkout.completed',
      sessionId: session.id,
      userId: 'usr-123',
      planId: 'standard',
    });
    const sig = signWebhookPayload(rawBody);

    expect(verifyWebhookSignature(rawBody, sig)).toBe(true);
    expect(verifyWebhookSignature(rawBody, `sha256=${sig}`)).toBe(true);
    expect(verifyWebhookSignature(`${rawBody} `, sig)).toBe(false);
    expect(verifyWebhookSignature(rawBody, '0000deadbeef')).toBe(false);
  });

  it('creates bank transfer invoice, enforces confirmation before verification, and supports cancellation', () => {
    const reg = registerLocalUser({
      name: 'Tester Transfer',
      email: 'transfer@clasnet.id',
      password: 'password123',
    });
    const user = reg.user!;

    expect(PLAN_CATALOG.standard.priceIdr).toBe(160000);
    expect(TRANSFER_BANKS.MANDIRI.code).toBe('MANDIRI');
    expect(formatIdr(160000)).toContain('160.000');

    const session = createCheckoutSessionRecord({
      userId: user.id,
      planId: 'standard',
      origin: 'http://localhost:3000',
      bankCode: 'MANDIRI',
    });

    expect(session.status).toBe('pending');
    expect(session.payment_method).toBe('bank_transfer');
    expect(session.invoice_code).toMatch(/^INV-\d{8}-/);
    expect(session.amount_idr).toBe(160000);
    expect(session.unique_code).toBeGreaterThanOrEqual(101);
    expect(session.total_transfer_idr).toBe(160000 + (session.unique_code || 0));

    // Cannot verify before transfer proof submission
    const earlyVerify = verifyAndActivateTransferPayment({
      sessionId: session.id,
      userId: user.id,
    });
    expect(earlyVerify.session).toBeUndefined();
    expect(earlyVerify.statusCode).toBe(400);

    // Submit transfer proof
    const confirmed = submitBankTransferConfirmation({
      sessionId: session.id,
      userId: user.id,
      senderBank: 'Bank Mandiri',
      senderName: 'Tester Transfer',
      transferReference: 'REF-MANDIRI-8899',
      transferDate: '2026-12-07',
    });
    expect(confirmed.session?.status).toBe('awaiting_verification');

    // Verify & activate
    const verified = verifyAndActivateTransferPayment({
      sessionId: session.id,
      userId: user.id,
    });
    expect(verified.session?.status).toBe('paid');
    expect(verified.plan).toBe('standard');

    // Create another pending session and cancel it
    const session2 = createCheckoutSessionRecord({
      userId: user.id,
      planId: 'corporate',
      origin: 'http://localhost:3000',
      bankCode: 'BCA',
    });
    const cancelled = cancelTransferSession({ sessionId: session2.id, userId: user.id });
    expect(cancelled.session?.status).toBe('cancelled');
  });
});
