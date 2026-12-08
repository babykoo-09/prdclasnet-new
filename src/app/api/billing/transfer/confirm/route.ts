import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth/current-user';
import { verifyMutationOrigin } from '@/lib/auth/local-auth';
import { submitBankTransferConfirmation } from '@/lib/billing/checkout-service';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';
import type { StoredCheckoutSession } from '@/lib/persistence/local-db';

const ConfirmTransferSchema = z.object({
  sessionId: z.string().trim().min(1, 'ID transaksi wajib diisi'),
  senderBank: z.string().trim().min(2, 'Nama bank pengirim wajib diisi').max(60),
  senderName: z.string().trim().min(2, 'Nama pengirim wajib diisi').max(120),
  transferReference: z.string().trim().min(2, 'Nomor referensi atau berita transfer wajib diisi').max(120),
  transferDate: z.string().trim().min(4, 'Tanggal transfer wajib diisi').max(40),
  notes: z.string().trim().max(300).optional(),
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
    const parsed = ConfirmTransferSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Data konfirmasi transfer tidak valid.' },
        { status: 400 }
      );
    }

    if (!isSupabaseConfigured) {
      const result = submitBankTransferConfirmation({
        sessionId: parsed.data.sessionId,
        userId: user.id,
        senderBank: parsed.data.senderBank,
        senderName: parsed.data.senderName,
        transferReference: parsed.data.transferReference,
        transferDate: parsed.data.transferDate,
        notes: parsed.data.notes,
      });

      if (!result.session) {
        return NextResponse.json(
          { error: result.error || 'Gagal menyimpan konfirmasi transfer.' },
          { status: result.statusCode || 400 }
        );
      }

      return NextResponse.json({
        session: result.session,
        message: 'Bukti transfer berhasil dicatat. Silakan lanjutkan verifikasi untuk mengaktifkan paket.',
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
      return NextResponse.json({ error: 'Transaksi ini sudah lunas.' }, { status: 400 });
    }
    if (target.status === 'cancelled' || target.status === 'failed') {
      return NextResponse.json({ error: 'Transaksi sudah dibatalkan.' }, { status: 400 });
    }

    const updatedSession: StoredCheckoutSession = {
      ...target,
      sender_bank: parsed.data.senderBank,
      sender_name: parsed.data.senderName,
      transfer_reference: parsed.data.transferReference,
      transfer_date: parsed.data.transferDate,
      notes: parsed.data.notes || null,
      submitted_at: new Date().toISOString(),
      status: 'awaiting_verification',
    };

    const nextSessions = [...existingSessions];
    nextSessions[idx] = updatedSession;
    await supabase.auth.updateUser({
      data: { billing_sessions: nextSessions },
    });

    return NextResponse.json({
      session: updatedSession,
      message: 'Bukti transfer berhasil dicatat. Silakan lanjutkan verifikasi untuk mengaktifkan paket.',
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Gagal mengirim konfirmasi transfer.' },
      { status: 500 }
    );
  }
}
