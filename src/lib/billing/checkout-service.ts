import crypto from 'crypto';
import {
  mutateLocalDb,
  readLocalDb,
  type StoredCheckoutSession,
} from '@/lib/persistence/local-db';
import {
  PLAN_CATALOG,
  normalizePlanTier,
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

export function createCheckoutSessionRecord(input: {
  userId: string;
  planId: PlanTier;
  origin: string;
}): StoredCheckoutSession {
  const plan = PLAN_CATALOG[input.planId];
  const sessionId = `chk-${crypto.randomUUID()}`;
  const providerBase = process.env.PAYMENT_PROVIDER_CHECKOUT_URL?.trim();
  const checkoutUrl = providerBase
    ? `${providerBase}${providerBase.includes('?') ? '&' : '?'}session_id=${encodeURIComponent(sessionId)}&plan=${encodeURIComponent(plan.id)}&amount=${plan.priceUsd}`
    : `${input.origin}/pricing?checkout_session=${encodeURIComponent(sessionId)}&plan=${encodeURIComponent(plan.id)}`;

  const record: StoredCheckoutSession = {
    id: sessionId,
    user_id: input.userId,
    plan_id: plan.id,
    amount_usd: plan.priceUsd,
    status: 'pending',
    checkout_url: checkoutUrl,
    provider: providerBase ? 'external_gateway' : 'clasnet_checkout',
    created_at: new Date().toISOString(),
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
