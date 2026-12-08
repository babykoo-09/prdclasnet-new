import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createLocalPasswordReset,
  getRequestOrigin,
  verifyMutationOrigin,
} from '@/lib/auth/local-auth';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createClient } from '@/lib/supabase/server';

const ForgotPasswordSchema = z.object({
  email: z.string().trim().email('Format email tidak valid'),
});

export async function POST(request: NextRequest) {
  if (!verifyMutationOrigin(request)) {
    return NextResponse.json({ error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = ForgotPasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Format email tidak valid.' },
        { status: 400 }
      );
    }

    const origin = getRequestOrigin(request);

    if (isSupabaseConfigured) {
      const supabase = await createClient();
      const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
        redirectTo: `${origin}/auth/callback`,
      });
      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }

      return NextResponse.json({
        success: true,
        mode: 'supabase',
        message: 'Jika email terdaftar, tautan reset kata sandi telah dikirim ke kotak masuk Anda.',
      });
    }

    const { resetToken, expiresAt } = createLocalPasswordReset(parsed.data.email);
    if (!resetToken) {
      return NextResponse.json(
        { error: 'Email tidak ditemukan di penyimpanan lokal.' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      mode: 'local',
      resetToken,
      expiresAt,
      message: 'Token reset kata sandi berhasil dibuat. Gunakan token di bawah untuk mengatur kata sandi baru.',
    });
  } catch {
    return NextResponse.json({ error: 'Gagal memproses permintaan reset kata sandi.' }, { status: 500 });
  }
}
