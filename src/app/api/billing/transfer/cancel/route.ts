import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth/current-user';
import { verifyMutationOrigin } from '@/lib/auth/local-auth';
import { cancelTransferSession } from '@/lib/billing/checkout-service';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';
import type { StoredCheckoutSession } from '@/lib/persistence/local-db';

const CancelTransferSchema = z.object({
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
    const parsed = CancelTransferSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'ID transaksi tidak valid.' }, { status: 400 });
    }

    if (!isSupabaseConfigured) {
      const result = cancelTransferSession({
        sessionId: parsed.data.sessionId,
        userId: user.id,
      });

      if (!result.session) {
        return NextResponse.json(
          { error: result.error || 'Gagal membatalkan transaksi.' },
          { status: result.statusCode || 400 }
        );
      }

      return NextResponse.json({
        session: result.session,
        message: 'Transaksi transfer dibatalkan.',
      });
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
    if (target.status === 'paid') {
      return NextResponse.json(
        { error: 'Transaksi yang sudah lunas tidak dapat dibatalkan.' },
        { status: 400 }
      );
    }

    const updatedSession: StoredCheckoutSession = {
      ...target,
      status: 'cancelled',
    };

    const nextSessions = [...existingSessions];
    nextSessions[idx] = updatedSession;
    await supabase.auth.updateUser({
      data: { billing_sessions: nextSessions },
    });

    return NextResponse.json({
      session: updatedSession,
      message: 'Transaksi transfer dibatalkan.',
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Gagal membatalkan transaksi.' },
      { status: 500 }
    );
  }
}
