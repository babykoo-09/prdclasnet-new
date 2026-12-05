import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth/current-user';
import { attachSessionCookie, verifyMutationOrigin } from '@/lib/auth/local-auth';
import { createCheckoutSessionRecord, completeLocalCheckoutPayment } from '@/lib/billing/checkout-service';
import { PLAN_CATALOG, type PlanTier } from '@/lib/billing/plans';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';

const CheckoutSchema = z.object({
  planId: z.enum(['lite', 'standard', 'corporate']),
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
      return NextResponse.json({ error: 'Paket yang dipilih tidak valid.' }, { status: 400 });
    }

    const planId: PlanTier = parsed.data.planId;
    const origin = new URL(request.url).origin;
    const session = createCheckoutSessionRecord({
      userId: user.id,
      planId,
      origin,
    });

    const hasExternalGateway = Boolean(process.env.PAYMENT_PROVIDER_CHECKOUT_URL?.trim());

    if (!hasExternalGateway && parsed.data.activateImmediately) {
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
        requiresExternalCheckout: hasExternalGateway,
        checkoutUrl: session.checkout_url,
        message: 'Sesi checkout dibuat. Selesaikan pembayaran untuk mengaktifkan paket.',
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
