import crypto from 'crypto';
import {
  mutateLocalDb,
  readLocalDb,
  type StoredCheckoutSession,
} from '@/lib/persistence/local-db';
import {
  PLAN_CATALOG,
  TRANSFER_BANKS,
  normalizePlanTier,
  type BankCode,
  type PlanTier,
} from '@/lib/billing/plans';
import { updateLocalUserPlan } from '@/lib/auth/local-auth';

export function getWebhookSecret(): string {
  if (process.env.PAYMENT_WEBHOOK_SECRET && process.env.PAYMENT_WEBHOOK_SECRET.length >= 16) {
    return process.env.PAYMENT_WEBHOOK_SECRET;
  }
  return readLocalDb().sessionSecret;
}

export function signWebhookPayload(rawPayload: string): string {
  return crypto
    .createHmac('sha256', getWebhookSecret())
    .update(rawPayload)
    .digest('hex');
}

export function verifyWebhookSignature(rawPayload: string, signatureHeader: string | null): boolean {
  if (!signatureHeader) return false;
  const normalizedSig = signatureHeader.replace(/^sha256=/i, '').trim();
  if (!normalizedSig) return false;

  const expected = signWebhookPayload(rawPayload);
  const sigBuf = Buffer.from(normalizedSig, 'hex');
  const expectedBuf = Buffer.from(expected, 'hex');
  if (sigBuf.length === 0 || sigBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(sigBuf, expectedBuf);
}

function buildInvoiceCode(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `INV-${datePart}-${suffix}`;
}

function buildUniqueCode(): number {
  return crypto.randomInt(101, 999);
}

export function createCheckoutSessionRecord(input: {
  userId: string;
  planId: PlanTier;
  origin: string;
  paymentMethod?: 'bank_transfer' | 'external_gateway';
  bankCode?: BankCode;
}): StoredCheckoutSession {
  const plan = PLAN_CATALOG[input.planId];
  const sessionId = `chk-${crypto.randomUUID()}`;
  const providerBase = process.env.PAYMENT_PROVIDER_CHECKOUT_URL?.trim();
  const paymentMethod =
    input.paymentMethod || (providerBase ? 'external_gateway' : 'bank_transfer');
  const bankCode: BankCode = input.bankCode || 'BCA';
  const bank = TRANSFER_BANKS[bankCode] || TRANSFER_BANKS.BCA;
  const uniqueCode = paymentMethod === 'bank_transfer' ? buildUniqueCode() : 0;
  const totalTransferIdr = plan.priceIdr + uniqueCode;
  const now = Date.now();
  const expiresAt = new Date(now + 24 * 60 * 60 * 1000).toISOString();

  const checkoutUrl =
    paymentMethod === 'external_gateway' && providerBase
      ? `${providerBase}${providerBase.includes('?') ? '&' : '?'}session_id=${encodeURIComponent(sessionId)}&plan=${encodeURIComponent(plan.id)}&amount=${plan.priceUsd}`
      : `${input.origin}/pricing?checkout_session=${encodeURIComponent(sessionId)}&plan=${encodeURIComponent(plan.id)}`;

  const record: StoredCheckoutSession = {
    id: sessionId,
    invoice_code: buildInvoiceCode(),
    user_id: input.userId,
    plan_id: plan.id,
    amount_usd: plan.priceUsd,
    amount_idr: plan.priceIdr,
    unique_code: uniqueCode,
    total_transfer_idr: totalTransferIdr,
    payment_method: paymentMethod,
    bank_code: bank.code,
    bank_name: bank.bankName,
    destination_account: bank.accountNumber,
    destination_holder: bank.accountHolder,
    status: 'pending',
    checkout_url: checkoutUrl,
    provider:
      paymentMethod === 'external_gateway' && providerBase
        ? 'external_gateway'
        : 'bank_transfer_manual',
    sender_bank: null,
    sender_name: null,
    transfer_reference: null,
    transfer_date: null,
    notes: null,
    submitted_at: null,
    expires_at: expiresAt,
    created_at: new Date(now).toISOString(),
    paid_at: null,
  };

  mutateLocalDb((db) => {
    db.checkoutSessions.unshift(record);
    db.checkoutSessions = db.checkoutSessions.slice(0, 200);
  });

  return record;
}

export function getCheckoutSessionById(sessionId: string): StoredCheckoutSession | null {
  return readLocalDb().checkoutSessions.find((s) => s.id === sessionId) || null;
}

export function listCheckoutSessionsForUser(userId: string): StoredCheckoutSession[] {
  return readLocalDb().checkoutSessions.filter((s) => s.user_id === userId);
}

export function submitBankTransferConfirmation(input: {
  sessionId: string;
  userId: string;
  senderBank: string;
  senderName: string;
  transferReference: string;
  transferDate: string;
  notes?: string;
}): { session?: StoredCheckoutSession; error?: string; statusCode?: number } {
  return mutateLocalDb((db) => {
    const target = db.checkoutSessions.find(
      (s) => s.id === input.sessionId && s.user_id === input.userId
    );
    if (!target) {
      return { error: 'Transaksi transfer tidak ditemukan.', statusCode: 404 };
    }
    if (target.status === 'paid') {
      return { error: 'Transaksi ini sudah lunas dan paket telah aktif.', statusCode: 400 };
    }
    if (target.status === 'cancelled' || target.status === 'failed') {
      return { error: 'Transaksi sudah dibatalkan. Silakan buat instruksi transfer baru.', statusCode: 400 };
    }

    target.sender_bank = input.senderBank.trim();
    target.sender_name = input.senderName.trim();
    target.transfer_reference = input.transferReference.trim();
    target.transfer_date = input.transferDate.trim();
    target.notes = input.notes?.trim() || null;
    target.submitted_at = new Date().toISOString();
    target.status = 'awaiting_verification';

    return { session: { ...target } };
  });
}

export function verifyAndActivateTransferPayment(input: {
  sessionId: string;
  userId: string;
}): { session?: StoredCheckoutSession; plan?: PlanTier; error?: string; statusCode?: number } {
  const result = mutateLocalDb((db) => {
    const target = db.checkoutSessions.find(
      (s) => s.id === input.sessionId && s.user_id === input.userId
    );
    if (!target) {
      return { error: 'Transaksi transfer tidak ditemukan.', statusCode: 404 };
    }
    if (target.status === 'cancelled' || target.status === 'failed') {
      return { error: 'Transaksi sudah dibatalkan dan tidak dapat diverifikasi.', statusCode: 400 };
    }
    if (target.status === 'pending') {
      return {
        error: 'Silakan isi dan kirim konfirmasi bukti transfer terlebih dahulu sebelum verifikasi.',
        statusCode: 400,
      };
    }

    const plan = normalizePlanTier(target.plan_id);
    if (target.status !== 'paid') {
      target.status = 'paid';
      target.paid_at = new Date().toISOString();
    }

    return { session: { ...target }, plan };
  });

  if (!result.session || !result.plan) {
    return result;
  }

  updateLocalUserPlan(input.userId, result.plan);
  return result;
}

export function cancelTransferSession(input: {
  sessionId: string;
  userId: string;
}): { session?: StoredCheckoutSession; error?: string; statusCode?: number } {
  return mutateLocalDb((db) => {
    const target = db.checkoutSessions.find(
      (s) => s.id === input.sessionId && s.user_id === input.userId
    );
    if (!target) {
      return { error: 'Transaksi transfer tidak ditemukan.', statusCode: 404 };
    }
    if (target.status === 'paid') {
      return { error: 'Transaksi yang sudah lunas tidak dapat dibatalkan.', statusCode: 400 };
    }

    target.status = 'cancelled';
    return { session: { ...target } };
  });
}

export function completeLocalCheckoutPayment(input: {
  sessionId: string;
  userId?: string;
  planId?: PlanTier;
}): { session: StoredCheckoutSession; plan: PlanTier } | null {
  const updated = mutateLocalDb((db) => {
    const target = db.checkoutSessions.find((s) => s.id === input.sessionId);
    if (!target) return null;

    if (input.userId && target.user_id !== input.userId) {
      return null;
    }

    const plan = normalizePlanTier(input.planId || target.plan_id);
    target.status = 'paid';
    target.plan_id = plan;
    target.paid_at = new Date().toISOString();
    return { session: target, plan };
  });

  if (!updated) return null;
  updateLocalUserPlan(updated.session.user_id, updated.plan);
  return updated;
}
