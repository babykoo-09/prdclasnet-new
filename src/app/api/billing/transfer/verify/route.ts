import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth/current-user';
import { attachSessionCookie, verifyMutationOrigin } from '@/lib/auth/local-auth';
import { verifyAndActivateTransferPayment } from '@/lib/billing/checkout-service';
import { PLAN_CATALOG, normalizePlanTier } from '@/lib/billing/plans';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';
import type { StoredCheckoutSession } from '@/lib/persistence/local-db';

const VerifyTransferSchema = z.object({
  sessionId: z.string().trim().min(1, 'ID transaksi wajib diisi'),
});

export async function POST(request: NextRequest) {
  if (!verifyMutationOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = VerifyTransferSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'ID transaksi tidak valid.' },
        { status: 400 }
      );
    }

    if (!isSupabaseConfigured) {
      const result = verifyAndActivateTransferPayment({
        sessionId: parsed.data.sessionId,
        userId: user.id,
      });

      if (!result.session || !result.plan) {
        return NextResponse.json(
          { error: result.error || 'Gagal memverifikasi transaksi transfer.' },
          { status: result.statusCode || 400 }
        );
      }

      const plan = result.plan;
      const response = NextResponse.json({
        session: result.session,
        activated: true,
        plan,
        planName: PLAN_CATALOG[plan].name,
        limit: PLAN_CATALOG[plan].maxProjects,
        message: `Pembayaran ${result.session.invoice_code || ''} terverifikasi! ${PLAN_CATALOG[plan].name} aktif dengan kuota ${PLAN_CATALOG[plan].maxProjects} dokumen PRD.`,
      });
      attachSessionCookie(response, request, { ...user, plan });
      return response;
    }

    const supabase = await createClient();
    const { data: authData } = await supabase.auth.getUser();
    const existingSessions = Array.isArray(authData.user?.user_metadata?.billing_sessions)
      ? (authData.user?.user_metadata?.billing_sessions as StoredCheckoutSession[])
      : [];

    const idx = existingSessions.findIndex(
      (s) => s.id === parsed.data.sessionId && s.user_id === user.id
    );
    if (idx === -1) {
      return NextResponse.json({ error: 'Transaksi transfer tidak ditemukan.' }, { status: 404 });
    }

    const target = existingSessions[idx];
    if (target.status === 'cancelled' || target.status === 'failed') {
      return NextResponse.json({ error: 'Transaksi sudah dibatalkan.' }, { status: 400 });
    }
    if (target.status === 'pending') {
      return NextResponse.json(
        { error: 'Silakan kirim konfirmasi bukti transfer terlebih dahulu.' },
        { status: 400 }
      );
    }

    const plan = normalizePlanTier(target.plan_id);
    const updatedSession: StoredCheckoutSession = {
      ...target,
      status: 'paid',
      paid_at: target.paid_at || new Date().toISOString(),
    };

    const nextSessions = [...existingSessions];
    nextSessions[idx] = updatedSession;

    await supabase.auth.updateUser({
      data: {
        plan,
        billing_sessions: nextSessions,
      },
    });
    await supabase
      .from('profiles')
      .upsert({ id: user.id, role: `plan:${plan}` });

    return NextResponse.json({
      session: updatedSession,
      activated: true,
      plan,
      planName: PLAN_CATALOG[plan].name,
      limit: PLAN_CATALOG[plan].maxProjects,
      message: `Pembayaran ${updatedSession.invoice_code || ''} terverifikasi! ${PLAN_CATALOG[plan].name} aktif.`,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Gagal memverifikasi pembayaran transfer.' },
      { status: 500 }
    );
  }
}
