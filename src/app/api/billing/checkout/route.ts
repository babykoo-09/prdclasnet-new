import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth/current-user';
import { attachSessionCookie, getRequestOrigin, verifyMutationOrigin } from '@/lib/auth/local-auth';
import { createCheckoutSessionRecord, completeLocalCheckoutPayment } from '@/lib/billing/checkout-service';
import { PLAN_CATALOG, type BankCode, type PlanTier } from '@/lib/billing/plans';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';
import type { StoredCheckoutSession } from '@/lib/persistence/local-db';

const CheckoutSchema = z.object({
  planId: z.enum(['lite', 'standard', 'corporate']),
  paymentMethod: z.enum(['bank_transfer', 'external_gateway']).optional(),
  bankCode: z.enum(['BCA', 'MANDIRI', 'BRI', 'BNI']).optional(),
  activateImmediately: z.boolean().optional(),
});

export async function POST(request: NextRequest) {
  if (!verifyMutationOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json(
        { error: 'Silakan masuk atau buat akun terlebih dahulu sebelum memilih paket.' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const parsed = CheckoutSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Paket atau metode transfer yang dipilih tidak valid.' }, { status: 400 });
    }

    const planId: PlanTier = parsed.data.planId;
    const bankCode: BankCode = parsed.data.bankCode || 'BCA';
    const hasExternalGateway = Boolean(process.env.PAYMENT_PROVIDER_CHECKOUT_URL?.trim());
    const paymentMethod =
      parsed.data.paymentMethod || (hasExternalGateway ? 'external_gateway' : 'bank_transfer');
    const origin = getRequestOrigin(request);

    const session = createCheckoutSessionRecord({
      userId: user.id,
      planId,
      origin,
      paymentMethod,
      bankCode,
    });

    if (isSupabaseConfigured) {
      const supabase = await createClient();
      const { data: authData } = await supabase.auth.getUser();
      const existingSessions = Array.isArray(authData.user?.user_metadata?.billing_sessions)
        ? (authData.user?.user_metadata?.billing_sessions as StoredCheckoutSession[])
        : [];
      await supabase.auth.updateUser({
        data: {
          billing_sessions: [session, ...existingSessions].slice(0, 20),
        },
      });
    }

    if (
      paymentMethod !== 'bank_transfer' &&
      !hasExternalGateway &&
      parsed.data.activateImmediately
    ) {
      if (!isSupabaseConfigured) {
        completeLocalCheckoutPayment({
          sessionId: session.id,
          userId: user.id,
          planId,
        });
        const response = NextResponse.json(
          {
            session: { ...session, status: 'paid' },
            activated: true,
            plan: planId,
            planName: PLAN_CATALOG[planId].name,
            message: `${PLAN_CATALOG[planId].name} aktif! Kuota PRD Anda kini ${PLAN_CATALOG[planId].maxProjects} dokumen.`,
          },
          { status: 201 }
        );
        attachSessionCookie(response, request, { ...user, plan: planId });
        return response;
      }

      const supabase = await createClient();
      await supabase.auth.updateUser({
        data: { plan: planId },
      });
      await supabase
        .from('profiles')
        .upsert({ id: user.id, role: `plan:${planId}` });

      return NextResponse.json(
        {
          session: { ...session, status: 'paid' },
          activated: true,
          plan: planId,
          planName: PLAN_CATALOG[planId].name,
          message: `${PLAN_CATALOG[planId].name} berhasil diaktifkan pada akun Anda.`,
        },
        { status: 201 }
      );
    }

    return NextResponse.json(
      {
        session,
        activated: false,
        requiresExternalCheckout: paymentMethod === 'external_gateway' && hasExternalGateway,
        checkoutUrl: session.checkout_url,
        message:
          paymentMethod === 'bank_transfer'
            ? `Invoice transfer ${session.invoice_code} berhasil dibuat. Silakan lakukan transfer sesuai nominal unik.`
            : 'Sesi checkout dibuat. Selesaikan pembayaran untuk mengaktifkan paket.',
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Gagal membuat sesi checkout.' },
      { status: 500 }
    );
  }
}
