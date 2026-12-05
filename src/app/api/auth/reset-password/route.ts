import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  resetLocalUserPassword,
  verifyMutationOrigin,
} from '@/lib/auth/local-auth';
import { isSupabaseConfigured } from '@/lib/supabase/config';

const ResetPasswordSchema = z.object({
  token: z.string().trim().min(8, 'Token reset tidak valid'),
  newPassword: z.string().min(6, 'Kata sandi baru minimal 6 karakter').max(128),
});

export async function POST(request: NextRequest) {
  if (!verifyMutationOrigin(request)) {
    return NextResponse.json({ error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }

  if (isSupabaseConfigured) {
    return NextResponse.json(
      { error: 'Gunakan tautan verifikasi email Supabase untuk mengatur ulang kata sandi.' },
      { status: 400 }
    );
  }

  try {
    const body = await request.json();
    const parsed = ResetPasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Data reset kata sandi tidak valid.' },
        { status: 400 }
      );
    }

    const result = resetLocalUserPassword(parsed.data);
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status || 400 });
    }

    return NextResponse.json({
      success: true,
      message: 'Kata sandi berhasil direset. Silakan masuk dengan kata sandi baru Anda.',
    });
  } catch {
    return NextResponse.json({ error: 'Gagal mereset kata sandi.' }, { status: 500 });
  }
}
